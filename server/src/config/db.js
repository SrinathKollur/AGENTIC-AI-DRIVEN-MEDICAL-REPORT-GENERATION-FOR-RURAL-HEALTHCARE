import mongoose from "mongoose";
import { env } from "./env.js";

let connectionPromise = null;
let dbStatus = {
  connected: false,
  mode: env.mongodbUri ? "connecting" : "degraded_no_uri",
  lastError: null,
};

/**
 * Connects to MongoDB Atlas lazily and caches the promise for serverless reuse.
 * Never throws or crashes the server if MongoDB is unavailable (degraded mode).
 */
export async function connectDatabase() {
  if (!env.mongodbUri) {
    dbStatus = {
      connected: false,
      mode: "degraded_no_uri",
      lastError: "MONGODB_URI not configured; running in stateless degraded mode.",
    };
    return dbStatus;
  }

  if (mongoose.connection.readyState === 1) {
    dbStatus = { connected: true, mode: "connected", lastError: null };
    return dbStatus;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 4000,
        bufferCommands: false,
      })
      .then(() => {
        dbStatus = { connected: true, mode: "connected", lastError: null };
        return dbStatus;
      })
      .catch((err) => {
        connectionPromise = null;
        dbStatus = {
          connected: false,
          mode: "degraded_connection_failed",
          lastError: err?.message || "MongoDB connection failed",
        };
        return dbStatus;
      });
  }

  return connectionPromise;
}

export function getDatabaseStatus() {
  if (mongoose.connection.readyState === 1) {
    return { connected: true, mode: "connected", lastError: null };
  }
  return dbStatus;
}
