"use client";

import { ArrowLeft, FileUp, ScanText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ProgramEditor } from "@/components/program-editor";
import { Alert, Button, Card, PageHeader, Spinner } from "@/components/ui";
import { extractTextLines, ocrLines, PdfError, validatePdfFile } from "@/lib/pdf/extract";
import type { TextLine } from "@/lib/pdf/lines";
import { parseProgram, type ParsedProgram, type UnrecognizedLine } from "@/lib/pdf/parse";
import { newId, type Program } from "@/lib/types";

type Step =
  | { kind: "pick" }
  | { kind: "reading"; label: string }
  | { kind: "scanned"; file: File; pages: number; textLines: TextLine[] }
  | { kind: "review"; file: File; draft: Program; unrecognized: UnrecognizedLine[]; usedOcr: boolean };

function draftFrom(parsed: ParsedProgram, file: File, usedOcr: boolean): Program {
  const warnings = [...parsed.warnings];
  if (usedOcr) warnings.unshift("Text was read with OCR (scan recognition). Check every number carefully.");
  return {
    id: newId(),
    name: parsed.name ?? "",
    kind: "strength",
    status: "draft",
    durationWeeks: parsed.durationWeeks,
    startDate: null,
    gymDays: [],
    weeks: parsed.weeks,
    workouts: parsed.workouts,
    progressionNotes: parsed.progressionNotes.join("\n") || null,
    notes: parsed.generalNotes.join("\n") || null,
    sourcePdfPath: null,
    sourceFileName: file.name,
    extractionWarnings: warnings,
    createdAt: new Date().toISOString(),
    pausedAt: null,
  };
}

export default function ImportPage() {
  const router = useRouter();
  const app = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    try {
      await validatePdfFile(file);
      setStep({ kind: "reading", label: "Reading your PDF" });
      const { lines, pageCount, likelyScanned } = await extractTextLines(file);
      if (likelyScanned) {
        setStep({ kind: "scanned", file, pages: pageCount, textLines: lines });
        return;
      }
      review(file, lines, false);
    } catch (e) {
      setStep({ kind: "pick" });
      setError(e instanceof PdfError ? e.message : "The PDF could not be read. Try another file.");
      console.error(e);
    }
  }

  function review(file: File, lines: TextLine[], usedOcr: boolean) {
    const parsed = parseProgram(lines);
    setStep({ kind: "review", file, draft: draftFrom(parsed, file, usedOcr), unrecognized: parsed.unrecognized, usedOcr });
  }

  async function runOcr(file: File) {
    setError(null);
    try {
      setStep({ kind: "reading", label: "Preparing text recognition" });
      const lines = await ocrLines(file, ({ page, pages, status }) =>
        setStep({ kind: "reading", label: `Recognising page ${page} of ${pages} (${status})` }),
      );
      review(file, lines, true);
    } catch (e) {
      console.error(e);
      setStep({ kind: "pick" });
      setError("Text recognition failed. Check your connection (the recognition model downloads on first use) and try again.");
    }
  }

  async function save(file: File, program: Program) {
    await app.run(async () => {
      const path = await app.repo.uploadProgramPdf(file);
      await app.saveProgram({ ...program, sourcePdfPath: path, status: "draft" });
      app.notify("Program imported. Now pick your start date.");
      router.push(`/programs/${program.id}`);
    }, "Import failed");
  }

  if (step.kind === "review") {
    return (
      <>
        <PageHeader
          title="Review program"
          subtitle={step.file.name}
          action={
            <Button size="sm" variant="ghost" onClick={() => setStep({ kind: "pick" })}>
              Start over
            </Button>
          }
        />
        <ProgramEditor
          initial={step.draft}
          initialUnrecognized={step.unrecognized}
          saveLabel="Import"
          onSave={(p) => save(step.file, p)}
          onCancel={() => router.push("/programs")}
        />
      </>
    );
  }

  return (
    <>
      <Link href="/programs" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-muted">
        <ArrowLeft className="size-4" /> Programs
      </Link>
      <PageHeader title="Import a program" subtitle="From a PDF" />

      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}

      {step.kind === "reading" ? (
        <Card>
          <Spinner label={step.label} />
        </Card>
      ) : step.kind === "scanned" ? (
        <Card className="space-y-4">
          <div className="flex items-center gap-3">
            <ScanText className="size-6 text-warn" />
            <h2 className="font-semibold">This PDF looks scanned</h2>
          </div>
          <p className="text-sm text-muted">
            It has little selectable text, so it&apos;s probably an image of a page. Text recognition (OCR) can read it on
            this device. It takes about 10–20 seconds per page and may misread some numbers, so you&apos;ll check everything
            on the next screen.
          </p>
          <Button block icon={ScanText} onClick={() => runOcr(step.file)}>
            Recognise text ({Math.min(step.pages, 30)} page{step.pages === 1 ? "" : "s"})
          </Button>
          {step.textLines.length > 0 && (
            <Button block variant="secondary" onClick={() => review(step.file, step.textLines, false)}>
              Use the little text that was found
            </Button>
          )}
        </Card>
      ) : (
        <>
          <button
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-border bg-surface px-6 py-12 text-center transition active:scale-[0.99]"
          >
            <span className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-ink">
              <FileUp className="size-7" />
            </span>
            <span className="text-lg font-semibold">Choose a PDF</span>
            <span className="text-sm text-muted">Text PDFs work best. Scanned PDFs can be read with OCR. Max 20 MB.</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            data-testid="pdf-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void handleFile(f);
            }}
          />
          <ul className="mt-6 space-y-3 text-sm text-muted">
            <li>• Your PDF is read on this device. Nothing is sent to an AI or third-party service.</li>
            <li>• Nothing is invented: anything unclear is flagged for you to fix on the review screen.</li>
            <li>• {app.repo.mode === "supabase" ? "The original PDF is stored privately in your account." : "In demo mode the original PDF is not stored."}</li>
          </ul>
        </>
      )}
    </>
  );
}
