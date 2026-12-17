import './env.js';
import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { getSupabaseStatus } from './config/supabase.js';
import { ensureCatalogSeeded } from './services/wallet.service.js';
import { initChatSocket } from './sockets/chat.socket.js';
import { setIO } from './sockets/io.js';

async function main(): Promise<void> {
  const port = Number(process.env.PORT || 5000);
  const host = process.env.HOST || '0.0.0.0';

  await connectDatabase();
  await ensureCatalogSeeded();

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initChatSocket(httpServer);

  httpServer.listen(port, host, () => {
    const storage = getSupabaseStatus();
    console.log(`[API] Server listening on http://localhost:${port}`);
    console.log(`[API] Health check: http://localhost:${port}/api/health`);
    console.log(`[API] Realtime: Socket.IO (JWT authenticated)`);
    console.log(
      `[API] Storage: Supabase bucket "${storage.bucket || '(not configured)'}" (${storage.configured ? 'ready' : 'NOT configured'})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[API] ${signal} received, shutting down...`);
    io.close();
    setIO(null);
    httpServer.close(async () => {
      await disconnectDatabase().catch(() => {});
      process.exit(0);
    });
    // Force exit if connections keep the server open.
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[API] Fatal startup error:', err?.message || err);
  process.exit(1);
});
