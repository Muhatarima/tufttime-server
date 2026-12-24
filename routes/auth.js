import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';

const router = express.Router();

const googleClient = new OAuth2Client();

function sendToken(res, user) {
  if (user.is_blocked) {
    return res.status(403).json({ message: 'Your account is blocked' });
  }

  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });

  // httpOnly means JavaScript in the browser can't read the token
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production', // only https on the live site
    sameSite: 'lax', // other websites can't send POST requests with our cookie
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ user: { id: user.id, name: user.name, email: user.email } });
}

router.post('/register', async (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Name, email and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters' });
  }
  if (role !== 'player' && role !== 'owner') {
    return res.status(400).json({ message: 'Choose player or owner' });
  }

  const oldUser = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (oldUser.rows.length > 0) {
    return res.status(409).json({ message: 'This email is already registered' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await db.query(
    'INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role',
    [name, email, hashedPassword, role]
  );

  res.status(201).json({ user: result.rows[0] });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  const user = result.rows[0];
  // Users who joined with Google have no password
  if (!user || !user.password) {
    return res.status(401).json({ message: 'Wrong email or password' });
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    return res.status(401).json({ message: 'Wrong email or password' });
  }

  sendToken(res, user);
});

router.post('/google', async (req, res) => {
  let googleUser;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: req.body.credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    googleUser = ticket.getPayload();
  } catch {
    return res.status(401).json({ message: 'Google login failed' });
  }

  const oldUser = await db.query('SELECT * FROM users WHERE email = $1', [googleUser.email]);
  if (oldUser.rows.length > 0) {
    return sendToken(res, oldUser.rows[0]);
  }

  const newUser = await db.query(
    'INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *',
    [googleUser.name, googleUser.email]
  );
  sendToken(res, newUser.rows[0]);
});

router.get('/me', verifyToken, (req, res) => {
  res.json({ user: req.user });
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out' });
});

export default router;