const mongoose = require('mongoose');
const { isHashed, hashPassword } = require('../utils/security');

const UserSchema = new mongoose.Schema({
  email: { 
    type: String, 
    required: true, 
    unique: true, 
    lowercase: true,
    trim: true
  },
  name: { type: String, required: true },
  password: { type: String },
  avatar: { type: String },
  role: { 
    type: String, 
    enum: ['PRINTER', 'SELLER', 'ADMIN', 'OPERATOR'], 
    default: 'SELLER'
  },
  workshop_name: { type: String },
  phone: { type: String },
  address: { type: String },
  description: { type: String },
  google_id: { type: String }
}, { timestamps: true });

// Không bao giờ lưu mật khẩu dạng chữ thường.
UserSchema.pre('save', async function hashPasswordOnSave() {
  if (this.isModified('password') && this.password && !isHashed(this.password)) {
    this.password = await hashPassword(this.password);
  }
});

// Không trả mật khẩu khi serialize document (res.json(user), populate, ...).
UserSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.password;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model('User', UserSchema, 'users');
