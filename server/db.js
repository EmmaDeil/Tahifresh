import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.DB_PATH || path.join(import.meta.dirname, 'data', 'orders.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    status TEXT NOT NULL,
    method TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    area TEXT NOT NULL,
    address TEXT NOT NULL,
    note TEXT NOT NULL,
    payment TEXT NOT NULL,
    items_json TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    delivery_fee INTEGER NOT NULL,
    total INTEGER NOT NULL,
    feedback_token TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS status_history (
    order_id TEXT NOT NULL,
    status TEXT NOT NULL,
    at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS feedback (
    order_id TEXT PRIMARY KEY,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL
  );
`);

// Databases created before saved addresses existed need the new columns
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
for (const col of ['area', 'address']) {
  if (!userColumns.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
}

const toOrder = (r) =>
  r && {
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    status: r.status,
    method: r.method,
    customer: { name: r.customer_name, email: r.customer_email, phone: r.customer_phone },
    area: r.area,
    address: r.address,
    note: r.note,
    payment: r.payment,
    items: JSON.parse(r.items_json),
    subtotal: r.subtotal,
    deliveryFee: r.delivery_fee,
    total: r.total,
    feedbackToken: r.feedback_token,
  };

export function insertOrder(o) {
  db.prepare(
    `INSERT INTO orders (id, created_at, updated_at, status, method, customer_name, customer_email,
      customer_phone, area, address, note, payment, items_json, subtotal, delivery_fee, total, feedback_token)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    o.id, o.createdAt, o.createdAt, 'received', o.method, o.customer.name, o.customer.email,
    o.customer.phone, o.area, o.address, o.note, o.payment, JSON.stringify(o.items),
    o.subtotal, o.deliveryFee, o.total, o.feedbackToken
  );
  db.prepare('INSERT INTO status_history (order_id, status, at) VALUES (?, ?, ?)').run(
    o.id, 'received', o.createdAt
  );
}

export const getOrder = (id) => toOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));

export const getOrderByToken = (token) =>
  toOrder(db.prepare('SELECT * FROM orders WHERE feedback_token = ?').get(token));

export function listOrders() {
  const feedback = new Map(
    db.prepare('SELECT order_id, rating, comment FROM feedback').all().map((f) => [f.order_id, f])
  );
  return db
    .prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200')
    .all()
    .map((r) => {
      // The feedback token is a private link for the customer, so it is not exposed to the dashboard
      const { feedbackToken, ...order } = toOrder(r);
      return { ...order, feedback: feedback.get(order.id) || null };
    });
}

export function updateStatus(id, status) {
  const at = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, at, id);
  db.prepare('INSERT INTO status_history (order_id, status, at) VALUES (?, ?, ?)').run(id, status, at);
}

export const getFeedback = (orderId) =>
  db.prepare('SELECT rating, comment, created_at FROM feedback WHERE order_id = ?').get(orderId) || null;

export function saveFeedback(orderId, rating, comment) {
  db.prepare('INSERT INTO feedback (order_id, rating, comment, created_at) VALUES (?, ?, ?, ?)').run(
    orderId, rating, comment, new Date().toISOString()
  );
}

// ─── Accounts ────────────────────────────────────────────────────────────────

const toUser = (r) =>
  r && {
    id: r.id,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    area: r.area,
    address: r.address,
  };

export function createUser({ email, firstName, lastName, area, address, passwordHash }) {
  const info = db
    .prepare(
      `INSERT INTO users (email, first_name, last_name, area, address, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(email, firstName, lastName, area, address, passwordHash, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

export const updateAddress = (userId, area, address) =>
  db.prepare('UPDATE users SET area = ?, address = ? WHERE id = ?').run(area, address, userId);

export const findUserByEmail = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email);

export const getUser = (id) => toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));

export const setPassword = (userId, passwordHash) =>
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);

export function createSession(tokenHash, userId, expiresAt) {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash, userId, expiresAt
  );
}

export function getSessionUser(tokenHash) {
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, new Date().toISOString());
  return toUser(row);
}

export const deleteSession = (tokenHash) =>
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);

export const deleteUserSessions = (userId) =>
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

export function createPasswordReset(tokenHash, userId, expiresAt) {
  // Only the newest reset link works
  db.prepare('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?').run(
    userId, new Date().toISOString()
  );
  db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash, userId, expiresAt
  );
}

// Returns the user id and consumes the token, so a reset link can only be used once
export function consumePasswordReset(tokenHash) {
  const row = db
    .prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?')
    .get(tokenHash, new Date().toISOString());
  if (!row) return null;
  db.prepare('DELETE FROM password_resets WHERE token_hash = ?').run(tokenHash);
  return row.user_id;
}
