import express from 'express';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';

const router = express.Router();

// One query for each role. Every query gives one row of numbers.
const queries = {
  player: `
    SELECT COUNT(*) AS "All bookings",
           COUNT(*) FILTER (WHERE status = 'approved') AS "Approved",
           COUNT(*) FILTER (WHERE status = 'completed') AS "Completed"
    FROM bookings WHERE player_id = $1`,
  owner: `
    SELECT (SELECT COUNT(*) FROM turfs WHERE owner_id = $1) AS "My turfs",
           COUNT(*) FILTER (WHERE status = 'paid') AS "Waiting for approval",
           COALESCE(SUM(bookings.price) FILTER (WHERE status IN ('approved', 'completed')), 0) AS "Earned (taka)"
    FROM bookings JOIN turfs ON turfs.id = bookings.turf_id
    WHERE turfs.owner_id = $1`,
  admin: `
    SELECT (SELECT COUNT(*) FROM users) AS "Users",
           (SELECT COUNT(*) FROM turfs) AS "Turfs",
           (SELECT COUNT(*) FROM bookings) AS "Bookings",
           (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid') AS "Payments (taka)"`,
};

router.get('/', verifyToken, async (req, res) => {
  const { role, id } = req.user;
  const values = role === 'admin' ? [] : [id];
  const result = await db.query(queries[role], values);
  res.json({ stats: result.rows[0] });
});

export default router;
