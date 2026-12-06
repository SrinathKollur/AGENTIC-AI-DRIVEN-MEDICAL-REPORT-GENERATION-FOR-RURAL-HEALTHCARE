import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./config/env.js";
import reportRoutes from "./routes/reportRoutes.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

function isOriginAllowed(origin, allowList) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return allowList.some((allowed) => {
    if (allowed === "*") return true;
    if (allowed === cleanOrigin) return true;
    if (allowed.includes("*")) {
      const escaped = allowed.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      return new RegExp(`^${escaped}$`).test(cleanOrigin);
    }
    return false;
  });
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (isOriginAllowed(origin, env.clientOrigins)) {
        return callback(null, true);
      }
      return callback(new Error("Origin not allowed by CORS policy."));
    },
    methods: ["GET", "POST", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "4mb" }));

const apiLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    haltedReason: "RATE_LIMITED",
    message: "Too many requests. Please wait a moment and try again.",
  },
});

app.use("/api", apiLimiter, reportRoutes);

app.get("/", (_req, res) => {
  res.json({
    ok: true,
    name: "Rural Healthcare Agentic Lab Report Explainer API",
    endpoints: ["/api/health", "/api/reports/analyze"],
  });
});

// Safe error handler: never expose stack traces or uploaded payload data
app.use((err, _req, res, _next) => {
  const status = err?.message?.includes("CORS") ? 403 : 500;
  res.status(status).json({
    ok: false,
    message: status === 403 ? "CORS origin denied." : "Internal server error.",
  });
});

export default app;
