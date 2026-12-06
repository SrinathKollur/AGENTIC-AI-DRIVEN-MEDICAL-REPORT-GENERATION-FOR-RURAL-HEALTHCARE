import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { env } from "../config/env.js";
import { SUPPORTED_LANG_CODES } from "../config/languages.js";
import { extractFromImageWithGemini, isGeminiConfigured } from "../services/geminiClient.js";

/**
 * Verifies actual file type using magic bytes rather than trusting client MIME headers.
 */
export function sniffFileType(buffer) {
  if (!buffer || buffer.length < 4) return "unknown";

  // PDF: %PDF
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return "application/pdf";
  }
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  return "unknown";
}

/**
 * Extracts text from a PDF buffer using pdfjs-dist legacy build (serverless safe).
 */
export async function extractPdfTextFromBuffer(buffer) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const pageTexts = [];

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    // Group items roughly by Y coordinate so table columns stay on one line
    const rows = new Map();
    for (const item of content.items) {
      if (!item.str || !item.str.trim()) continue;
      const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x: item.transform?.[4] ?? 0, str: item.str.trim() });
    }
    const sortedYs = [...rows.keys()].sort((a, b) => b - a);
    for (const y of sortedYs) {
      const line = rows
        .get(y)
        .sort((a, b) => a.x - b.x)
        .map((c) => c.str)
        .join(" | ");
      if (line.trim()) pageTexts.push(line.trim());
    }
  }

  return pageTexts.join("\n").trim();
}

function isReadableText(text) {
  if (!text || typeof text !== "string") return false;
  const cleaned = text.trim();
  if (cleaned.length < 15) return false;
  const alnumCount = (cleaned.match(/[a-zA-Z0-9\u0900-\u097F]/g) || []).length;
  return alnumCount >= 10 && alnumCount / cleaned.length > 0.25;
}

/**
 * Intake Agent: validates consent, language, file size/magic bytes, and extracts raw text.
 */
export async function runIntakeAgent({ file, rawText, clientExtractedText, language, consentAccepted, demoMode }) {
  const started = Date.now();

  if (!consentAccepted) {
    return {
      ok: false,
      haltedReason: "CONSENT_REQUIRED",
      message: "Consent is required before processing any report.",
      durationMs: Date.now() - started,
      fallbackUsed: false,
    };
  }

  if (!SUPPORTED_LANG_CODES.includes(language)) {
    return {
      ok: false,
      haltedReason: "INVALID_LANGUAGE",
      message: `Language must be one of: ${SUPPORTED_LANG_CODES.join(", ")}.`,
      durationMs: Date.now() - started,
      fallbackUsed: false,
    };
  }

  // Path A: Direct text / synthetic sample text submission
  if (!file && rawText) {
    if (!isReadableText(rawText)) {
      return {
        ok: false,
        haltedReason: "UNREADABLE_INPUT",
        message: "The submitted text is too short or unreadable. Please provide a valid lab report.",
        durationMs: Date.now() - started,
        fallbackUsed: false,
      };
    }
    return {
      ok: true,
      inputMode: demoMode ? "demo_synthetic" : "text",
      extractedText: rawText.trim(),
      visionTests: null,
      usedRealAi: false,
      fallbackUsed: false,
      durationMs: Date.now() - started,
      detail: `Accepted text input (${rawText.trim().length} chars).`,
    };
  }

  if (!file || !file.buffer) {
    return {
      ok: false,
      haltedReason: "NO_FILE",
      message: "Please upload a PDF, JPG, or PNG lab report.",
      durationMs: Date.now() - started,
      fallbackUsed: false,
    };
  }

  if (file.size > env.maxUploadBytes) {
    return {
      ok: false,
      haltedReason: "FILE_TOO_LARGE",
      message: "File exceeds the 4 MB upload limit (Vercel serverless constraint).",
      durationMs: Date.now() - started,
      fallbackUsed: false,
    };
  }

  const sniffedMime = sniffFileType(file.buffer);
  if (!["application/pdf", "image/png", "image/jpeg"].includes(sniffedMime)) {
    return {
      ok: false,
      haltedReason: "UNSUPPORTED_FILE_TYPE",
      message: "Unsupported or corrupted file. Only valid PDF, JPG, and PNG files are accepted.",
      durationMs: Date.now() - started,
      fallbackUsed: false,
    };
  }

  // Path B: PDF extraction
  if (sniffedMime === "application/pdf") {
    let text = "";
    try {
      text = await extractPdfTextFromBuffer(file.buffer);
    } catch {
      text = "";
    }

    if (!isReadableText(text) && isReadableText(clientExtractedText)) {
      text = clientExtractedText.trim();
    }

    if (!isReadableText(text)) {
      return {
        ok: false,
        haltedReason: "LOW_CONFIDENCE_PDF",
        message:
          "This PDF appears to be a scanned image with no selectable text or is unreadable. Please upload a JPG/PNG photo of the report or try a synthetic sample.",
        durationMs: Date.now() - started,
        fallbackUsed: false,
      };
    }

    return {
      ok: true,
      inputMode: "pdf",
      extractedText: text,
      visionTests: null,
      usedRealAi: false,
      fallbackUsed: false,
      durationMs: Date.now() - started,
      detail: `PDF parsed via pdfjs-dist (${text.length} chars).`,
    };
  }

  // Path C: Image (JPG/PNG) -> Gemini Vision
  if (!demoMode && isGeminiConfigured()) {
    try {
      const visionResult = await extractFromImageWithGemini(file.buffer, sniffedMime);
      const summaryText = visionResult?.rawReadableSummary || "";
      if ((!visionResult?.tests || visionResult.tests.length === 0) && !isReadableText(summaryText)) {
        return {
          ok: false,
          haltedReason: "UNREADABLE_IMAGE",
          message: "Could not read clear lab test rows from this image. Please upload a sharper photo.",
          durationMs: Date.now() - started,
          fallbackUsed: false,
        };
      }
      return {
        ok: true,
        inputMode: "image_vision",
        extractedText: summaryText || visionResult.tests.map((t) => t.sourceSnippet).join("\n"),
        visionTests: visionResult.tests || [],
        usedRealAi: true,
        fallbackUsed: false,
        durationMs: Date.now() - started,
        detail: `Image analyzed with Gemini Vision (${visionResult.tests?.length || 0} rows detected).`,
      };
    } catch (err) {
      return {
        ok: false,
        haltedReason: "VISION_API_UNAVAILABLE",
        message: `Image OCR via Gemini Vision failed (${err?.message || "API error"}). Upload a selectable PDF or enable Demo Mode.`,
        durationMs: Date.now() - started,
        fallbackUsed: true,
      };
    }
  }

  return {
    ok: false,
    haltedReason: "IMAGE_REQUIRES_GEMINI_OR_DEMO",
    message:
      "Uploaded JPG/PNG scan requires Gemini Vision API (not configured or offline). Please upload a selectable PDF, paste text, or use a bundled Demo Mode sample.",
    durationMs: Date.now() - started,
    fallbackUsed: true,
  };
}
