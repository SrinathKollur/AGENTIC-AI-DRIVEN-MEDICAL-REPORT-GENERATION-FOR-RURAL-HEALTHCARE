import dotenv from "dotenv";

dotenv.config();

/**
 * Application configuration loaded strictly from environment variables.
 * Never hardcodes a Gemini model name or API secret.
 */
export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  clientOrigins: (process.env.CLIENT_ORIGINS || "http://localhost:5173,http://localhost:4173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  geminiModel: (process.env.GEMINI_MODEL || "").trim(),
  mongodbUri: (process.env.MONGODB_URI || "").trim(),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX) || 60,
  maxUploadBytes: 4 * 1024 * 1024, // 4 MB to stay safely under Vercel Hobby 4.5 MB limit
};
