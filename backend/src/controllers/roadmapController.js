const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError, ConflictError } = require('../utils/errors');
const { recordAudit } = require('../utils/audit');

// Offset used to move existing steps out of the way of the (roadmapId, order)
// unique constraint while steps are being re-ordered inside a transaction.
const ORDER_SHIFT = 1_000_000;

/** Unpublished (draft) ideas — and their roadmaps — are visible to admins only. */
function canViewRoadmap(roadmap, user) {
  return !roadmap.businessIdea || roadmap.businessIdea.isPublished || user?.role === 'ADMIN';
}

/**
 * Recomputes completion % and status for one user's roadmap from its step rows.
 * Safe for roadmaps with zero steps. Runs on `client` (a transaction or prisma).
 */
async function recalculateUserRoadmap(client, userRoadmapId) {
  // Serialise concurrent recalculations of one learner's roadmap. Without the row lock, two simultaneous step
  // changes each count only their own uncommitted update and the later write can leave the percentage stale.
  // The lock holder that goes last sees every earlier committed change. Only valid inside a transaction.
  await client.$queryRaw`SELECT id FROM user_roadmaps WHERE id = ${userRoadmapId} FOR UPDATE`;
  const current = await client.userRoadmap.findUnique({ where: { id: userRoadmapId } });
  const steps = await client.userStepProgress.findMany({ where: { userRoadmapId } });

  const total = steps.length;
  const completed = steps.filter((s) => s.isComplete).length;
  const progressPct = total === 0 ? 0 : Math.round((completed / total) * 100);

  let status;
  if (total > 0 && progressPct === 100) status = 'COMPLETED';
  else if (progressPct > 0) status = 'IN_PROGRESS';
  else status = current.status === 'COMPLETED' ? 'IN_PROGRESS' : current.status;

  return client.userRoadmap.update({
    where: { id: userRoadmapId },
    data: { progressPct, status, completedAt: status === 'COMPLETED' ? current.completedAt || new Date() : null },
  });
}

/**
 * Recalculate every learner enrolled on one roadmap in a single statement (same rules as recalculateUserRoadmap).
 * Looping per learner inside the edit transaction took four queries each and ran into the transaction time limit
 * once a roadmap had a few hundred learners. Must run inside a transaction.
 */
async function recalculateRoadmapLearners(client, roadmapId) {
  await client.$executeRaw`
    UPDATE user_roadmaps AS ur
    SET "progressPct" = c.pct,
        "status" = c.new_status,
        "completedAt" = CASE WHEN c.new_status = 'COMPLETED' THEN COALESCE(ur."completedAt", NOW()) ELSE NULL END,
        "updatedAt" = NOW()
    FROM (
      SELECT t.id,
             t.pct,
             CASE
               WHEN t.total > 0 AND t.pct = 100 THEN 'COMPLETED'
               WHEN t.pct > 0 THEN 'IN_PROGRESS'
               WHEN t.status = 'COMPLETED' THEN 'IN_PROGRESS'
               ELSE t.status::text
             END::"RoadmapStatus" AS new_status
      FROM (
        SELECT r.id, r.status,
               COUNT(sp.id) AS total,
               CASE WHEN COUNT(sp.id) = 0 THEN 0
                    ELSE ROUND(100.0 * COUNT(sp.id) FILTER (WHERE sp."isComplete") / COUNT(sp.id))::int END AS pct
        FROM user_roadmaps r
        LEFT JOIN user_step_progress sp ON sp."userRoadmapId" = r.id
        WHERE r."roadmapId" = ${roadmapId}
        GROUP BY r.id, r.status
      ) AS t
    ) AS c
    WHERE ur.id = c.id`;
}

/**
 * POST /api/v1/ideas/:ideaId/roadmap — Admin only. Creates the roadmap template for an idea.
 */
