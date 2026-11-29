import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { calcDeliveryFee, deliveryAreas, PICKUP_ADDRESS } from '../src/data/delivery.ts';
import { isClosed, nextStatus, statusLabels } from '../src/data/orderStatus.ts';
import { products } from '../src/data/products.ts';
import { authRouter } from './auth.js';
import {
  getFeedback,
  getOrder,
  getOrderByToken,
  insertOrder,
  listOrders,
  saveFeedback,
  updateStatus,
} from './db.js';
import { limiter } from './limiter.js';
import { sendFeedbackNotice, sendOrderEmails, sendStatusEmail } from './mail.js';

const PORT = process.env.PORT || 4000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://localhost:5173,https://emmadeil.github.io')
  .split(',')
  .map((o) => o.trim());

const app = express();
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '20kb' }));
app.use('/api/auth', authRouter);

const orderLimit = limiter(10);
const adminLimit = limiter(100);
const feedbackLimit = limiter(30);

const sha = (s) => crypto.createHash('sha256').update(s).digest();
const requireAdmin = (req, res, next) => {
  if (!ADMIN_TOKEN) return res.status(503).json({ error: 'Admin access is not configured.' });
  const given = (req.get('authorization') || '').replace(/^Bearer /, '');
  if (!crypto.timingSafeEqual(sha(given), sha(ADMIN_TOKEN))) {
    return res.status(401).json({ error: 'Invalid admin token.' });
  }
  next();
};

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function buildOrder(body) {
  const customer = {
    name: str(body.name, 100),
    email: str(body.email, 150),
    phone: str(body.phone, 30),
  };
  const method = body.method === 'pickup' ? 'pickup' : body.method === 'delivery' ? 'delivery' : '';
  const area = str(body.area, 50);
  const address = str(body.address, 250);
  const note = str(body.note, 500);
  const payment = body.payment === 'transfer' ? 'Bank transfer' : 'Pay securely online';

  if (!customer.name) return { error: 'Name is required.' };
  if (!emailRe.test(customer.email)) return { error: 'A valid email is required.' };
  if (customer.phone.length < 7) return { error: 'A valid phone number is required.' };
  if (!method) return { error: 'Choose delivery or pick-up.' };
  if (method === 'delivery') {
    if (!deliveryAreas.includes(area)) return { error: 'Choose a valid delivery area.' };
    if (!address) return { error: 'Street address is required for delivery.' };
  }

  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) {
    return { error: 'Your basket is empty.' };
  }

  // Prices always come from the catalogue, never from the browser
  const items = [];
  for (const raw of body.items) {
    const product = products.find((p) => p.id === raw?.id);
    const quantity = Number(raw?.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return { error: 'Your basket contains an invalid item.' };
    }
    items.push({ name: product.name, unit: product.unit, price: product.price, quantity });
  }

  const subtotal = items.reduce((a, i) => a + i.price * i.quantity, 0);
  const deliveryFee = calcDeliveryFee(method, area, subtotal);

  return {
    order: {
      id: `TF-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${crypto
        .randomInt(0, 36 ** 4)
        .toString(36)
        .toUpperCase()
        .padStart(4, '0')}`,
      createdAt: new Date().toISOString(),
      feedbackToken: crypto.randomBytes(16).toString('hex'),
      customer,
      method,
      area: method === 'delivery' ? area : '',
      address: method === 'delivery' ? address : PICKUP_ADDRESS,
      note,
      payment,
      items,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
    },
  };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/orders', orderLimit, async (req, res) => {
  const { order, error } = buildOrder(req.body || {});
  if (error) return res.status(400).json({ error });

  try {
    insertOrder({ ...order, status: 'received' });
  } catch (err) {
    console.error('Failed to save order', err);
    return res.status(500).json({ error: 'We could not process your order right now. Please try again.' });
  }

  const result = await sendOrderEmails(order);
  res.status(201).json({
    orderId: order.id,
    total: order.total,
    deliveryFee: order.deliveryFee,
    customerEmailSent: result.customerEmailSent,
  });
});

app.get('/api/admin/orders', adminLimit, requireAdmin, (_req, res) => {
  res.json({ orders: listOrders() });
});

app.patch('/api/admin/orders/:id/status', adminLimit, requireAdmin, async (req, res) => {
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  const status = req.body?.status;
  const allowed = status === 'cancelled' ? !isClosed(order.status) : status === nextStatus(order.method, order.status);
  if (!allowed) {
    return res
      .status(409)
      .json({ error: `Cannot change from "${statusLabels[order.status]}" to "${statusLabels[status] || status}".` });
  }

  updateStatus(order.id, status);
  const emailSent = await sendStatusEmail({ ...order, status });
  res.json({ orderId: order.id, status, emailSent });
});

app.get('/api/feedback/:token', feedbackLimit, (req, res) => {
  const order = getOrderByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'This feedback link is not valid.' });
  res.json({
    orderId: order.id,
    customerName: order.customer.name,
    items: order.items.map((i) => i.name),
    canSubmit: order.status === 'delivered',
    submitted: Boolean(getFeedback(order.id)),
  });
});

app.post('/api/feedback/:token', feedbackLimit, async (req, res) => {
  const order = getOrderByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'This feedback link is not valid.' });
  if (order.status !== 'delivered') {
    return res.status(409).json({ error: 'Feedback opens once your order has been delivered.' });
  }
  if (getFeedback(order.id)) return res.status(409).json({ error: 'Feedback was already submitted. Thank you!' });

  const rating = Number(req.body?.rating);
  const comment = str(req.body?.comment, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please choose a rating from 1 to 5.' });
  }

  saveFeedback(order.id, rating, comment);
  await sendFeedbackNotice(order, rating, comment);
  res.status(201).json({ ok: true });
});

app.listen(PORT, () => console.log(`Order server listening on http://localhost:${PORT}`));
