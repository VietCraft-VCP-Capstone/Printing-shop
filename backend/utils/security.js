const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const BCRYPT_COST = 12;
const BCRYPT_PREFIX = /^\$2[aby]\$\d{2}\$/;

// Mật khẩu từng được seed hoặc dùng làm mặc định trong mã nguồn cũ.
// Tài khoản còn giữ các giá trị này bị vô hiệu hoá mật khẩu khi khởi động (xem config/db.js).
const KNOWN_DEFAULT_PASSWORDS = new Set(['123456', 'password123', 'password', '12345678']);

const COMMON_PASSWORDS = new Set([
  ...KNOWN_DEFAULT_PASSWORDS,
  '123456789', '1234567890', 'qwerty123', 'abc12345', '11111111', '00000000',
  'iloveyou', 'admin123', 'matkhau', 'matkhau123', '88888888', '66666666'
]);

function isHashed(value) {
  return typeof value === 'string' && BCRYPT_PREFIX.test(value);
}

async function hashPassword(plain) {
  return bcrypt.hash(String(plain), BCRYPT_COST);
}

/**
 * Kiểm tra mật khẩu. Tài khoản không có mật khẩu (tạo qua Google) luôn trả false.
 * Bản ghi cũ còn lưu chữ thường được so sánh hằng thời gian và báo needsRehash để băm lại.
 */
async function verifyPassword(plain, stored) {
  if (typeof plain !== 'string' || !plain || typeof stored !== 'string' || !stored) {
    return { ok: false, needsRehash: false };
  }
  if (isHashed(stored)) {
    return { ok: await bcrypt.compare(plain, stored), needsRehash: false };
  }
  const a = crypto.createHash('sha256').update(plain).digest();
  const b = crypto.createHash('sha256').update(stored).digest();
  const ok = crypto.timingSafeEqual(a, b);
  return { ok, needsRehash: ok };
}

/** Trả về thông báo lỗi nếu mật khẩu quá yếu, ngược lại null. */
function passwordPolicyError(plain) {
  if (typeof plain !== 'string' || plain.length < 8) {
    return 'Mật khẩu phải có ít nhất 8 ký tự.';
  }
  if (plain.length > 128) {
    return 'Mật khẩu quá dài (tối đa 128 ký tự).';
  }
  if (!/[A-Za-z]/.test(plain) || !/\d/.test(plain)) {
    return 'Mật khẩu phải có cả chữ và số.';
  }
  if (COMMON_PASSWORDS.has(plain.toLowerCase())) {
    return 'Mật khẩu quá phổ biến, vui lòng chọn mật khẩu khác.';
  }
  return null;
}

/**
 * Giới hạn tần suất đơn giản trong bộ nhớ (một tiến trình).
 * keyFn(req) trả về khoá; nhiều khoá (IP, email) được kiểm tra độc lập.
 */
function rateLimit({ windowMs, max, keys, message }) {
  const buckets = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  }, Math.min(windowMs, 60_000)).unref();

  return (req, res, next) => {
    const now = Date.now();
    for (const keyFn of keys) {
      const raw = keyFn(req);
      if (!raw) continue;
      const k = `${keyFn.name || 'k'}:${raw}`;
      let b = buckets.get(k);
      if (!b || b.reset <= now) {
        b = { count: 0, reset: now + windowMs };
        buckets.set(k, b);
      }
      b.count += 1;
      if (b.count > max) {
        const retry = Math.ceil((b.reset - now) / 1000);
        res.set('Retry-After', String(retry));
        console.warn(`[RATE LIMIT] ${req.method} ${req.path} key=${keyFn.name} ip=${req.ip}`);
        return res.status(429).json({ error: message || 'Quá nhiều yêu cầu, vui lòng thử lại sau.' });
      }
    }
    next();
  };
}

function byIp(req) { return req.ip; }
function byEmail(req) {
  const e = req.body && typeof req.body.email === 'string' ? req.body.email.toLowerCase().trim() : '';
  return e || null;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

function maskEmail(email) {
  const s = String(email || '');
  const at = s.indexOf('@');
  if (at < 1) return '***';
  return `${s[0]}***${s.slice(at)}`;
}

module.exports = {
  KNOWN_DEFAULT_PASSWORDS,
  isHashed,
  hashPassword,
  verifyPassword,
  passwordPolicyError,
  rateLimit,
  byIp,
  byEmail,
  safeEqual,
  maskEmail
};
