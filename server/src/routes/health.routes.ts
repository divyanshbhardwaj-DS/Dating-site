import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { getSupabaseStatus } from '../config/supabase.js';
import { getIO } from '../sockets/io.js';

const router = Router();

router.get('/health', (_req, res) => {
  const database = getDatabaseStatus();
  res.json({
    status: database.connected ? 'ok' : 'degraded',
    service: 'aura-chat-api',
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
    database,
    storage: getSupabaseStatus(),
    realtime: {
      provider: 'socket.io',
      connected: Boolean(getIO()),
    },
  });
});

export default router;
