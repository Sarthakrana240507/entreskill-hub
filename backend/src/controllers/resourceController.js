const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError, ForbiddenError } = require('../utils/errors');
const { recordAudit } = require('../utils/audit');

/**
 * Which resources the caller may see:
 *  - anonymous users and learners: APPROVED only (a status filter is ignored);
 *  - mentors: APPROVED plus their own uploads in any status (they can filter their own by status);
 *  - admins: everything, optionally filtered by status.
 */
function visibilityFilter(user, status) {
  if (user && user.role === 'ADMIN') return status ? { status } : {};
  if (user && user.role === 'MENTOR') {
    if (!status) return { OR: [{ status: 'APPROVED' }, { uploadedById: user.id }] };
    if (status === 'APPROVED') return { status };
    return { status, uploadedById: user.id };
  }
  return { status: 'APPROVED' };
}

/**
 * GET /api/v1/resources
 * Signed-in callers also get `isComplete` on every resource.
 */
const listResources = asyncHandler(async (req, res) => {
  const { page, limit, type, businessIdeaId, status } = req.query;

  const where = {
    AND: [
      visibilityFilter(req.user, status),
      ...(type ? [{ type }] : []),
      ...(businessIdeaId ? [{ businessIdeaId }] : []),
    ],
  };

  const [rows, total] = await Promise.all([
    prisma.resource.findMany({
      where,
      include: { businessIdea: { select: { id: true, title: true } } },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    }),
    prisma.resource.count({ where }),
  ]);

  let resources = rows;
  if (req.user && rows.length > 0) {
    const done = await prisma.resourceProgress.findMany({
      where: { userId: req.user.id, isComplete: true, resourceId: { in: rows.map((r) => r.id) } },
      select: { resourceId: true },
    });
    const doneIds = new Set(done.map((d) => d.resourceId));
    resources = rows.map((r) => ({ ...r, isComplete: doneIds.has(r.id) }));
  }

  res.status(200).json({
    success: true,
    data: { resources, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

/**
 * POST /api/v1/resources — Mentor or Admin uploads training content.
 * Mentor-submitted content starts as PENDING and requires admin approval.
 * Admin-submitted content is auto-approved.
 */
const createResource = asyncHandler(async (req, res) => {
  const status = req.user.role === 'ADMIN' ? 'APPROVED' : 'PENDING';

  const resource = await prisma.resource.create({
    data: { ...req.body, uploadedById: req.user.id, status },
  });

  await recordAudit({
    actorId: req.user.id,
    action: 'RESOURCE_CREATED',
    targetType: 'RESOURCE',
    targetId: resource.id,
    metadata: { title: resource.title, status },
  });

  res.status(201).json({ success: true, data: { resource } });
});

/**
 * PATCH /api/v1/resources/:id/review — Admin only. Approves or rejects pending content.
 */
const reviewResource = asyncHandler(async (req, res) => {
  const { status } = req.body; // APPROVED | REJECTED

  const resource = await prisma.resource.update({
    where: { id: req.params.id },
    data: { status },
  });

  await recordAudit({
    actorId: req.user.id,
    action: `RESOURCE_${status}`,
    targetType: 'RESOURCE',
    targetId: resource.id,
    metadata: { title: resource.title },
  });

  // Tell the uploader what happened to their submission (not when they reviewed their own).
  if (resource.uploadedById && resource.uploadedById !== req.user.id) {
    await prisma.notification.create({
      data: {
        userId: resource.uploadedById,
        title: status === 'APPROVED' ? 'Resource approved' : 'Resource not approved',
        body:
          status === 'APPROVED'
            ? `"${resource.title}" is now visible to learners.`
            : `"${resource.title}" was not approved and will not be shown to learners.`,
      },
    });
  }

  res.status(200).json({ success: true, data: { resource } });
});

/**
 * DELETE /api/v1/resources/:id — Admin, or the mentor who owns it.
 */
const deleteResource = asyncHandler(async (req, res) => {
  const resource = await prisma.resource.findUnique({ where: { id: req.params.id } });
  if (!resource) throw new NotFoundError('Resource not found');

  if (req.user.role !== 'ADMIN' && resource.uploadedById !== req.user.id) {
    throw new ForbiddenError('You can only delete resources you uploaded');
  }

  await prisma.resource.delete({ where: { id: req.params.id } });
  await recordAudit({
    actorId: req.user.id,
    action: 'RESOURCE_DELETED',
    targetType: 'RESOURCE',
    targetId: resource.id,
    metadata: { title: resource.title },
  });
  res.status(200).json({ success: true, data: { message: 'Resource deleted' } });
});

/**
 * POST /api/v1/resources/:id/complete — marks a resource as completed for the learner's dashboard
 */
const markResourceComplete = asyncHandler(async (req, res) => {
  const resourceId = req.params.id;

  const resource = await prisma.resource.findUnique({ where: { id: resourceId } });
  if (!resource || resource.status !== 'APPROVED') throw new NotFoundError('Resource not found');

  const progress = await prisma.resourceProgress.upsert({
    where: { userId_resourceId: { userId: req.user.id, resourceId } },
    create: { userId: req.user.id, resourceId, isComplete: true, completedAt: new Date() },
    update: { isComplete: true, completedAt: new Date() },
  });

  res.status(200).json({ success: true, data: { progress } });
});

/**
 * GET /api/v1/resources/mine/uploaded — Mentor view of their own submissions + status
 */
const listMyUploads = asyncHandler(async (req, res) => {
  const resources = await prisma.resource.findMany({
    where: { uploadedById: req.user.id },
    orderBy: { createdAt: 'desc' },
  });
  res.status(200).json({ success: true, data: { resources } });
});

module.exports = {
  listResources,
  createResource,
  reviewResource,
  deleteResource,
  markResourceComplete,
  listMyUploads,
};
