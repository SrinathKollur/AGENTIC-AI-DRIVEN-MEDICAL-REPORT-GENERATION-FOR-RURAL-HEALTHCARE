import mongoose from "mongoose";
import { SUPPORTED_LANG_CODES } from "../config/languages.js";

const testFindingSchema = new mongoose.Schema(
  {
    factId: { type: String, required: true },
    name: { type: String, required: true },
    value: { type: String, required: true },
    numericValue: { type: Number, default: null },
    unit: { type: String, default: "" },
    referenceRange: { type: String, default: null },
    status: {
      type: String,
      enum: ["confirmed", "uncertain", "not_mentioned"],
      required: true,
    },
    analysisStatus: {
      type: String,
      enum: ["Low", "Normal", "High", "Unable to judge"],
      required: true,
    },
    rangeSource: {
      type: String,
      enum: ["printed_in_report", "demo_range_not_clinical", "none"],
      default: "none",
    },
    isRedFlag: { type: Boolean, default: false },
    redFlagReason: { type: String, default: null },
    guidelineId: { type: String, default: null },
  },
  { _id: false }
);

const traceEntrySchema = new mongoose.Schema(
  {
    agent: { type: String, required: true },
    status: { type: String, required: true },
    durationMs: { type: Number, required: true },
    fallbackUsed: { type: Boolean, default: false },
    attempt: { type: Number, default: 1 },
    detail: { type: String, default: "" },
  },
  { _id: false }
);

/**
 * Stores strictly anonymized structured summary records (no raw files,
 * no patient names, phone numbers, or identifiers) with a 7-day TTL index.
 */
const reportSummarySchema = new mongoose.Schema({
  reportId: { type: String, required: true, unique: true, index: true },
  language: { type: String, enum: SUPPORTED_LANG_CODES, required: true },
  inputMode: { type: String, required: true },
  consentAccepted: { type: Boolean, required: true },
  disclaimer: { type: String, required: true },
  tests: { type: [testFindingSchema], default: [] },
  explanations: { type: [mongoose.Schema.Types.Mixed], default: [] },
  safetyReport: { type: mongoose.Schema.Types.Mixed, required: true },
  trace: { type: [traceEntrySchema], default: [] },
  capabilitiesUsed: { type: [String], default: [] },
  reviewedBy: {
    clinicianName: { type: String, default: "" },
    notes: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 60 * 60 * 24 * 7, // 7-day TTL index (604800 seconds)
  },
});

export const ReportSummary =
  mongoose.models.ReportSummary ||
  mongoose.model("ReportSummary", reportSummarySchema);
