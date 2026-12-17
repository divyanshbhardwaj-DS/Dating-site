import { Router } from 'express';
import { getDatabaseStatus } from '../config/database.js';
import { getSupabaseStatus } from '../config/supabase.js';
import { getIO } from '../sockets/io.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'aura-chat-api',
    time: new Date().toISOString(),
    database: getDatabaseStatus(),
    storage: getSupabaseStatus(),
    realtime: {
      provider: 'socket.io',
      connected: Boolean(getIO()),
    },
  });
});

export default router;
