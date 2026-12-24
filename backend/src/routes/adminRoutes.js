const express = require('express');
const ctrl = require('../controllers/adminController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const {
  reportReviewSchema,
  adminUserQuerySchema,
  adminReportQuerySchema,
  auditLogQuerySchema,
  adminFeedbackQuerySchema,
} = require('../validators/miscValidators');
const { z } = require('zod');

const router = express.Router();

router.use(authenticate, requireRole('ADMIN'));

router.get('/dashboard', ctrl.getDashboardSummary);
router.get('/users', validate({ query: adminUserQuerySchema }), ctrl.listUsers);
router.patch('/users/:id/status', validate({ body: z.object({ isActive: z.boolean() }) }), ctrl.setUserActiveStatus);
router.get('/resources/pending', ctrl.listPendingResources);
router.get('/reports', validate({ query: adminReportQuerySchema }), ctrl.listReports);
router.patch('/reports/:id', validate({ body: reportReviewSchema }), ctrl.reviewReport);
router.get('/audit-logs', validate({ query: auditLogQuerySchema }), ctrl.listAuditLogs);
router.get('/feedback', validate({ query: adminFeedbackQuerySchema }), ctrl.listFeedback);

module.exports = router;
