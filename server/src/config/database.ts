import '../env.js';
import mongoose from 'mongoose';

let connectingPromise: Promise<typeof mongoose> | null = null;

const READY_STATE_LABELS: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Connect to MongoDB Atlas (or any MongoDB deployment) through Mongoose.
 * Uses the MONGODB_URI environment variable; throws a clear error if missing
 * so the server fails fast instead of accepting requests without a database.
 */
export async function connectDatabase(uriOverride?: string): Promise<typeof mongoose> {
  const uri = (uriOverride ?? process.env.MONGODB_URI ?? '').trim();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is required. Add your MongoDB Atlas connection string to the server environment.'
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  if (connectingPromise) {
    return connectingPromise;
  }

  connectingPromise = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
    })
    .then((instance) => {
      console.log(`[DB] Connected to MongoDB (${mongoose.connection.name})`);
      return instance;
    })
    .catch((error) => {
      console.error('[DB] MongoDB connection failed:', error?.message || error);
      throw error;
    })
    .finally(() => {
      connectingPromise = null;
    });

  return connectingPromise;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseStatus(): {
  connected: boolean;
  state: string;
} {
  const readyState = mongoose.connection.readyState;
  return {
    connected: readyState === 1,
    state: READY_STATE_LABELS[readyState] || 'unknown',
  };
}
