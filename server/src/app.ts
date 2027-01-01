import './env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { getAllowedOrigins } from './config/cors.js';
import { apiLimiter, paymentLimiter } from './middleware/rateLimit.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import mediaRoutes from './routes/media.routes.js';
import chatRoutes from './routes/chat.routes.js';
import profileRoutes from './routes/profile.routes.js';
import usersRoutes from './routes/users.routes.js';
import postsRoutes from './routes/posts.routes.js';
import walletRoutes from './routes/wallet.routes.js';
import giftRoutes from './routes/gift.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import adminRoutes from './routes/admin.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import billingRoutes from './routes/billing.routes.js';

export function createApp() {
  const app = express();

  // Render (and most managed hosts) terminate TLS at a single reverse proxy.
  // Trusting exactly one hop makes rate limiting use the real client IP and
  // keeps req.secure / protocol handling correct without trusting spoofable
  // multi-hop X-Forwarded-For chains.
  const trustProxy = process.env.TRUST_PROXY;
  app.set('trust proxy', trustProxy === 'false' ? false : Number(trustProxy || 1));

  app.disable('x-powered-by');
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = getAllowedOrigins();
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        callback(null, allowedOrigins.includes(normalized));
      },
      credentials: true,
    })
  );

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // Raised from 1 MB so admins can upload a bank-statement CSV for
  // reconciliation; the schema still caps the payload itself.
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', apiLimiter);
  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/upload', uploadRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/chats', chatRoutes);
  app.use('/api/profiles', profileRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/posts', postsRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/gifts', giftRoutes);
  app.use('/api/payments', paymentLimiter, paymentRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/admin', paymentLimiter, adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
