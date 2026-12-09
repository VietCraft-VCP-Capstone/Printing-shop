#!/usr/bin/env node
/**
 * Đặt (hoặc tạo) mật khẩu cho tài khoản Printing-shop. Mật khẩu đọc từ biến môi trường NEW_PASSWORD
 * hoặc nhập từ stdin, không truyền qua tham số dòng lệnh (tránh lộ trong history/ps).
 *
 *   docker exec -it vietcraft-printing-backend node scripts/set-password.js admin@vietcraft.print ADMIN
 *
 * Tham số 2 (tùy chọn): role khi tạo mới tài khoản (mặc định SELLER).
 */
require('dotenv').config();
const mongoose = require('mongoose');
const readline = require('readline');
const User = require('../models/user.model');
const { passwordPolicyError } = require('../utils/security');

async function readPassword() {
  if (process.env.NEW_PASSWORD) return process.env.NEW_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => rl.question('Mật khẩu mới: ', (a) => { rl.close(); resolve(a); }));
}

(async () => {
  const [email, role] = process.argv.slice(2);
  if (!email) {
    console.error('Cách dùng: node scripts/set-password.js <email> [ADMIN|PRINTER|SELLER|OPERATOR]');
    process.exit(2);
  }
  const password = await readPassword();
  const policy = passwordPolicyError(password);
  if (policy) {
    console.error(policy);
    process.exit(2);
  }
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'printing' });
  let user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    user = new User({ email, name: email.split('@')[0], role: role || 'SELLER' });
  } else if (role) {
    user.role = role;
  }
  user.password = password; // pre('save') băm bcrypt
  await user.save();
  console.log(`Đã đặt mật khẩu cho ${user._id} (role ${user.role}).`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
