const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config();

const connectDB = require('./config/db');
const apiRoutes = require('./routes');

const app = express();
const PORT = process.env.PORT || 8880;

app.disable('x-powered-by');
// Chạy sau nginx (1 hop). Đặt TRUST_PROXY=0 nếu backend được truy cập trực tiếp.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));

// Header bảo mật cho mọi response (API là JSON, không cần chạy script).
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Resource-Policy': 'same-site'
  });
  next();
});

// CORS: portal print.<domain> gọi cùng origin qua nginx nên không cần CORS.
// Chỉ mở cho các origin liệt kê trong CORS_ORIGINS (phân tách bằng dấu phẩy), ví dụ khi chạy Vite dev.
const corsOrigins = (process.env.CORS_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://localhost:5174'))
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || corsOrigins.includes(origin) ? origin || false : false),
  credentials: false
}));
app.use(express.json({ limit: '2mb' }));

// Ảnh phôi/minh chứng đã upload. Sandbox + nosniff để file lạ (kể cả file cũ) không chạy được script.
app.use('/uploads', (req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'cross-origin'
  });
  if (!/\.(jpe?g|png|webp|gif|mp4|webm|mov)$/i.test(req.path)) {
    res.set('Content-Disposition', 'attachment');
  }
  next();
}, express.static(path.join(__dirname, 'uploads'), { dotfiles: 'deny', index: false }));

// Initialize Database connection & seed
connectDB();

// Bind Modular API routes
app.use('/api', apiRoutes);

// Default status route
app.get('/', (req, res) => {
  res.json({ service: 'printing-shop-backend', status: 'online' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Không tìm thấy.' });
});

// Lỗi chưa bắt (multer, body-parser, ...): trả thông điệp chung, không lộ chi tiết nội bộ.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || (err.name === 'MulterError' ? 400 : 500);
  if (status >= 500) {
    console.error('[UNHANDLED ERROR]', req.method, req.originalUrl, err);
  }
  let message = 'Đã xảy ra lỗi máy chủ.';
  if (err.type === 'entity.parse.failed') message = 'Dữ liệu JSON không hợp lệ.';
  else if (err.type === 'entity.too.large') message = 'Dữ liệu gửi lên quá lớn.';
  else if (err.name === 'MulterError') message = err.code === 'LIMIT_FILE_SIZE' ? 'File quá lớn.' : 'File tải lên không hợp lệ.';
  else if (status < 500 && err.message && !err.type) message = err.message; // lỗi chủ động (vd. fileFilter)
  res.status(status < 500 ? status : 500).json({ error: message });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Printing Shop Backend is running on port ${PORT}`);
});
