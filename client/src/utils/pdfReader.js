import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Extracts readable text from a PDF File object in the browser via pdfjs-dist.
 * Used as an optional preview/companion text payload for the server Intake Agent.
 */
export async function extractPdfTextInBrowser(file) {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdfDoc = await loadingTask.promise;
    const lines = [];

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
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
        if (line.trim()) lines.push(line.trim());
      }
    }

    return lines.join("\n").trim();
  } catch {
    return "";
  }
}
