import { jsPDF } from "jspdf";
import notoDevaUrl from "../assets/fonts/NotoSansDevanagari-Regular.ttf?url";

let cachedFontBase64 = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function ensureDevanagariFont(doc) {
  if (!cachedFontBase64) {
    const res = await fetch(notoDevaUrl);
    if (!res.ok) throw new Error("Failed to load Devanagari font asset.");
    const buf = await res.arrayBuffer();
    cachedFontBase64 = arrayBufferToBase64(buf);
  }
  doc.addFileToVFS("NotoSansDevanagari-Regular.ttf", cachedFontBase64);
  doc.addFont("NotoSansDevanagari-Regular.ttf", "NotoDeva", "normal");
}

function isDevanagariToken(str) {
  return /[\u0900-\u097F]/.test(str);
}

/**
 * Draws mixed English/ASCII + Hindi Devanagari text with word wrapping.
 * Switches between Helvetica (ASCII/numbers/citations) and NotoDeva (Devanagari)
 * so Latin tokens like [F-001] and g/dL are never dropped.
 */
function drawMixedText(doc, text, startX, startY, maxWidth, { fontSize = 10, lineHeight = 14, boldLatin = false } = {}) {
  const safeText = String(text || "").replace(/\s+/g, " ").trim();
  if (!safeText) return startY;

  doc.setFontSize(fontSize);
  // Tokenize preserving spaces
  const words = safeText.split(/(\s+)/);
  let cursorX = startX;
  let cursorY = startY;

  const pageHeight = doc.internal.pageSize.getHeight();
  const bottomMargin = 48;

  for (const token of words) {
    if (!token) continue;
    // Split a single token into Devanagari vs non-Devanagari runs if mixed
    const subRuns = token.match(/[\u0900-\u097F\u200C\u200D]+|[^\u0900-\u097F\u200C\u200D]+/g) || [token];

    // Measure full token width first for clean wrapping
    let tokenWidth = 0;
    for (const run of subRuns) {
      if (isDevanagariToken(run)) doc.setFont("NotoDeva", "normal");
      else doc.setFont("helvetica", boldLatin ? "bold" : "normal");
      tokenWidth += doc.getTextWidth(run);
    }

    if (token.trim() && cursorX + tokenWidth > startX + maxWidth && cursorX > startX) {
      cursorX = startX;
      cursorY += lineHeight;
      if (cursorY > pageHeight - bottomMargin) {
        doc.addPage();
        cursorY = 48;
      }
    }

    if (!token.trim() && cursorX === startX) continue;

    for (const run of subRuns) {
      if (isDevanagariToken(run)) doc.setFont("NotoDeva", "normal");
      else doc.setFont("helvetica", boldLatin ? "bold" : "normal");
      doc.text(run, cursorX, cursorY);
      cursorX += doc.getTextWidth(run);
    }
  }

  return cursorY + lineHeight;
}

/**
 * Generates and triggers download of an anonymized bilingual PDF summary.
 */
