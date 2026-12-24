import express from 'express';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import turfRoutes from './routes/turfs.js';
import bookingRoutes from './routes/bookings.js';
import paymentRoutes from './routes/payments.js';
import statsRoutes from './routes/stats.js';

const app = express();
const port = 5000;

app.use(express.json());
app.use(express.urlencoded()); // SSLCommerz sends form data
app.use(cookieParser());

app.get('/', (req, res) => {
  res.json({ message: 'TurfTime server is running' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/stats', statsRoutes);

// If any route crashes, the error comes here
app.use((err, req, res, next) => {
  console.log(err);
  res.status(500).json({ message: 'Something went wrong' });
});

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});