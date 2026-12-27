import mongoose from 'mongoose';

/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development. This prevents connections growing exponentially
 * during API Route usage.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cached = (global as any).mongoose;

if (!cached) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cached = (global as any).mongoose = {conn: null, promise: null};
}

async function dbConnect() {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    throw new Error('Please define the MONGODB_URI environment variable inside .env.local');
  }

  if (cached.conn && cached.conn.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      dbName: 'qt_portfolio',
      // FORCE parameters required for Oracle Cloud
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      authMechanism: 'PLAIN' as any,
      authSource: '$external',
      tls: true,
      tlsAllowInvalidCertificates: true,
      // A few connections so a request's parallel queries really run together, kept for a
      // minute so the next click doesn't log in to the database again. Still small enough
      // (with mongodb.ts: at most 5 per server instance) to stay well inside Oracle's limit.
      maxPoolSize: 3,
      maxIdleTimeMS: 60_000,
    };

    cached.promise = mongoose.connect(MONGODB_URI!, opts).then(mongoose => {
      return mongoose;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default dbConnect;
