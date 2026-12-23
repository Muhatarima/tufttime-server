import express from 'express';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';
import verifyRole from '../middleware/verifyRole.js';

const router = express.Router();

// Every route in this file is only for admin
router.use(verifyToken, verifyRole('admin'));

router.get('/', async (req, res) => {
  const result = await db.query(
    'SELECT id, name, email, role, is_blocked FROM users ORDER BY id'
  );
  res.json({ users: result.rows });
});

router.patch('/:id/role', async (req, res) => {
  const { role } = req.body;
  if (!['player', 'owner', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Wrong role' });
  }
  if (Number(req.params.id) === req.user.id) {
    return res.status(400).json({ message: 'You cannot change yourself' });
  }

  await db.query('UPDATE users SET role = $1 WHERE id = $2', [role, req.params.id]);
  res.json({ message: 'Role changed' });
});

router.patch('/:id/block', async (req, res) => {
  if (Number(req.params.id) === req.user.id) {
    return res.status(400).json({ message: 'You cannot change yourself' });
  }

  // NOT turns true into false and false into true
  await db.query('UPDATE users SET is_blocked = NOT is_blocked WHERE id = $1', [req.params.id]);
  res.json({ message: 'User updated' });
});

export default router;