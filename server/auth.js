import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { deliveryAreas } from '../src/data/delivery.ts';
import {
  consumePasswordReset,
  createPasswordReset,
  createSession,
  createUser,
  deleteSession,
  deleteUserSessions,
  findUserByEmail,
  getSessionUser,
  getUser,
  setPassword,
  updateAddress,
} from './db.js';
import { limiter } from './limiter.js';
import { sendPasswordResetEmail } from './mail.js';

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 30;
const RESET_MINUTES = 60;
const SITE_URL = (process.env.SITE_URL || 'http://localhost:5173').replace(/\/$/, '');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(actual, Buffer.from(key, 'hex'));
}

// Checked when the email is unknown, so login takes the same time either way
const dummyHash = await hashPassword(crypto.randomBytes(8).toString('hex'));

const validPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128;
const PASSWORD_ERROR = 'Password must be 8 to 128 characters.';

function startSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  createSession(sha(token), userId, expires);
  return token;
}

const bearer = (req) => (req.get('authorization') || '').replace(/^Bearer /, '');

// Returns { area, address } or { error }
function readAddress(body) {
  const area = str(body?.area, 50);
  const address = str(body?.address, 250);
  if (!deliveryAreas.includes(area)) return { error: 'Choose a valid delivery area.' };
  if (!address) return { error: 'Street address is required.' };
  return { area, address };
}

export const authRouter = Router();
const strict = limiter(15);
const forgotLimit = limiter(5);

authRouter.post('/register', strict, async (req, res) => {
  const firstName = str(req.body?.firstName, 60);
  const lastName = str(req.body?.lastName, 60);
  const email = str(req.body?.email, 150).toLowerCase();
  const password = req.body?.password;

  if (!firstName) return res.status(400).json({ error: 'First name is required.' });
  if (!emailRe.test(email)) return res.status(400).json({ error: 'A valid email is required.' });
  if (!validPassword(password)) return res.status(400).json({ error: PASSWORD_ERROR });
  const addr = readAddress(req.body);
  if (addr.error) return res.status(400).json({ error: addr.error });
  if (findUserByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email already exists. Try logging in.' });
  }

  const id = createUser({
    email,
    firstName,
    lastName,
    area: addr.area,
    address: addr.address,
    passwordHash: await hashPassword(password),
  });
  res.status(201).json({ token: startSession(id), user: getUser(id) });
});

authRouter.post('/login', strict, async (req, res) => {
  const email = str(req.body?.email, 150).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';

  const row = findUserByEmail(email);
  const ok = await verifyPassword(password, row ? row.password_hash : dummyHash);
  if (!row || !ok) return res.status(401).json({ error: 'Incorrect email or password.' });

  res.json({ token: startSession(row.id), user: getUser(row.id) });
});

authRouter.get('/me', (req, res) => {
  const user = getSessionUser(sha(bearer(req)));
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  res.json({ user });
});

authRouter.put('/address', (req, res) => {
  const user = getSessionUser(sha(bearer(req)));
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  const addr = readAddress(req.body);
  if (addr.error) return res.status(400).json({ error: addr.error });
  updateAddress(user.id, addr.area, addr.address);
  res.json({ user: getUser(user.id) });
});

authRouter.post('/logout', (req, res) => {
  deleteSession(sha(bearer(req)));
  res.json({ ok: true });
});

// Always answers the same way, so it can't be used to discover which emails have accounts
authRouter.post('/forgot', forgotLimit, async (req, res) => {
  const email = str(req.body?.email, 150).toLowerCase();
  const row = emailRe.test(email) ? findUserByEmail(email) : null;

  if (row) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + RESET_MINUTES * 60 * 1000).toISOString();
    createPasswordReset(sha(token), row.id, expires);
    await sendPasswordResetEmail(
      { email: row.email, firstName: row.first_name },
      `${SITE_URL}/#/reset-password/${token}`,
      RESET_MINUTES
    );
  }
  res.json({ ok: true });
});

authRouter.post('/reset', strict, async (req, res) => {
  const token = str(req.body?.token, 200);
  const password = req.body?.password;
  if (!validPassword(password)) return res.status(400).json({ error: PASSWORD_ERROR });

  const userId = consumePasswordReset(sha(token));
  if (!userId) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });

  setPassword(userId, await hashPassword(password));
  deleteUserSessions(userId); // sign out everywhere after a password change
  res.json({ ok: true });
});
