import jwt from 'jsonwebtoken';
import db from '../db.js';

async function verifyToken(req, res, next) {
  const token = req.cookies.token;
  if (!token) {
    return res.status(401).json({ message: 'Please login first' });
  }

  let data;
  try {
    data = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Please login again' });
  }

  const result = await db.query(
    'SELECT id, name, email, role, is_blocked FROM users WHERE id = $1',
    [data.id]
  );
  const user = result.rows[0];
  if (!user || user.is_blocked) {
    return res.status(401).json({ message: 'You cannot use this account' });
  }

  req.user = user;
  next();
}

export default verifyToken;