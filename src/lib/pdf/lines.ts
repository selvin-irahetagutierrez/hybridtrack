/** A reconstructed line of text from a PDF page. `cells` are column-separated chunks. */
export interface TextLine {
  text: string;
  cells: string[];
  fontSize: number;
  page: number;
}

/** The subset of unpdf's StructuredTextItem we use. */
export interface PositionedText {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

/**
 * Groups positioned text items into lines (same baseline) and splits each line
 * into cells wherever there is a wide horizontal gap, which is how table
 * columns appear in PDF text.
 */
export function itemsToLines(pages: PositionedText[][]): TextLine[] {
  const lines: TextLine[] = [];
  pages.forEach((items, pageIndex) => {
    const visible = items.filter((i) => i.str.trim() !== "");
    // PDF y grows upwards: sort top-to-bottom, then left-to-right.
    const sorted = [...visible].sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: PositionedText[][] = [];
    for (const item of sorted) {
      const row = rows[rows.length - 1];
      const tolerance = Math.max(2, (item.fontSize || item.height || 10) * 0.45);
      if (row && Math.abs(row[0].y - item.y) <= tolerance) row.push(item);
      else rows.push([item]);
    }
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      const fontSize = Math.max(...row.map((i) => i.fontSize || i.height || 0));
      const cells: string[] = [];
      let current = "";
      let prevEnd: number | null = null;
      for (const item of row) {
        const size = item.fontSize || item.height || 10;
        const gap = prevEnd === null ? 0 : item.x - prevEnd;
        if (prevEnd !== null && gap > size * 1.6) {
          cells.push(current.trim());
          current = "";
        } else if (prevEnd !== null && gap > size * 0.12 && !current.endsWith(" ") && !item.str.startsWith(" ")) {
          current += " ";
        }
        current += item.str;
        prevEnd = item.x + item.width;
      }
      cells.push(current.trim());
      const clean = cells.map(normalizeSpaces).filter(Boolean);
      if (clean.length) lines.push({ text: clean.join("  "), cells: clean, fontSize, page: pageIndex + 1 });
    }
  });
  return lines;
}

/** For OCR or plain text: cells are split on runs of 2+ spaces or tabs. */
export function plainTextToLines(text: string, page = 1): TextLine[] {
  return text
    .split(/\r?\n/)
    .map((raw) => {
      const cells = raw.split(/\t|\s{2,}|\s\|\s/).map(normalizeSpaces).filter(Boolean);
      return { text: cells.join("  "), cells, fontSize: 0, page };
    })
    .filter((l) => l.cells.length > 0);
}

function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
