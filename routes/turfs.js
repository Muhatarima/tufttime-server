import express from 'express';
import db from '../db.js';
import verifyToken from '../middleware/verifyToken.js';
import verifyRole from '../middleware/verifyRole.js';

const router = express.Router();

// Returns an error message, or nothing if the turf is fine
function checkTurf(turf) {
  if (!turf.name || !turf.city || !turf.address) {
    return 'Name, city and address are required';
  }
  if (!Number.isInteger(turf.price) || turf.price < 100 || turf.price > 50000) {
    return 'Price must be between 100 and 50000 taka';
  }
  if (!Number.isInteger(turf.open_hour) || !Number.isInteger(turf.close_hour)) {
    return 'Opening and closing hours are required';
  }
  if (turf.open_hour < 0 || turf.close_hour > 24 || turf.open_hour >= turf.close_hour) {
    return 'Closing hour must be after opening hour';
  }
}

// Example: /api/turfs?search=green&city=Dhaka&sort=low&page=2
router.get('/', async (req, res) => {
  const { search = '', city = '', sort } = req.query;
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = 6;

  let order = 'id DESC'; // newest first
  if (sort === 'low') order = 'price ASC, id';
  if (sort === 'high') order = 'price DESC, id';

  // $2 = '' means no city was chosen, so every city is fine
  const where = "WHERE name ILIKE $1 AND ($2 = '' OR city = $2)";
  const values = [`%${search}%`, city];

  const count = await db.query(`SELECT COUNT(*) FROM turfs ${where}`, values);
  const totalPages = Math.ceil(count.rows[0].count / limit);

  const result = await db.query(
    `SELECT * FROM turfs ${where} ORDER BY ${order} LIMIT $3 OFFSET $4`,
    [...values, limit, (page - 1) * limit]
  );
  res.json({ turfs: result.rows, page, totalPages });
});

// This must stay above /:id, or Express thinks "mine" is an id
router.get('/mine', verifyToken, verifyRole('owner'), async (req, res) => {
  const result = await db.query('SELECT * FROM turfs WHERE owner_id = $1 ORDER BY id DESC', [req.user.id]);
  res.json({ turfs: result.rows });
});

router.get('/:id', async (req, res) => {
  const result = await db.query('SELECT * FROM turfs WHERE id = $1', [req.params.id]);
  if (result.rows.length === 0) {
    return res.status(404).json({ message: 'Turf not found' });
  }
  res.json({ turf: result.rows[0] });
});

router.post('/', verifyToken, verifyRole('owner'), async (req, res) => {
  const error = checkTurf(req.body);
  if (error) {
    return res.status(400).json({ message: error });
  }

  const { name, city, address, price, open_hour, close_hour } = req.body;
  await db.query(
    `INSERT INTO turfs (owner_id, name, city, address, price, open_hour, close_hour)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [req.user.id, name, city, address, price, open_hour, close_hour]
  );
  res.status(201).json({ message: 'Turf added' });
});

router.put('/:id', verifyToken, verifyRole('owner'), async (req, res) => {
  const error = checkTurf(req.body);
  if (error) {
    return res.status(400).json({ message: error });
  }

  // owner_id in WHERE means an owner can only change their own turf
  const { name, city, address, price, open_hour, close_hour } = req.body;
  const result = await db.query(
    `UPDATE turfs SET name = $1, city = $2, address = $3, price = $4, open_hour = $5, close_hour = $6
     WHERE id = $7 AND owner_id = $8`,
    [name, city, address, price, open_hour, close_hour, req.params.id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(404).json({ message: 'This is not your turf' });
  }
  res.json({ message: 'Turf updated' });
});

router.delete('/:id', verifyToken, verifyRole('owner'), async (req, res) => {
  const bookings = await db.query('SELECT id FROM bookings WHERE turf_id = $1 LIMIT 1', [req.params.id]);
  if (bookings.rows.length > 0) {
    return res.status(400).json({ message: 'This turf has bookings, so it cannot be deleted' });
  }

  const result = await db.query(
    'DELETE FROM turfs WHERE id = $1 AND owner_id = $2',
    [req.params.id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(404).json({ message: 'This is not your turf' });
  }
  res.json({ message: 'Turf deleted' });
});

export default router;