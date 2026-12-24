# TurfTime server

The Express API for TurfTime, a website to book a turf by the hour. The [client README](https://github.com/Muhatarima/turftime-client) has the problem, roles, features and test logins.

- Live server: https://turftime-muhatarima-api.vercel.app
- Live site: https://turftime-muhatarima.vercel.app

## Built with

Node.js, Express, PostgreSQL, JWT, bcrypt, Google login, SSLCommerz sandbox

## Folders

- `index.js` starts the server and connects the routes
- `db.js` connects to PostgreSQL
- `database.sql` has all the tables
- `middleware` checks the login and the role
- `routes` has one file for each part: auth, users, turfs, bookings, payments, stats

## Booking status

pending, then paid (after payment), approved (by the owner) and completed. An unpaid booking is cancelled after 15 minutes. If the owner declines a paid booking, the payment becomes "refund due".

## A design decision: no double booking

`database.sql` has a unique index on turf, date and hour for all bookings that are not cancelled. PostgreSQL checks it while saving, so it works even when two players book at the same second.

## Run it on your computer

1. Run `database.sql` in a PostgreSQL database
2. Copy `.env.example`, name the copy `.env` and fill it in
3. `npm install`
4. `npm run dev`
