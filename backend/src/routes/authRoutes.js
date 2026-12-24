const express = require('express');
const ctrl = require('../controllers/authController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimiter');
const { registerSchema, loginSchema, refreshSchema, changePasswordSchema, updateProfileSchema } = require('../validators/authValidators');

const router = express.Router();

router.post('/register', registerLimiter, validate({ body: registerSchema }), ctrl.register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), ctrl.login);
router.post('/refresh', validate({ body: refreshSchema }), ctrl.refresh);
router.post('/logout', ctrl.logout);
router.get('/me', authenticate, ctrl.getMe);
router.patch('/me', authenticate, validate({ body: updateProfileSchema }), ctrl.updateMe);
router.patch('/change-password', authenticate, validate({ body: changePasswordSchema }), ctrl.changePassword);

module.exports = router;