const createRoadmap = asyncHandler(async (req, res) => {
  const { ideaId } = req.params;
  const { title, steps } = req.body;

  const idea = await prisma.businessIdea.findUnique({ where: { id: ideaId } });
  if (!idea) throw new NotFoundError('Business idea not found');

  const existing = await prisma.roadmap.findUnique({ where: { businessIdeaId: ideaId } });
  if (existing) throw new ConflictError('This business idea already has a roadmap. Use PATCH to update it.');

  const roadmap = await prisma.roadmap.create({
    data: {
      businessIdeaId: ideaId,
      title,
      // Client-supplied step ids are never trusted on create.
      steps: { create: steps.map(({ id: _id, ...step }) => step) },
    },
    include: { steps: { orderBy: { order: 'asc' } } },
  });

  await recordAudit({
    actorId: req.user.id,
    action: 'ROADMAP_CREATED',
    targetType: 'ROADMAP',
    targetId: roadmap.id,
    metadata: { title: roadmap.title, steps: roadmap.steps.length },
  });

  res.status(201).json({ success: true, data: { roadmap } });
});

/**
 * PATCH /api/v1/roadmaps/:roadmapId — Admin only. Updates the title and step list.
 *
 * Steps are reconciled rather than deleted-and-recreated, so learners keep their
 * progress:
 *   - a step sent with an existing `id` is updated in place (content and order),
 *   - a step sent without an `id` is created, and every learner already following
 *     the roadmap gets a fresh (incomplete) progress row for it,
 *   - an existing step missing from the list is deleted (its progress rows cascade),
 *   - every affected learner's completion % / status is recalculated.
 */
const updateRoadmap = asyncHandler(async (req, res) => {
  const { roadmapId } = req.params;
  const { title, steps } = req.body;

  const roadmap = await prisma.$transaction(async (tx) => {
    const existing = await tx.roadmap.findUnique({ where: { id: roadmapId }, include: { steps: true } });
    if (!existing) throw new NotFoundError('Roadmap not found');

    await tx.roadmap.update({ where: { id: roadmapId }, data: { title } });

    if (Array.isArray(steps)) {
      const existingIds = new Set(existing.steps.map((s) => s.id));
      const unknown = steps.find((s) => s.id && !existingIds.has(s.id));
      if (unknown) throw new NotFoundError(`Step ${unknown.id} does not belong to this roadmap`);

      const keepIds = new Set(steps.filter((s) => s.id).map((s) => s.id));
      const removeIds = existing.steps.filter((s) => !keepIds.has(s.id)).map((s) => s.id);

      if (removeIds.length) await tx.roadmapStep.deleteMany({ where: { id: { in: removeIds } } });

      // Park remaining steps at high order values so reordering can't hit the unique constraint.
      await tx.roadmapStep.updateMany({ where: { roadmapId }, data: { order: { increment: ORDER_SHIFT } } });

      const newStepIds = [];
      for (const { id, ...fields } of steps) {
        if (id) {
          await tx.roadmapStep.update({ where: { id }, data: fields });
        } else {
          const created = await tx.roadmapStep.create({ data: { ...fields, roadmapId } });
          newStepIds.push(created.id);
        }
      }

      if (newStepIds.length) {
        const learners = await tx.userRoadmap.findMany({ where: { roadmapId }, select: { id: true } });
        if (learners.length) {
          await tx.userStepProgress.createMany({
            data: learners.flatMap((l) => newStepIds.map((roadmapStepId) => ({ userRoadmapId: l.id, roadmapStepId }))),
            skipDuplicates: true,
          });
        }
      }

      await recalculateRoadmapLearners(tx, roadmapId);
    }

    return tx.roadmap.findUnique({ where: { id: roadmapId }, include: { steps: { orderBy: { order: 'asc' } } } });
  });

  await recordAudit({
    actorId: req.user.id,
    action: 'ROADMAP_UPDATED',
    targetType: 'ROADMAP',
    targetId: roadmap.id,
    metadata: { title: roadmap.title, steps: roadmap.steps.length },
  });

  res.status(200).json({ success: true, data: { roadmap } });
});

/**
 * GET /api/v1/roadmaps/:roadmapId
 */
