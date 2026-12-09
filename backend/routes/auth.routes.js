const express = require('express');
const AuthController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { rateLimit, byIp, byEmail } = require('../utils/security');

const router = express.Router();

// 10 lần / 15 phút cho mỗi IP và mỗi email.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keys: [byIp, byEmail],
  message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.'
});
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keys: [byIp],
  message: 'Quá nhiều lượt đăng ký từ địa chỉ này. Vui lòng thử lại sau.'
});

router.post('/google', loginLimiter, AuthController.googleLogin);
router.post('/login', loginLimiter, AuthController.login);
router.post('/register', registerLimiter, AuthController.register);

// Đăng nhập nhanh chỉ dành cho máy dev: phải bật tường minh và không bao giờ ở production.
if (process.env.ENABLE_DEV_LOGIN === '1' && process.env.NODE_ENV !== 'production') {
  console.warn('[DEV LOGIN] /api/auth/dev-login đang BẬT (chỉ dùng cho môi trường phát triển).');
  router.post('/dev-login', AuthController.devLogin);
}

router.get('/me', authenticate, AuthController.getCurrentUser);
router.put('/profile', authenticate, AuthController.updateProfile);

module.exports = router;
