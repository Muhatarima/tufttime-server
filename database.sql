-- UNIQUE stops duplicate emails. It also creates an index,
-- so finding a user by email stays fast.
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT, -- empty for people who use Google login
  role TEXT NOT NULL DEFAULT 'player', -- player, owner or admin
  is_blocked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE turfs (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  price INTEGER NOT NULL, -- taka for one hour
  open_hour INTEGER NOT NULL, -- 6 means 6 AM
  close_hour INTEGER NOT NULL -- 22 means 10 PM
);

-- These make "my turfs" and the city filter fast
CREATE INDEX turfs_owner ON turfs (owner_id);
CREATE INDEX turfs_city ON turfs (city);

CREATE TABLE bookings (
  id SERIAL PRIMARY KEY,
  turf_id INTEGER NOT NULL REFERENCES turfs(id),
  player_id INTEGER NOT NULL REFERENCES users(id),
  date DATE NOT NULL,
  hour INTEGER NOT NULL, -- 18 means 6 PM to 7 PM
  price INTEGER NOT NULL, -- the turf price on the day of booking
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, paid, approved, completed or cancelled
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- One turf, one date, one hour: only one booking.
-- Cancelled bookings don't count, so the hour can be booked again.
CREATE UNIQUE INDEX one_booking_per_hour ON bookings (turf_id, date, hour)
WHERE status <> 'cancelled';

CREATE INDEX bookings_player ON bookings (player_id);

CREATE TABLE payments (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  tran_id TEXT NOT NULL UNIQUE, -- our own id for this payment
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, paid or refund due
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX payments_booking ON payments (booking_id);