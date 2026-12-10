const Partnership = require('../models/partnership.model');
const { safeEqual } = require('../utils/security');

// Khóa demo từng được seed sẵn trong mã nguồn; luôn bị từ chối.
const REVOKED_KEYS = new Set(['psk_live_demo_vietcraft_2026']);

/**
 * Xác định bên gọi qua X-API-Key:
 *  - khóa hệ thống PRINTING_SHOP_API_KEY (VietCraft backend)  -> req.partner = { kind: 'master' }
 *  - khóa đối tác của thỏa thuận ACCEPTED                     -> req.partner = { kind: 'partnership', partnership }
 * Trả về null nếu không có khóa hoặc khóa không hợp lệ.
 */
async function resolvePartnerKey(rawKey) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key || REVOKED_KEYS.has(key)) return null;

  const master = (process.env.PRINTING_SHOP_API_KEY || '').trim();
  if (master && safeEqual(key, master)) return { kind: 'master' };

  const partnership = await Partnership.findOne({ api_key: key, status: 'ACCEPTED' })
    .populate('printer_id', 'name workshop_name role');
  if (!partnership) return null;
  return { kind: 'partnership', partnership };
}

async function requirePartnerKey(req, res, next) {
  try {
    const partner = await resolvePartnerKey(req.headers['x-api-key']);
    if (!partner) {
      console.warn(`[PARTNER KEY] rejected ${req.method} ${req.originalUrl} ip=${req.ip}`);
      return res.status(401).json({ error: 'Thiếu hoặc sai API Key đối tác.' });
    }
    req.partner = partner;
    next();
  } catch (err) {
    console.error('[PARTNER KEY ERROR]', err.message);
    res.status(500).json({ error: 'Lỗi xác thực đối tác.' });
  }
}

module.exports = { resolvePartnerKey, requirePartnerKey, REVOKED_KEYS };
