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

function drawMixedText(doc, text, startX, startY, maxWidth, { fontSize = 10, lineHeight = 14, boldLatin = false } = {}) {
  const safeText = String(text || "").replace(/\s+/g, " ").trim();
  if (!safeText) return startY;

  doc.setFontSize(fontSize);
  const words = safeText.split(/(\s+)/);
  let cursorX = startX;
  let cursorY = startY;
  const pageHeight = doc.internal.pageSize.getHeight();
  const bottomMargin = 48;

  for (const token of words) {
    if (!token) continue;
    const subRuns = token.match(/[\u0900-\u097F\u200C\u200D]+|[^\u0900-\u097F\u200C\u200D]+/g) || [token];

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
 * Renders regional Indian scripts (Telugu, Kannada, Tulu, Tamil, Malayalam, Bengali, Odia, Gujarati, Punjabi)
 * via browser Canvas font shaping and embeds pages cleanly into jsPDF.
 */
function exportViaShapedCanvasPdf(report) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = 595;
  const pageH = 842;
  const scale = 2;

  const lines = [
    { text: `CareNote Medical Report Summary (${report.language.toUpperCase()})`, size: 17, bold: true, color: "#0f766e" },
    { text: `Report ID: ${report.reportId} | ${new Date(report.createdAt).toLocaleString()}`, size: 10, color: "#475569" },
    { text: report.disclaimer, size: 11, bold: true, color: "#92400e" },
    { text: report.doctorHandoffSummary?.heading || "", size: 13, bold: true, color: "#0f172a" },
    { text: report.doctorHandoffSummary?.note || "", size: 11, color: "#1e293b" },
    { text: report.overallSummary || "", size: 11, color: "#334155" },
  ];

  for (const test of report.tests || []) {
    const exp = (report.explanations || []).find((e) => e.factId === test.factId);
    lines.push({ text: " ", size: 6 });
    lines.push({
      text: `[${test.factId}] ${test.name}: ${test.value} ${test.unit || ""} — ${test.analysisStatus}${test.isRedFlag ? " [RED FLAG]" : ""}`,
      size: 12,
      bold: true,
      color: test.isRedFlag ? "#b91c1c" : "#0f766e",
    });
    lines.push({
      text: `Range: ${test.activeRange ? test.activeRange : "No range in report"} | Guideline: ${test.guidelineId || "No local reference found"}`,
      size: 10,
      color: "#475569",
    });
    if (exp) {
      lines.push({ text: exp.whatItMeasures, size: 10.5, color: "#1e293b" });
      lines.push({ text: exp.whatResultMeans, size: 10.5, color: "#0f172a" });
      lines.push({ text: exp.precautions, size: 10.5, color: "#1e293b" });
      lines.push({ text: exp.whenToSeeDoctor, size: 10.5, color: test.isRedFlag ? "#b91c1c" : "#1e293b" });
    }
  }

  let canvas = document.createElement("canvas");
  canvas.width = pageW * scale;
  canvas.height = pageH * scale;
  let ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, pageW, pageH);

  let y = 44;
  const marginX = 40;
  const maxWidth = pageW - marginX * 2;
  let pageIndex = 0;

  const flushPage = () => {
    if (pageIndex > 0) doc.addPage();
    doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, pageW, pageH);
    pageIndex += 1;
    canvas = document.createElement("canvas");
    canvas.width = pageW * scale;
    canvas.height = pageH * scale;
    ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageW, pageH);
    y = 44;
  };

  for (const item of lines) {
    ctx.font = `${item.bold ? "bold " : ""}${item.size}px system-ui, sans-serif`;
    ctx.fillStyle = item.color || "#0f172a";
    const words = String(item.text || "").split(/\s+/);
    let currentLine = "";

    for (const w of words) {
      const testLine = currentLine ? `${currentLine} ${w}` : w;
      if (ctx.measureText(testLine).width > maxWidth && currentLine) {
        if (y > pageH - 44) flushPage();
        ctx.fillText(currentLine, marginX, y);
        y += item.size + 5;
        currentLine = w;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) {
      if (y > pageH - 44) flushPage();
      ctx.fillText(currentLine, marginX, y);
      y += item.size + 7;
    }
  }

  if (pageIndex > 0) doc.addPage();
  doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, pageW, pageH);
  doc.save(`${report.reportId}-${report.language}.pdf`);
  return doc;
}

/**
 * Generates and triggers download of an anonymized multilingual PDF summary.
 */
export async function exportReportToPdf(report) {
  if (!["en", "hi", "mr"].includes(report.language)) {
    return exportViaShapedCanvasPdf(report);
  }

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

  doc.setFillColor(13, 115, 119);
  doc.rect(marginX, y - 18, maxWidth, 44, "F");
  doc.setTextColor(255, 255, 255);
  y = drawMixedText(
    doc,
    report.language === "hi"
      ? "केयरनोट ग्रामीण लैब रिपोर्ट सारांश (शैक्षिक)"
      : report.language === "mr"
        ? "केअरनोट ग्रामीण लॅब अहवाल सारांश (शैक्षणिक)"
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
