const mongoose = require('mongoose');
const dns = require('dns');

async function connectDB() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('MONGO_URI is not defined in environment variables');
    process.exit(1);
  }

  try {
    try {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    } catch (e) {
      // ignore
    }
    await mongoose.connect(mongoUri, {
      dbName: process.env.MONGO_DB_NAME || 'printing',
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000
    });
    console.log(`Connected to MongoDB (database: ${process.env.MONGO_DB_NAME || 'printing'}) successfully.`);
    await seedBlanksIfEmpty();
    await seedUsersIfEmpty();
    await secureExistingData();
  } catch (err) {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  }
}

async function seedUsersIfEmpty() {
  try {
    const User = require('../models/user.model');

    // Không seed tài khoản có mật khẩu cố định. Tài khoản quản trị tạo bằng:
    //   node scripts/set-password.js <email> [ADMIN|PRINTER|SELLER]
    // Xưởng mặc định (dùng để gán đơn/phôi cũ) không có mật khẩu, chỉ đăng nhập được khi đặt mật khẩu bằng script trên.
    let printer = await User.findOne({ email: 'printer@vietcraft.print' });
    if (!printer) {
      printer = await User.create({
        email: 'printer@vietcraft.print',
        name: 'Chủ Xưởng VietCraft Direct',
        workshop_name: 'Xưởng In VietCraft Direct Hub',
        role: 'PRINTER',
        phone: '0908889999',
        address: 'Khu Công Nghệ Cao, TP. Thủ Đức, TP. HCM',
        description: 'Xưởng in chính hãng VietCraft, công nghệ in Direct-to-Garment hiện đại.'
      });
      console.log('Seeded default Printer workshop (no password).');
    }

    // Migrate any legacy roles to PRINTER
    await User.updateMany(
      { role: { $in: ['OPERATOR', 'POD_FACTORY', 'GARMENT_FACTORY', 'LOGISTICS'] } },
      { $set: { role: 'PRINTER' } }
    );

    // Backfill legacy blanks and orders with default printer if not assigned
    if (printer) {
      const Blank = require('../models/blank.model');
      await Blank.updateMany(
        { $or: [{ printer_id: { $exists: false } }, { printer_id: null }] },
        { $set: { printer_id: printer._id.toString(), printer_name: printer.workshop_name || printer.name } }
      );
      const PrintOrder = require('../models/order.model');
      await PrintOrder.updateMany(
        { $or: [{ printer_id: { $exists: false } }, { printer_id: null }] },
        { $set: { printer_id: printer._id.toString(), printer_name: printer.workshop_name || printer.name } }
      );
    }
  } catch (err) {
    console.error('Seeding users error:', err);
  }
}

/**
 * Chạy mỗi lần khởi động, idempotent:
 *  - mật khẩu mặc định từng seed (123456, password123, ...) bị gỡ: tài khoản phải đặt lại bằng scripts/set-password.js
 *  - mật khẩu còn lưu chữ thường được băm bcrypt
 *  - khóa đối tác demo hard-code bị thu hồi
 */
async function secureExistingData() {
  try {
    const User = require('../models/user.model');
    const Partnership = require('../models/partnership.model');
    const { KNOWN_DEFAULT_PASSWORDS, isHashed, hashPassword } = require('../utils/security');
    const { REVOKED_KEYS } = require('../middleware/partner-key.middleware');

    const users = await User.find({ password: { $exists: true, $nin: [null, ''] } }).select('_id password').lean();
    let disabled = 0;
    let hashed = 0;
    for (const u of users) {
      if (isHashed(u.password)) continue;
      if (KNOWN_DEFAULT_PASSWORDS.has(u.password)) {
        await User.updateOne({ _id: u._id }, { $unset: { password: 1 } });
        disabled += 1;
      } else {
        await User.updateOne({ _id: u._id }, { $set: { password: await hashPassword(u.password) } });
        hashed += 1;
      }
    }
    if (disabled || hashed) {
      console.warn(`[SECURITY MIGRATION] Gỡ ${disabled} mật khẩu mặc định, băm ${hashed} mật khẩu chữ thường.`);
    }

    const revoked = await Partnership.updateMany(
      { api_key: { $in: [...REVOKED_KEYS] } },
      { $unset: { api_key: 1 }, $set: { status: 'REJECTED', rejection_reason: 'Khóa demo đã bị thu hồi vì lý do bảo mật.' } }
    );
    if (revoked.modifiedCount) {
      console.warn(`[SECURITY MIGRATION] Thu hồi ${revoked.modifiedCount} khóa đối tác demo.`);
    }
  } catch (err) {
    console.error('Security migration error:', err);
  }
}

async function seedBlanksIfEmpty() {
  try {
    const Blank = require('../models/blank.model');
    const count = await Blank.countDocuments();
    if (count > 0) return;

    console.log('Seeding initial Blank products for Printing Shop...');
    
    await Blank.create([
      {
        title: 'Áo Thun Cotton Basic 2D',
        description: 'Phôi áo thun 100% cotton, co giãn 4 chiều, thích hợp in chuyển nhiệt hoặc in trực tiếp (DTG).',
        category: 'Trang phục',
        default_image: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&q=80&w=400',
        variations: [
          { sku: 'BLANK-TSHIRT-W-S', color: 'Trắng', size: 'S', material: 'Cotton 100%', base_cost: 120000 },
          { sku: 'BLANK-TSHIRT-W-M', color: 'Trắng', size: 'M', material: 'Cotton 100%', base_cost: 120000 },
          { sku: 'BLANK-TSHIRT-W-L', color: 'Trắng', size: 'L', material: 'Cotton 100%', base_cost: 125000 },
          { sku: 'BLANK-TSHIRT-B-S', color: 'Đen', size: 'S', material: 'Cotton 100%', base_cost: 120000 },
          { sku: 'BLANK-TSHIRT-B-M', color: 'Đen', size: 'M', material: 'Cotton 100%', base_cost: 120000 },
          { sku: 'BLANK-TSHIRT-B-L', color: 'Đen', size: 'L', material: 'Cotton 100%', base_cost: 125000 }
        ]
      },
      {
        title: 'Cốc Sứ Trắng Quai C',
        description: 'Cốc sứ cao cấp chịu nhiệt, phủ men bóng dùng cho in chuyển nhiệt chuyển sắc sắc nét.',
        category: 'Đồ gia dụng',
        default_image: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&q=80&w=400',
        variations: [
          { sku: 'BLANK-MUG-W-STD', color: 'Trắng', size: 'Standard', material: 'Gốm sứ', base_cost: 65000 }
        ]
      },
      {
        title: 'Tranh Canvas Khung Gỗ',
        description: 'Vải canvas sợi cotton bọc trên khung gỗ thông chắc chắn, độ bền màu trên 10 năm.',
        category: 'Trang trí nhà cửa',
        default_image: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?auto=format&fit=crop&q=80&w=400',
        variations: [
          { sku: 'BLANK-CANVAS-3040', color: 'Vải bố', size: '30x40 cm', material: 'Vải Canvas & Gỗ', base_cost: 150000 },
          { sku: 'BLANK-CANVAS-4060', color: 'Vải bố', size: '40x60 cm', material: 'Vải Canvas & Gỗ', base_cost: 210000 }
        ]
      }
    ]);
    console.log('Seeding blanks successfully.');
  } catch (err) {
    console.error('Seeding blanks error:', err);
  }
}

module.exports = connectDB;
