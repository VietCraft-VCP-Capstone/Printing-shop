const PrintOrder = require('../models/order.model');
const WebhookService = require('../services/webhook.service');
const RefundProxyService = require('../services/refund-proxy.service');
const { uploadToCloudinary, isCloudinaryEnabled } = require('../services/cloudinary.service');

async function filterRefundsForUser(user, rawList) {
  const pId = user._id.toString();
  const myOrders = await PrintOrder.find({
    $or: [
      { printer_id: pId },
      ...(user.email === 'printer@vietcraft.print' || user.role === 'ADMIN' ? [{ printer_id: { $exists: false } }, { printer_id: null }] : [])
    ]
  }).select('order_code').lean();
  const myCodes = new Set(myOrders.map(o => o.order_code));
  return rawList.filter(r => {
    const code = r.order_code || r.order_id?.order_code || '';
    if (myCodes.has(code)) return true;
    return false;
  });
}

class OrderController {
  static async getAllOrders(req, res) {
    try {
      let filter = {};

      if (req.user) {
        const role = req.user.role;
        if (role === 'SELLER') {
          // Seller chi thay don do shop cua minh dat in
          const sId = req.user._id.toString();
          filter.$or = [
            { seller_id: sId },
            { seller_id: req.user.email }
          ];
        } else {
          // PRINTER: Chi thay don duoc chi dinh cho dung xuong cua minh
          const pId = req.user._id.toString();
          filter.$or = [
            { printer_id: pId },
            ...(req.user.email === 'printer@vietcraft.print' || req.user.email === 'admin@vietcraft.print'
              ? [{ printer_id: { $exists: false } }, { printer_id: null }]
              : [])
          ];
        }
      }

      const orders = await PrintOrder.find(filter).sort({ createdAt: -1 });
      res.json(orders);
    } catch (err) {
      console.error('[ERROR]', req.method, req.originalUrl, err.message);
      res.status(500).json({ error: 'Đã xảy ra lỗi máy chủ.' });
    }
  }

