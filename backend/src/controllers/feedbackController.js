const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError, BadRequestError, ConflictError } = require('../utils/errors');

/**
 * POST /api/v1/feedback
 */
const submitFeedback = asyncHandler(async (req, res) => {
  const feedback = await prisma.feedback.create({ data: { userId: req.user.id, ...req.body } });
  res.status(201).json({ success: true, data: { feedback } });
});

// What a report can point at. `MENTOR` means a mentor profile id, like everywhere else in the API.
const REPORTABLE = {
  USER: (id) => prisma.user.findUnique({ where: { id }, select: { id: true } }),
  MENTOR: (id) => prisma.mentorProfile.findUnique({ where: { id }, select: { id: true, userId: true } }),
  RESOURCE: (id) => prisma.resource.findUnique({ where: { id }, select: { id: true } }),
  QUESTION: (id) => prisma.question.findUnique({ where: { id }, select: { id: true } }),
};

/**
 * POST /api/v1/reports — the item must exist, cannot be yourself, and the same item cannot be
 * reported again by you while an earlier report of yours is still open or in review.
 */
const submitReport = asyncHandler(async (req, res) => {
  const { targetType, targetId } = req.body;

  const target = await REPORTABLE[targetType](targetId);
  if (!target) throw new NotFoundError('The item you are reporting was not found');
  if ((targetType === 'USER' && target.id === req.user.id) || (targetType === 'MENTOR' && target.userId === req.user.id)) {
    throw new BadRequestError('You cannot report yourself');
  }

  const duplicate = await prisma.report.findFirst({
    where: { filedById: req.user.id, targetType, targetId, status: { in: ['OPEN', 'IN_REVIEW'] } },
    select: { id: true },
  });
  if (duplicate) throw new ConflictError('You have already reported this. An admin will look at it soon');

  const report = await prisma.report.create({ data: { filedById: req.user.id, ...req.body } });
  res.status(201).json({ success: true, data: { report } });
});

/**
 * GET /api/v1/notifications/mine
 */
const listMyNotifications = asyncHandler(async (req, res) => {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.notification.count({ where: { userId: req.user.id, isRead: false } }),
  ]);
  res.status(200).json({ success: true, data: { notifications, unreadCount } });
});

/**
 * PATCH /api/v1/notifications/:id/read
 */
const markNotificationRead = asyncHandler(async (req, res) => {
  // Scoped to the caller: someone else's notification is indistinguishable from a missing one.
  const { count } = await prisma.notification.updateMany({
    where: { id: req.params.id, userId: req.user.id },
    data: { isRead: true },
  });
  if (count === 0) throw new NotFoundError('Notification not found');

  const notification = await prisma.notification.findUnique({ where: { id: req.params.id } });
  res.status(200).json({ success: true, data: { notification } });
});

/**
 * PATCH /api/v1/notifications/read-all — marks every unread notification of the caller as read
 */
const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const { count } = await prisma.notification.updateMany({
    where: { userId: req.user.id, isRead: false },
    data: { isRead: true },
  });
  res.status(200).json({ success: true, data: { updated: count } });
});

module.exports = { submitFeedback, submitReport, listMyNotifications, markNotificationRead, markAllNotificationsRead };
