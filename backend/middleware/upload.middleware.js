const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const uploadDir = path.join(__dirname, '../uploads/blanks');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Loại file được phép -> đuôi lưu trên đĩa. Đuôi lấy theo loại, không theo tên file client gửi.
// SVG/HTML không được phép: chúng chạy được script khi mở trực tiếp.
const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = ALLOWED[file.mimetype] || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  if (ALLOWED[file.mimetype]) {
    cb(null, true);
  } else {
    const err = new Error('Chỉ chấp nhận file ảnh (PNG, JPG, WEBP, GIF) hoặc video (MP4, WEBM, MOV).');
    err.status = 400;
    cb(err, false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // Tối đa 50MB cho video và ảnh
    files: 1
  },
  fileFilter
});

/** Nhận diện loại file thật từ các byte đầu. */
function sniff(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'image/gif';
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  if (buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
    return buf.toString('ascii', 8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
  }
  return null;
}

/** Chạy sau upload.single(): xoá file nếu nội dung không khớp loại ảnh/video được phép. */
function verifyMagic(req, res, next) {
  if (!req.file) return next();
  let head = Buffer.alloc(0);
  try {
    const fd = fs.openSync(req.file.path, 'r');
    head = Buffer.alloc(16);
    const n = fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    head = head.subarray(0, n);
  } catch {
    // xử lý như file không hợp lệ
  }
  const actual = sniff(head);
  const isVideo = (t) => t && t.startsWith('video/');
  const ok = actual && (actual === req.file.mimetype || (isVideo(actual) && isVideo(req.file.mimetype)));
  if (!ok) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'Nội dung file không phải ảnh/video hợp lệ.' });
  }
  next();
}

upload.verifyMagic = verifyMagic;
module.exports = upload;
