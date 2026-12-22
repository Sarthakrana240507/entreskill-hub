const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError } = require('../utils/errors');

/**
 * POST /api/v1/feedback
 */
const submitFeedback = asyncHandler(async (req, res) => {
  const feedback = await prisma.feedback.create({ data: { userId: req.user.id, ...req.body } });
  res.status(201).json({ success: true, data: { feedback } });
});

/**
 * POST /api/v1/reports
 */
const submitReport = asyncHandler(async (req, res) => {
  const report = await prisma.report.create({ data: { filedById: req.user.id, ...req.body } });
  res.status(201).json({ success: true, data: { report } });
});

/**
 * GET /api/v1/notifications/mine
 */
const listMyNotifications = asyncHandler(async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.status(200).json({ success: true, data: { notifications } });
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

module.exports = { submitFeedback, submitReport, listMyNotifications, markNotificationRead };