const getRoadmap = asyncHandler(async (req, res) => {
  const roadmap = await prisma.roadmap.findUnique({
    where: { id: req.params.roadmapId },
    include: { steps: { orderBy: { order: 'asc' } }, businessIdea: true },
  });
  if (!roadmap || !canViewRoadmap(roadmap, req.user)) throw new NotFoundError('Roadmap not found');
  res.status(200).json({ success: true, data: { roadmap } });
});

/**
 * POST /api/v1/roadmaps/:roadmapId/start — user begins following a roadmap
 */
const startRoadmap = asyncHandler(async (req, res) => {
  const { roadmapId } = req.params;

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    include: { steps: true, businessIdea: { select: { isPublished: true } } },
  });
  if (!roadmap || !canViewRoadmap(roadmap, req.user)) throw new NotFoundError('Roadmap not found');

  const include = { stepProgress: true };
  const key = { userId_roadmapId: { userId: req.user.id, roadmapId } };

  let userRoadmap = await prisma.userRoadmap.findUnique({ where: key, include });
  if (!userRoadmap) {
    try {
      userRoadmap = await prisma.userRoadmap.create({
        data: {
          userId: req.user.id,
          roadmapId,
          status: 'IN_PROGRESS',
          stepProgress: { create: roadmap.steps.map((s) => ({ roadmapStepId: s.id })) },
        },
        include,
      });
    } catch (err) {
      if (err.code !== 'P2002') throw err;
      // Another request (a double click, a second tab) started it a moment earlier: that one is the record.
      userRoadmap = await prisma.userRoadmap.findUnique({ where: key, include });
    }
  }

  res.status(200).json({ success: true, data: { userRoadmap } });
});

/**
 * PATCH /api/v1/roadmaps/progress/:userRoadmapId/steps/:stepId
 * Marks a single step complete/incomplete and recalculates overall progress %.
 */
const updateStepProgress = asyncHandler(async (req, res) => {
  const { userRoadmapId, stepId } = req.params;
  const { isComplete } = req.body;

  const userRoadmap = await prisma.userRoadmap.findUnique({
    where: { id: userRoadmapId },
    include: { stepProgress: true },
  });
  if (!userRoadmap || userRoadmap.userId !== req.user.id) {
    throw new NotFoundError('Roadmap progress record not found');
  }
  if (!userRoadmap.stepProgress.some((p) => p.roadmapStepId === stepId)) {
    throw new NotFoundError('Step not found in this roadmap');
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.userStepProgress.update({
      where: { userRoadmapId_roadmapStepId: { userRoadmapId, roadmapStepId: stepId } },
      data: { isComplete, completedAt: isComplete ? new Date() : null },
    });
    await recalculateUserRoadmap(tx, userRoadmapId);
    return tx.userRoadmap.findUnique({
      where: { id: userRoadmapId },
      // Same shape as GET /roadmaps/progress/mine, so clients can replace their copy wholesale.
      include: {
        stepProgress: { include: { roadmapStep: true }, orderBy: { roadmapStep: { order: 'asc' } } },
        roadmap: { include: { businessIdea: true, steps: { orderBy: { order: 'asc' } } } },
      },
    });
  });

  res.status(200).json({ success: true, data: { userRoadmap: updated } });
});

/**
 * GET /api/v1/roadmaps/progress/mine — the Progress Tracking Dashboard data source
 */
const listMyProgress = asyncHandler(async (req, res) => {
  const userRoadmaps = await prisma.userRoadmap.findMany({
    where: { userId: req.user.id },
    include: {
      roadmap: { include: { businessIdea: true, steps: { orderBy: { order: 'asc' } } } },
      stepProgress: { include: { roadmapStep: true }, orderBy: { roadmapStep: { order: 'asc' } } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  res.status(200).json({ success: true, data: { userRoadmaps } });
});

module.exports = {
  createRoadmap,
  updateRoadmap,
  getRoadmap,
  startRoadmap,
  updateStepProgress,
  listMyProgress,
};
