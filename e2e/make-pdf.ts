/* Builds a small, valid text PDF (Helvetica, ASCII only) without any dependencies.
   Used by the end-to-end test and to produce samples/sample-program.pdf. */

export interface PdfText {
  text: string;
  x: number;
  y: number;
  size?: number;
}

function escape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function makePdf(pages: PdfText[][]): Buffer {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add(""); // placeholder, filled below
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const items of pages) {
    const stream = items
      .map((t) => `BT /F1 ${t.size ?? 11} Tf 1 0 0 1 ${t.x} ${t.y} Tm (${escape(t.text)}) Tj ET`)
      .join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    pageIds.push(
      add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A realistic two-page program: free text, a table with headers, a deload week. */
export function sampleProgramPdf(): Buffer {
  let y = 790;
  const line = (text: string, size = 11, x = 50) => {
    const item = { text, x, y, size };
    y -= size + 9;
    return item;
  };
  const row = (cells: string[], xs = [50, 260, 320, 380, 440]) => {
    const items = cells.map((text, i) => ({ text, x: xs[i], y, size: 11 }));
    y -= 20;
    return items;
  };

  const page1: PdfText[] = [
    line("Hybrid Strength Block", 22),
    line("8-Week Program for hybrid athletes"),
    line("Progression: add 2.5 kg to main lifts each week when all reps are completed."),
    line("Week 1", 15),
    line("Day 1 - Upper", 13),
    line("Bench Press 3 x 6-8 @ RPE 7, rest 2-3 min"),
    line("Notes: pause on chest"),
    line("Barbell Row 3 x 8 RIR 2, rest 90s"),
    line("Face Pull 15-20 reps"),
    line("Day 2 - Lower", 13),
    ...row(["Exercise", "Sets", "Reps", "RPE", "Rest"]),
    ...row(["Back Squat", "3", "5", "8", "3 min"]),
    ...row(["Romanian Deadlift", "3", "8-10", "7", "2 min"]),
    line("Stay tall and brace before every rep, it matters a lot for safety."),
  ];
  y = 790;
  const page2: PdfText[] = [
    line("Week 2", 15),
    line("Day 1 - Upper", 13),
    line("Bench Press 3 x 5-7 @ RPE 8, rest 2-3 min"),
    line("Barbell Row 3 x 8 RIR 1, rest 90s"),
    line("Day 2 - Lower", 13),
    line("Back Squat 4 x 5 RPE 8 rest 3 min"),
    line("Week 3 - Deload", 15),
    line("Day 1 - Full Body", 13),
    line("Bench Press 2 x 5 @ RPE 6"),
    line("Back Squat 2 x 5 @ RPE 6"),
  ];
  return makePdf([page1, page2]);
}