export async function exportReportToPdf(report) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  await ensureDevanagariFont(doc);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const maxWidth = pageWidth - marginX * 2;
  let y = 44;

  const ensureSpace = (needed = 80) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  // Header band
  doc.setFillColor(13, 115, 119);
  doc.rect(marginX, y - 18, maxWidth, 44, "F");
  doc.setTextColor(255, 255, 255);
  y = drawMixedText(
    doc,
    report.language === "hi"
      ? "केयरनोट ग्रामीण लैब रिपोर्ट सारांश (शैक्षिक)"
      : "CareNote Rural Lab Report Educational Summary",
    marginX + 12,
    y + 4,
    maxWidth - 24,
    { fontSize: 13, lineHeight: 16, boldLatin: true }
  );
  doc.setTextColor(225, 245, 244);
  y = drawMixedText(
    doc,
    `Report ID: ${report.reportId} | Language: ${report.language.toUpperCase()} | Generated: ${new Date(
      report.createdAt
    ).toLocaleString()}`,
    marginX + 12,
    y,
    maxWidth - 24,
    { fontSize: 8.5, lineHeight: 12 }
  );
  y += 14;

  // Mandatory Disclaimer Box
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.rect(marginX, y - 10, maxWidth, 38, "FD");
  doc.setTextColor(146, 64, 14);
  const afterDisclaimerY = drawMixedText(doc, report.disclaimer, marginX + 10, y + 6, maxWidth - 20, {
    fontSize: 9.5,
    lineHeight: 13,
    boldLatin: true,
  });
  y = Math.max(afterDisclaimerY + 12, y + 40);

  // Doctor Handoff Summary
  doc.setTextColor(15, 23, 42);
  y = drawMixedText(doc, report.doctorHandoffSummary?.heading || "Summary", marginX, y, maxWidth, {
    fontSize: 11.5,
    lineHeight: 15,
    boldLatin: true,
  });
  doc.setTextColor(51, 65, 85);
  y = drawMixedText(doc, report.doctorHandoffSummary?.note || "", marginX, y, maxWidth, {
    fontSize: 9.5,
    lineHeight: 13,
  });
  y = drawMixedText(doc, report.overallSummary || "", marginX, y + 2, maxWidth, {
    fontSize: 9.5,
    lineHeight: 13,
  });
  y += 8;

  // Per-Test Findings
  for (const test of report.tests || []) {
    const exp = (report.explanations || []).find((e) => e.factId === test.factId);
    ensureSpace(125);

    doc.setDrawColor(203, 213, 225);
    doc.line(marginX, y - 6, marginX + maxWidth, y - 6);
    y += 6;

    doc.setTextColor(15, 118, 110);
    const headerLine = `[${test.factId}] ${test.name}: ${test.value} ${test.unit || ""} — Status: ${test.analysisStatus}${
      test.isRedFlag ? " [RED FLAG]" : ""
    }`;
    y = drawMixedText(doc, headerLine, marginX, y, maxWidth, {
      fontSize: 10.5,
      lineHeight: 14,
      boldLatin: true,
    });

    doc.setTextColor(71, 85, 105);
    y = drawMixedText(
      doc,
      `Range: ${test.activeRange ? `${test.activeRange} (${test.rangeNote})` : "No range in report"} | Guideline: ${
        test.guidelineId || "No local reference found"
      }`,
      marginX,
      y,
      maxWidth,
      { fontSize: 8.5, lineHeight: 12 }
    );

    if (exp) {
      doc.setTextColor(30, 41, 59);
      y = drawMixedText(doc, exp.whatItMeasures, marginX, y + 2, maxWidth, { fontSize: 9.2, lineHeight: 13 });
      y = drawMixedText(doc, exp.whatResultMeans, marginX, y, maxWidth, { fontSize: 9.2, lineHeight: 13 });
      y = drawMixedText(doc, exp.precautions, marginX, y, maxWidth, { fontSize: 9.2, lineHeight: 13 });
      if (test.isRedFlag) doc.setTextColor(185, 28, 28);
      y = drawMixedText(doc, exp.whenToSeeDoctor, marginX, y, maxWidth, { fontSize: 9.2, lineHeight: 13 });
    }
    y += 8;
  }

  // Optional Reviewed-By block
  if (report.reviewedBy?.clinicianName || report.reviewedBy?.notes) {
    ensureSpace(60);
    doc.setTextColor(15, 23, 42);
    y = drawMixedText(
      doc,
      `Reviewed By: ${report.reviewedBy.clinicianName || "Not specified"} — ${report.reviewedBy.notes || ""}`,
      marginX,
      y + 4,
      maxWidth,
      { fontSize: 9.5, lineHeight: 13, boldLatin: true }
    );
  }

  doc.save(`${report.reportId}-${report.language}.pdf`);
  return doc;
}
