const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { BadRequestError, NotFoundError } = require('../utils/errors');
const { recordAudit, resolveTargetLabels } = require('../utils/audit');

/**
 * GET /api/v1/admin/dashboard — top-level KPIs for the admin landing page.
 *
 * Definitions (so the numbers can be checked against the database):
 *  - totalUsers: every account, with usersByRole and inactiveUsers as the breakdown;
 *  - totalMentors / pendingMentors: approved / pending mentor profiles;
 *  - totalIdeas = publishedIdeas + draftIdeas;
 *  - a roadmap is "started" once a learner has begun it, so totalRoadmapsStarted counts every
 *    learner-roadmap, and roadmapCompletionRate is completed / started as a whole percentage.
 */
const getDashboardSummary = asyncHandler(async (req, res) => {
  const [roles, inactiveUsers, mentorStatuses, ideaGroups, pendingResources, openReports, roadmapGroups, roadmapProgress, feedback] =
    await Promise.all([
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.user.count({ where: { isActive: false } }),
      prisma.mentorProfile.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.businessIdea.groupBy({ by: ['isPublished'], _count: { _all: true } }),
      prisma.resource.count({ where: { status: 'PENDING' } }),
      prisma.report.count({ where: { status: 'OPEN' } }),
      prisma.userRoadmap.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.userRoadmap.aggregate({ _avg: { progressPct: true } }),
      prisma.feedback.aggregate({ _count: { _all: true }, _avg: { rating: true } }),
    ]);

  const tally = (groups, key) => Object.fromEntries(groups.map((g) => [String(g[key]), g._count._all]));
  const usersByRole = { USER: 0, MENTOR: 0, ADMIN: 0, ...tally(roles, 'role') };
  const mentors = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0, ...tally(mentorStatuses, 'status') };
  const ideas = tally(ideaGroups, 'isPublished');
  const roadmaps = { NOT_STARTED: 0, IN_PROGRESS: 0, COMPLETED: 0, ...tally(roadmapGroups, 'status') };
  const totalRoadmapsStarted = roadmaps.NOT_STARTED + roadmaps.IN_PROGRESS + roadmaps.COMPLETED;
  const average = (value) => (value === null ? null : Math.round(value * 10) / 10);

  res.status(200).json({
    success: true,
    data: {
      totalUsers: usersByRole.USER + usersByRole.MENTOR + usersByRole.ADMIN,
      usersByRole,
      inactiveUsers,
      totalMentors: mentors.APPROVED,
      pendingMentors: mentors.PENDING,
      suspendedMentors: mentors.SUSPENDED,
      publishedIdeas: ideas.true || 0,
      draftIdeas: ideas.false || 0,
      totalIdeas: (ideas.true || 0) + (ideas.false || 0),
      pendingResources,
      openReports,
      totalRoadmapsStarted,
      roadmapsInProgress: roadmaps.IN_PROGRESS,
      totalRoadmapsCompleted: roadmaps.COMPLETED,
      roadmapCompletionRate: totalRoadmapsStarted ? Math.round((roadmaps.COMPLETED / totalRoadmapsStarted) * 100) : 0,
      averageRoadmapProgress: totalRoadmapsStarted ? Math.round(roadmapProgress._avg.progressPct || 0) : 0,
      feedbackCount: feedback._count._all,
      averageFeedbackRating: average(feedback._avg.rating),
    },
  });
});

/**
 * GET /api/v1/admin/users — paginated, filterable user management list
 */
const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, role, search } = req.query;

  const where = {
    ...(role ? { role } : {}),
    ...(search
      ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] }
      : {}),
  };

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    }),
    prisma.user.count({ where }),
  ]);

  res.status(200).json({
    success: true,
    data: { users, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

/**
 * PATCH /api/v1/admin/users/:id/status — activate/deactivate a user account
 */
const setUserActiveStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') throw new BadRequestError('isActive must be a boolean');

  if (!isActive && req.params.id === req.user.id) {
    throw new BadRequestError('You cannot deactivate your own account');
  }

  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive },
    select: { id: true, name: true, email: true, isActive: true },
  });

  // End every existing session of a deactivated account (access tokens are also rejected
  // immediately, because authentication re-checks isActive on each request).
  if (!isActive) {
    await prisma.refreshToken.updateMany({ where: { userId: user.id, revoked: false }, data: { revoked: true } });
  }

  await recordAudit({
    actorId: req.user.id,
    action: isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
    targetType: 'USER',
    targetId: user.id,
    metadata: { name: user.name },
  });

  res.status(200).json({ success: true, data: { user } });
});