  static async receiveOrder(req, res) {
    try {
      const orderData = req.body || {};
      if (typeof orderData.order_code !== 'string' || !orderData.order_code.trim()) {
        return res.status(400).json({ error: 'Thiếu order_code.' });
      }

      const existing = await PrintOrder.findOne({ order_code: orderData.order_code });
      if (existing) {
        return res.status(200).json({ message: 'Order already dispatched', order: existing });
      }

      const User = require('../models/user.model');
      let printer_id = null;
      let printer_name = null;

      if (req.partner && req.partner.kind === 'partnership') {
        // Khóa đối tác: xưởng luôn là xưởng của thỏa thuận, không lấy từ body.
        const partnership = req.partner.partnership;
        printer_id = partnership.printer_id?._id?.toString() || partnership.printer_id?.toString();
        printer_name = partnership.printer_name || partnership.printer_id?.workshop_name || partnership.printer_id?.name;
      } else {
        // Khóa hệ thống của VietCraft: chấp nhận printer_id trong body nếu là xưởng có thật.
        if (orderData.printer_id && /^[a-f0-9]{24}$/i.test(String(orderData.printer_id))) {
          const p = await User.findOne({ _id: String(orderData.printer_id), role: { $in: ['PRINTER', 'ADMIN'] } })
            .select('_id name workshop_name').lean();
          if (p) {
            printer_id = p._id.toString();
            printer_name = p.workshop_name || p.name;
          }
        }
        if (!printer_id) {
          const defaultPrinter = await User.findOne({ role: { $in: ['PRINTER', 'ADMIN'] } }).select('_id name workshop_name').lean();
          if (defaultPrinter) {
            printer_id = defaultPrinter._id.toString();
            printer_name = defaultPrinter.workshop_name || defaultPrinter.name;
          }
        }
      }

      const newPrintOrder = await PrintOrder.create({
        vietcraft_order_id: orderData.vietcraft_order_id,
        order_code: orderData.order_code,
        printer_id,
        printer_name,
        shop_name: orderData.shop_name || 'VietCraft Shop',
        seller_id: orderData.seller_id,
        buyer_name: orderData.buyer_name,
        recipient_phone: orderData.recipient_phone || orderData.shipping_address?.phone || '',
        shipping_address: orderData.shipping_address,
        items: orderData.items,
        status: 'RECEIVED'
      });

      console.log(`[ORDER DISPATCH] Received order ${orderData.order_code} from VietCraft (${orderData.shop_name || 'VietCraft Shop'}) for printer ${printer_name} (${printer_id}).`);
      res.status(201).json(newPrintOrder);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  static async updateStatus(req, res) {
    try {
      const { status, rejection_reason } = req.body;
      const orderId = req.params.id;

      const existingOrder = await PrintOrder.findById(orderId);
      if (!existingOrder) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // Kiem tra quyen so huu cua xuong in
      if (req.user && req.user.role === 'PRINTER') {
        const pId = req.user._id.toString();
        if (existingOrder.printer_id && existingOrder.printer_id !== pId && req.user.email !== 'printer@vietcraft.print') {
          return res.status(403).json({ error: 'Bạn không có quyền thao tác trên đơn hàng của xưởng khác.' });
        }
      }

      const updateData = { status };
      if (status === 'REJECTED' && rejection_reason) {
        updateData.rejection_reason = rejection_reason;
      }

      const order = await PrintOrder.findByIdAndUpdate(
        orderId, 
        updateData, 
        { returnDocument: 'after' }
      );

      console.log(`[STATUS UPDATE] Order ${order.order_code} status changed to ${status}`);

      // Call webhook asynchronously
      WebhookService.sendStatusUpdate(order.order_code, order.vietcraft_order_id, status, order.rejection_reason);

      res.json(order);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  static async receiveRefundRequest(req, res) {
    try {
      const { refund_request_id, order_code } = req.body || {};
      if (!refund_request_id || !order_code) {
        return res.status(400).json({ error: 'Thiếu refund_request_id hoặc order_code.' });
      }
      const order = await PrintOrder.findOne({ order_code }).select('_id order_code status').lean();
      if (!order) {
        console.warn(`[PRINTING REFUND] Đơn in ${order_code} chưa lưu trữ tại xưởng in cục bộ, xử lý theo mã đơn VietCraft.`);
        return res.status(202).json({ accepted: true, printing_order_id: null, refund_request_id });
      }
      return res.status(202).json({ accepted: true, printing_order_id: order._id, refund_request_id });
    } catch (err) { return console.error('[ERROR]', req.method, req.originalUrl, err.message);
      res.status(500).json({ error: 'Đã xảy ra lỗi máy chủ.' }); }
  }

  static async getRefundRequests(req, res) {
    try {
      const allRefunds = await RefundProxyService.list();
      const rawList = Array.isArray(allRefunds) ? allRefunds : (allRefunds?.data || []);
      if (req.user && req.user.role === 'PRINTER') {
        return res.json(await filterRefundsForUser(req.user, rawList));
      }
      res.json(rawList);
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  }

  static async uploadRefundEvidence(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Hãy chọn một tệp hình ảnh hoặc video minh chứng.' });
      }
      if (isCloudinaryEnabled()) {
        try {
          const cloudResult = await uploadToCloudinary(req.file.path, 'vietcraft/printing-shop/refunds');
          return res.status(201).json({
            url: cloudResult.url,
            storage: 'cloudinary'
          });
        } catch (cloudErr) {
          console.warn('[Cloudinary Warning] Lỗi upload Cloudinary minh chứng, chuyển fallback local:', cloudErr.message);
        }
      }
      const fileUrl = `/uploads/blanks/${req.file.filename}`;
      return res.status(201).json({
        url: fileUrl,
        storage: 'local'
      });
    } catch (err) {
      console.error('[ERROR]', req.method, req.originalUrl, err.message);
      res.status(500).json({ error: 'Đã xảy ra lỗi máy chủ.' });
    }
  }

  static async respondToRefundRequest(req, res) {
    try {
      const { decision, note, evidence } = req.body;
      if (!['APPROVE', 'REJECT'].includes(decision) || !note?.trim()) {
        return res.status(400).json({ error: 'Cần chọn quyết định và ghi chú phản hồi.' });
      }
      if (decision === 'REJECT' && (!Array.isArray(evidence) || evidence.length === 0)) {
        return res.status(400).json({ error: 'Khi từ chối yêu cầu, xưởng in bắt buộc phải cung cấp ít nhất 1 hình ảnh hoặc video minh chứng đối chiếu.' });
      }
      if (req.user?.role === 'PRINTER') {
        const allRefunds = await RefundProxyService.list();
        const rawList = Array.isArray(allRefunds) ? allRefunds : (allRefunds?.data || []);
        const mine = await filterRefundsForUser(req.user, rawList);
        const requestId = String(req.params.requestId);
        const owned = mine.some(item => String(item._id) === requestId || String(item.id) === requestId);
        if (!owned) {
          return res.status(403).json({ error: 'Bạn không có quyền xử lý yêu cầu đổi trả của xưởng khác.' });
        }
      }
      res.json(await RefundProxyService.respond(req.params.requestId, decision, note.trim(), evidence || []));
    } catch (err) { res.status(502).json({ error: err.message }); }
  }

  static async shipOrder(req, res) {
    try {
      const { carrier } = req.body;
      const orderId = req.params.id;

      const existingOrder = await PrintOrder.findById(orderId);
      if (!existingOrder) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // Kiem tra quyen so huu cua xuong in
      if (req.user && req.user.role === 'PRINTER') {
        const pId = req.user._id.toString();
        if (existingOrder.printer_id && existingOrder.printer_id !== pId && req.user.email !== 'printer@vietcraft.print') {
          return res.status(403).json({ error: 'Bạn không có quyền giao đơn hàng của xưởng khác.' });
        }
      }

      if (!['GHN', 'GHTK'].includes(carrier)) {
        return res.status(400).json({ error: 'Invalid shipping carrier. Must be GHN or GHTK' });
      }

      const prefix = carrier === 'GHN' ? 'GHN' : 'GHTK';
      const randDigits = Math.floor(100000000 + Math.random() * 900000000);
      const trackingNumber = `${prefix}${randDigits}`;

      const order = await PrintOrder.findByIdAndUpdate(
        orderId,
        {
          status: 'SHIPPED',
          carrier,
          tracking_number: trackingNumber,
          shipped_at: new Date()
        },
        { returnDocument: 'after' }
      );

      console.log(`[SHIPPING DELEGATION] Order ${order.order_code} shipped via ${carrier} with tracking: ${trackingNumber}`);

      // Call webhook asynchronously
      WebhookService.sendTrackingInfo(order.order_code, order.vietcraft_order_id, carrier, trackingNumber);

      res.json(order);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }
}

module.exports = OrderController;
