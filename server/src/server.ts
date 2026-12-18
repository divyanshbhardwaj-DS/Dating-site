import './env.js';
import http from 'node:http';
import { assertRuntimeConfig } from './env.js';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { getSupabaseStatus } from './config/supabase.js';
import { cleanupStalePendingMedia } from './services/media.service.js';
import { ensureCatalogSeeded } from './services/wallet.service.js';
import { initChatSocket } from './sockets/chat.socket.js';
import { setIO } from './sockets/io.js';

async function main(): Promise<void> {
  assertRuntimeConfig();

  const port = Number.parseInt(process.env.PORT || '5000', 10) || 5000;
  const host = process.env.HOST?.trim() || '0.0.0.0';

  await connectDatabase();
  await ensureCatalogSeeded();

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initChatSocket(httpServer);

  // Remove abandoned pending uploads periodically so they stop counting
  // against both the MongoDB quota and the Supabase free-tier storage pool.
  const cleanupTimer = setInterval(() => {
    cleanupStalePendingMedia().catch((err) => {
      console.error('[STORAGE] Pending-upload cleanup failed:', err?.message || err);
    });
  }, 15 * 60 * 1000);
  cleanupTimer.unref();

  httpServer.listen(port, host, () => {
    const storage = getSupabaseStatus();
    console.log(`[API] Server listening on http://${host}:${port}`);
    console.log(`[API] Health check: /api/health`);
    console.log(`[API] Realtime: Socket.IO (JWT authenticated)`);
    console.log(
      `[API] Storage: Supabase bucket "${storage.bucket || '(not configured)'}" (${storage.configured ? 'ready' : 'NOT configured'})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[API] ${signal} received, shutting down...`);
    clearInterval(cleanupTimer);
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