/**
 * GET /api/v1/admin/resources/pending — content approval queue
 */
const listPendingResources = asyncHandler(async (req, res) => {
  const resources = await prisma.resource.findMany({
    where: { status: 'PENDING' },
    include: { businessIdea: { select: { title: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.status(200).json({ success: true, data: { resources } });
});

/**
 * GET /api/v1/admin/reports?status=&page=&limit= — moderation queue, with a readable name for
 * whatever was reported and per-status counts for the tabs.
 */
const listReports = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const where = status ? { status } : {};

  const [reports, total, statusGroups] = await Promise.all([
    prisma.report.findMany({
      where,
      include: { filedBy: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.report.count({ where }),
    prisma.report.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const labels = await resolveTargetLabels(reports.map((r) => ({ type: r.targetType, id: r.targetId })));
  const counts = { OPEN: 0, IN_REVIEW: 0, RESOLVED: 0, DISMISSED: 0 };
  statusGroups.forEach((g) => { counts[g.status] = g._count._all; });

  res.status(200).json({
    success: true,
    data: {
      reports: reports.map((r) => ({ ...r, targetLabel: labels.get(`${r.targetType}:${r.targetId}`) || null })),
      counts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    },
  });
});

/**
 * PATCH /api/v1/admin/reports/:id — move a report to IN_REVIEW, or resolve/dismiss it with an optional note
 */
const reviewReport = asyncHandler(async (req, res) => {
  const { status, resolutionNote } = req.body;
  const existing = await prisma.report.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new NotFoundError('Report not found');

  const closed = ['RESOLVED', 'DISMISSED'].includes(status);
  const report = await prisma.report.update({
    where: { id: existing.id },
    data: { status, resolutionNote: resolutionNote ?? existing.resolutionNote, resolvedAt: closed ? new Date() : null },
  });

  await recordAudit({
    actorId: req.user.id,
    action: `REPORT_${status}`,
    targetType: 'REPORT',
    targetId: report.id,
    metadata: { reportedType: report.targetType, ...(resolutionNote ? { note: resolutionNote } : {}) },
  });

  res.status(200).json({ success: true, data: { report } });
});

/**
 * GET /api/v1/admin/audit-logs?page=&limit=&action=&targetType=&from=&to=
 * Newest first. Every entry carries who did it, what, to which target (with a readable name,
 * falling back to the snapshot in `metadata` if the target was deleted) and when.
 */
const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, action, targetType, from, to } = req.query;
  const where = {
    ...(action ? { action } : {}),
    ...(targetType ? { targetType } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };

  const [logs, total, actions, targetTypes] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: { actor: { select: { id: true, name: true, email: true } } },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
    prisma.auditLog.findMany({ where: { targetType: { not: null } }, distinct: ['targetType'], select: { targetType: true }, orderBy: { targetType: 'asc' } }),
  ]);

  const labels = await resolveTargetLabels(logs.map((l) => ({ type: l.targetType, id: l.targetId })));
  res.status(200).json({
    success: true,
    data: {
      logs: logs.map((l) => ({
        ...l,
        targetLabel: labels.get(`${l.targetType}:${l.targetId}`) || (l.metadata && l.metadata.title) || (l.metadata && l.metadata.name) || null,
        targetExists: labels.has(`${l.targetType}:${l.targetId}`),
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      availableActions: actions.map((a) => a.action),
      availableTargetTypes: targetTypes.map((t) => t.targetType),
    },
  });
});

/**
 * GET /api/v1/admin/feedback?page=&limit=&rating= — feedback submissions, newest first, plus overall totals
 */
const listFeedback = asyncHandler(async (req, res) => {
  const { page, limit, rating } = req.query;
  const where = rating ? { rating } : {};

  const [feedback, total, overall] = await Promise.all([
    prisma.feedback.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.feedback.count({ where }),
    prisma.feedback.aggregate({ _count: { _all: true }, _avg: { rating: true } }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      feedback,
      summary: {
        total: overall._count._all,
        averageRating: overall._avg.rating === null ? null : Math.round(overall._avg.rating * 10) / 10,
      },
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    },
  });
});

module.exports = {
  getDashboardSummary,
  listUsers,
  setUserActiveStatus,
  listPendingResources,
  listReports,
  reviewReport,
  listAuditLogs,
  listFeedback,
};
