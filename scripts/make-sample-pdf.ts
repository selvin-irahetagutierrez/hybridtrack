// Writes samples/sample-program.pdf, a small text PDF you can import to try the app.
import { mkdirSync, writeFileSync } from "node:fs";
import { sampleProgramPdf } from "../e2e/make-pdf.ts";

mkdirSync("samples", { recursive: true });
writeFileSync("samples/sample-program.pdf", sampleProgramPdf());
console.log("Wrote samples/sample-program.pdf");
