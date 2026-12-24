import express from 'express';
import { randomUUID } from 'crypto';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';
import verifyRole from '../middleware/verifyRole.js';

const router = express.Router();

const sslUrl = 'https://sandbox.sslcommerz.com';
const bookingsPage = `${process.env.CLIENT_URL}/dashboard/player/bookings`;

// Step 1: the player presses Pay, we ask SSLCommerz for a payment page
router.post('/start/:bookingId', verifyToken, verifyRole('player'), async (req, res) => {
  const found = await db.query(
    "SELECT * FROM bookings WHERE id = $1 AND player_id = $2 AND status = 'pending'",
    [req.params.bookingId, req.user.id]
  );
  const booking = found.rows[0];
  if (!booking) {
    return res.status(400).json({ message: 'This booking cannot be paid' });
  }

  const tranId = randomUUID();
  await db.query(
    'INSERT INTO payments (booking_id, tran_id, amount) VALUES ($1, $2, $3)',
    [booking.id, tranId, booking.price]
  );

  const form = new URLSearchParams({
    store_id: process.env.SSL_STORE_ID,
    store_passwd: process.env.SSL_STORE_PASSWORD,
    total_amount: booking.price,
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${process.env.SERVER_URL}/api/payments/success`,
    fail_url: `${process.env.SERVER_URL}/api/payments/fail`,
    cancel_url: `${process.env.SERVER_URL}/api/payments/fail`,
    product_name: 'Turf booking',
    product_category: 'Sports',
    product_profile: 'non-physical-goods',
    shipping_method: 'NO',
    cus_name: req.user.name,
    cus_email: req.user.email,
    // SSLCommerz needs these, but we don't ask players for them
    cus_add1: 'Dhaka',
    cus_city: 'Dhaka',
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: '01700000000',
  });

  const response = await fetch(`${sslUrl}/gwprocess/v4/api.php`, { method: 'POST', body: form });
  const data = await response.json();
  if (data.status !== 'SUCCESS') {
    console.log(data.failedreason);
    return res.status(502).json({ message: 'Payment page did not open. Try again' });
  }
  res.json({ url: data.GatewayPageURL });
});

// Step 2: SSLCommerz sends the player here after paying
router.post('/success', async (req, res) => {
  // Anyone can call this route, so we ask SSLCommerz if the payment is real
  const query = new URLSearchParams({
    val_id: req.body.val_id,
    store_id: process.env.SSL_STORE_ID,
    store_passwd: process.env.SSL_STORE_PASSWORD,
    format: 'json',
  });
  const response = await fetch(`${sslUrl}/validator/api/validationserverAPI.php?${query}`);
  const data = await response.json();

  if (data.status !== 'VALID' && data.status !== 'VALIDATED') {
    return res.redirect(bookingsPage);
  }

  // Only a pending payment with the right amount can become paid
  const result = await db.query(
    `UPDATE payments SET status = 'paid'
     WHERE tran_id = $1 AND amount = $2 AND status = 'pending' RETURNING *`,
    [data.tran_id, Number(data.amount)]
  );
  const payment = result.rows[0];

  if (payment) {
    const booking = await db.query(
      "UPDATE bookings SET status = 'paid' WHERE id = $1 AND status = 'pending'",
      [payment.booking_id]
    );
    // The booking was cancelled before the money came
    if (booking.rowCount === 0) {
      await db.query("UPDATE payments SET status = 'refund due' WHERE id = $1", [payment.id]);
    }
  }
  res.redirect(bookingsPage);
});

router.post('/fail', (req, res) => {
  res.redirect(bookingsPage);
});

// The admin sees all payments
router.get('/', verifyToken, verifyRole('admin'), async (req, res) => {
  const result = await db.query(
    `SELECT payments.*, users.name AS player_name, turfs.name AS turf_name
     FROM payments
     JOIN bookings ON bookings.id = payments.booking_id
     JOIN users ON users.id = bookings.player_id
     JOIN turfs ON turfs.id = bookings.turf_id
     ORDER BY payments.id DESC`
  );
  res.json({ payments: result.rows });
});

export default router;