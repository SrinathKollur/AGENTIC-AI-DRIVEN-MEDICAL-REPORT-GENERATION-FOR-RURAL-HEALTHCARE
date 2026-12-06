import express from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env.js";
import { SUPPORTED_LANG_CODES } from "../config/languages.js";
import { connectDatabase, getDatabaseStatus } from "../config/db.js";
import { isGeminiConfigured } from "../services/geminiClient.js";
import { runMedicalReportPipeline } from "../orchestrator/pipeline.js";
import { ReportSummary } from "../models/ReportSummary.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxUploadBytes,
    files: 1,
  },
});

const AnalyzeBodySchema = z.object({
  language: z.enum(SUPPORTED_LANG_CODES).default("en"),
  consentAccepted: z.preprocess((v) => v === true || v === "true", z.boolean()),
  demoMode: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
  useDemoRanges: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
  forceAiFailure: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
  rawText: z.string().max(30000).optional().default(""),
  clientExtractedText: z.string().max(30000).optional().default(""),
});

const ReviewPatchSchema = z.object({
  clinicianName: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

router.get("/health", async (_req, res) => {
  await connectDatabase();
  const db = getDatabaseStatus();
  res.json({
    ok: true,
    service: "rural-med-agent-server",
    geminiConfigured: isGeminiConfigured(),
    geminiModelConfigured: Boolean(env.geminiModel),
    database: db,
    maxUploadMb: 4,
    timestamp: new Date().toISOString(),
  });
});

function handleUpload(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          ok: false,
          haltedReason: "FILE_TOO_LARGE",
          message: "File exceeds the 4 MB upload limit (Vercel Hobby request limit).",
        });
      }
      return res.status(400).json({
        ok: false,
        haltedReason: "UPLOAD_ERROR",
        message: "Could not process the uploaded file.",
      });
    }
    return next();
  });
}

router.post("/reports/analyze", handleUpload, async (req, res) => {
  const parsed = AnalyzeBodySchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      haltedReason: "VALIDATION_ERROR",
      message: "Invalid request parameters.",
      issues: parsed.error.issues.map((i) => i.message),
    });
  }

  await connectDatabase();

  const result = await runMedicalReportPipeline({
    file: req.file || null,
    rawText: parsed.data.rawText,
    clientExtractedText: parsed.data.clientExtractedText,
    language: parsed.data.language,
    consentAccepted: parsed.data.consentAccepted,
    demoMode: parsed.data.demoMode,
    useDemoRanges: parsed.data.useDemoRanges,
    forceAiFailure: parsed.data.forceAiFailure,
  });

  if (!result.ok) {
    const statusCode = result.haltedReason === "FILE_TOO_LARGE" ? 413 : 422;
    return res.status(statusCode).json(result);
  }

  return res.json(result);
});

router.get("/reports/:id", async (req, res) => {
  await connectDatabase();
  const db = getDatabaseStatus();
  if (!db.connected) {
    return res.status(503).json({
      ok: false,
      message: "Database is running in degraded stateless mode; report lookup is unavailable.",
    });
  }

  const doc = await ReportSummary.findOne({ reportId: req.params.id }).lean();
  if (!doc) {
    return res.status(404).json({ ok: false, message: "Report summary not found or TTL expired." });
  }
  return res.json({ ok: true, report: doc });
});

router.patch("/reports/:id/review", async (req, res) => {
  const parsed = ReviewPatchSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: "Invalid review fields." });
  }

  const reviewedBy = {
    clinicianName: parsed.data.clinicianName,
    notes: parsed.data.notes,
    reviewedAt: new Date().toISOString(),
  };

  await connectDatabase();
  const db = getDatabaseStatus();

  if (db.connected) {
    await ReportSummary.findOneAndUpdate(
      { reportId: req.params.id },
      { $set: { reviewedBy } },
      { new: true }
    );
  }

  return res.json({
    ok: true,
    persisted: db.connected,
    reviewedBy,
  });
});

export default router;
