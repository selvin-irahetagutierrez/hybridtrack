import { MAX_PDF_BYTES } from "../env";
import { itemsToLines, plainTextToLines, type TextLine } from "./lines";

/* Browser-only PDF reading. Text PDFs are read with pdf.js (via unpdf); scanned
   PDFs can be OCR'd with tesseract.js. Both run on the device: the PDF is not
   sent to any third-party service. */

export class PdfError extends Error {}

export async function validatePdfFile(file: File): Promise<void> {
  if (file.size === 0) throw new PdfError("This file is empty.");
  if (file.size > MAX_PDF_BYTES) throw new PdfError("PDF is larger than 20 MB.");
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const magic = String.fromCharCode(...head);
  if (magic !== "%PDF-") throw new PdfError("This doesn't look like a PDF file.");
}

export interface TextExtraction {
  lines: TextLine[];
  pageCount: number;
  /** True when the PDF has little or no selectable text (likely scanned). */
  likelyScanned: boolean;
}

async function loadPdf(file: File) {
  const { getDocumentProxy } = await import("unpdf");
  const data = new Uint8Array(await file.arrayBuffer());
  try {
    return await getDocumentProxy(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/password/i.test(msg)) throw new PdfError("This PDF is password-protected. Remove the password and try again.");
    throw new PdfError("The PDF could not be opened. It may be damaged.");
  }
}

export async function extractTextLines(file: File): Promise<TextExtraction> {
  const { extractTextItems } = await import("unpdf");
  const pdf = await loadPdf(file);
  const { items, totalPages } = await extractTextItems(pdf);
  const lines = itemsToLines(items);
  const chars = lines.reduce((n, l) => n + l.text.replace(/\s/g, "").length, 0);
  return { lines, pageCount: totalPages, likelyScanned: chars < 60 * Math.max(1, totalPages) };
}

export async function ocrLines(
  file: File,
  onProgress?: (info: { page: number; pages: number; status: string }) => void,
): Promise<TextLine[]> {
  const pdf = await loadPdf(file);
  const pages = Math.min(pdf.numPages, 30);
  const { createWorker } = await import("tesseract.js");
  let currentPage = 1;
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string }) => onProgress?.({ page: currentPage, pages, status: m.status }),
  });
  const lines: TextLine[] = [];
  try {
    for (let i = 1; i <= pages; i++) {
      currentPage = i;
      onProgress?.({ page: i, pages, status: "rendering page" });
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfError("This browser can't render PDF pages for scanning.");
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas);
      lines.push(...plainTextToLines(data.text, i));
    }
  } finally {
    await worker.terminate();
  }
  return lines;
}
