import express from 'express';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';
import verifyRole from '../middleware/verifyRole.js';

const router = express.Router();

// A player has 15 minutes to pay. After that the hour is free again.
function cancelUnpaid() {
  return db.query(
    `UPDATE bookings SET status = 'cancelled'
     WHERE status = 'pending' AND created_at < NOW() - INTERVAL '15 minutes'`
  );
}

// TO_CHAR gives the date as simple text, like 2026-12-28.
// A booking can have many payment tries. A finished one comes before a pending one.
const bookingList = `
  SELECT bookings.id, bookings.hour, bookings.price, bookings.note, bookings.status,
         TO_CHAR(bookings.date, 'YYYY-MM-DD') AS date,
         turfs.name AS turf_name, users.name AS player_name,
         (SELECT status FROM payments WHERE booking_id = bookings.id
          ORDER BY status = 'pending', id DESC LIMIT 1) AS payment_status
  FROM bookings
  JOIN turfs ON turfs.id = bookings.turf_id
  JOIN users ON users.id = bookings.player_id`;

// Example: /api/bookings/hours?turf=1&date=2026-12-28
router.get('/hours', async (req, res) => {
  await cancelUnpaid();
  const result = await db.query(
    "SELECT hour FROM bookings WHERE turf_id = $1 AND date = $2 AND status <> 'cancelled'",
    [req.query.turf, req.query.date]
  );
  res.json({ bookedHours: result.rows.map((row) => row.hour) });
});

router.get('/mine', verifyToken, verifyRole('player'), async (req, res) => {
  await cancelUnpaid();
  const result = await db.query(
    `${bookingList} WHERE bookings.player_id = $1 ORDER BY bookings.id DESC`,
    [req.user.id]
  );
  res.json({ bookings: result.rows });
});

router.get('/owner', verifyToken, verifyRole('owner'), async (req, res) => {
  await cancelUnpaid();
  const result = await db.query(
    `${bookingList} WHERE turfs.owner_id = $1 ORDER BY bookings.id DESC`,
    [req.user.id]
  );
  res.json({ bookings: result.rows });
});

router.post('/', verifyToken, verifyRole('player'), async (req, res) => {
  const { turf_id, date, hour, note } = req.body;

  if (!turf_id || !date || !Number.isInteger(hour)) {
    return res.status(400).json({ message: 'Choose a date and an hour' });
  }

  const found = await db.query('SELECT * FROM turfs WHERE id = $1', [turf_id]);
  const turf = found.rows[0];
  if (!turf) {
    return res.status(404).json({ message: 'Turf not found' });
  }
  if (hour < turf.open_hour || hour >= turf.close_hour) {
    return res.status(400).json({ message: 'The turf is closed at this hour' });
  }

  // +06:00 is Bangladesh time. padStart turns 6 into 06.
  const startTime = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+06:00`);
  if (!(startTime > new Date())) {
    return res.status(400).json({ message: 'Choose a time in the future' });
  }

  await cancelUnpaid();
  try {
    await db.query(
      'INSERT INTO bookings (turf_id, player_id, date, hour, price, note) VALUES ($1, $2, $3, $4, $5, $6)',
      [turf_id, req.user.id, date, hour, turf.price, note]
    );
    res.status(201).json({ message: 'Booking saved' });
  } catch (err) {
    // 23505 is the PostgreSQL code for "this breaks a unique index"
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Someone else just booked this hour' });
    }
    throw err;
  }
});

router.patch('/:id/note', verifyToken, verifyRole('player'), async (req, res) => {
  const result = await db.query(
    "UPDATE bookings SET note = $1 WHERE id = $2 AND player_id = $3 AND status <> 'cancelled'",
    [req.body.note, req.params.id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(404).json({ message: 'You cannot change this booking' });
  }
  res.json({ message: 'Note changed' });
});

router.patch('/:id/cancel', verifyToken, verifyRole('player'), async (req, res) => {
  const result = await db.query(
    "UPDATE bookings SET status = 'cancelled' WHERE id = $1 AND player_id = $2 AND status = 'pending'",
    [req.params.id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(400).json({ message: 'You can only cancel your unpaid booking' });
  }
  res.json({ message: 'Booking cancelled' });
});

router.delete('/:id', verifyToken, verifyRole('player'), async (req, res) => {
  const result = await db.query(
    `DELETE FROM bookings WHERE id = $1 AND player_id = $2 AND status = 'cancelled'
     AND id NOT IN (SELECT booking_id FROM payments WHERE status <> 'pending')`,
    [req.params.id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(400).json({ message: 'You can only delete a cancelled booking without a payment' });
  }
  res.json({ message: 'Booking deleted' });
});

router.patch('/:id/status', verifyToken, verifyRole('owner'), async (req, res) => {
  const { status } = req.body;

  // paid -> approved or cancelled, approved -> completed
  let oldStatus;
  if (status === 'approved' || status === 'cancelled') oldStatus = 'paid';
  if (status === 'completed') oldStatus = 'approved';
  if (!oldStatus) {
    return res.status(400).json({ message: 'Wrong status' });
  }

  const result = await db.query(
    `UPDATE bookings SET status = $1
     WHERE id = $2 AND status = $3
     AND turf_id IN (SELECT id FROM turfs WHERE owner_id = $4)`,
    [status, req.params.id, oldStatus, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(400).json({ message: `Only a ${oldStatus} booking on your turf can be ${status}` });
  }
  // The owner declined a paid booking, so the player gets the money back
  if (status === 'cancelled') {
    await db.query(
      "UPDATE payments SET status = 'refund due' WHERE booking_id = $1 AND status = 'paid'",
      [req.params.id]
    );
  }
  res.json({ message: 'Booking updated' });
});

export default router;