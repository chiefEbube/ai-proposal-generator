"use client";

import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { Check, CloudUpload, FileText, X } from "lucide-react";
import { createFromNotes } from "@/app/(app)/proposals/notes-actions";
import { AiWorkingDialog } from "@/components/proposal/ai-working-dialog";
import { IntakeForm } from "@/components/proposal/intake-form";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { IntakeInput } from "@/lib/intake";
import { FILE_TYPES } from "@/lib/notes/limits";
import { moveWizard, notesButtonLabel, notesInputState, validateNotesFile, type WizardStep } from "@/lib/notes/wizard";
import type { Suggestions } from "@/lib/notes/suggestions";

export function NewProposal({ values, isAdmin }: { values: IntakeInput; isAdmin: boolean }) {
  const formId = useId();
  const [step, setStep] = useState<WizardStep>("notes");
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | undefined>();
  const [cached, setCached] = useState<{ revision: number; id: string; suggestions: Suggestions }>();
  const [prefillFailed, setPrefillFailed] = useState(false);
  const [notesRevision, setNotesRevision] = useState(0);
  const [workState, setWorkState] = useState({ saving: false, generating: false, working: false });

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-12 pt-8 sm:pt-10">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">New proposal</h1>
        {step === "details" && (
          <Button type="submit" form={formId} disabled={workState.saving || workState.generating || workState.working}>
            {workState.saving ? "Saving…" : "Save draft"}
          </Button>
        )}
      </div>
      <StepIndicator step={step} />
      <section hidden={step !== "notes"} aria-label="Meeting notes" className="mt-10">
        <NotesStep
          revision={notesRevision}
          cached={cached}
          failed={prefillFailed}
          onNotesChanged={() => setNotesRevision((revision) => revision + 1)}
          onSkip={() => setStep(moveWizard(step, "next"))}
          onNext={(id, found, revision) => {
            setCached({ revision, id, suggestions: found });
            setProposalId(id);
            setSuggestions(found);
            setPrefillFailed(false);
            setStep(moveWizard(step, "next"));
          }}
          onFailure={() => setPrefillFailed(true)}
        />
      </section>
      <section hidden={step !== "details"} aria-label="Proposal details" className="mt-10">
        <IntakeForm
          wizardFormId={formId}
          onWorkStateChange={setWorkState}
          id={proposalId}
          version={proposalId ? 1 : 0}
          status="draft"
          values={values}
          isAdmin={isAdmin}
          {...(suggestions !== undefined ? { suggestions } : {})}
          onPrevious={() => setStep(moveWizard(step, "previous"))}
          onDraftSaved={(id) => setProposalId(id)}
          onCreated={() => {
            setProposalId(null);
            setSuggestions(undefined);
            setPrefillFailed(false);
            setNotesRevision((revision) => revision + 1);
            setStep("notes");
          }}
        />
      </section>
    </main>
  );
}

function StepIndicator({ step }: { step: WizardStep }) {
  const steps: { id: WizardStep; label: string }[] = [
    { id: "notes", label: "Meeting notes" },
    { id: "details", label: "Proposal details" },
  ];
  return (
    <ol aria-label="Proposal steps" className="mt-8 flex items-center">
      {steps.map(({ id, label }, index) => {
        const current = id === step;
        const complete = step === "details" && id === "notes";
        return (
          <li key={id} className="contents">
            <div aria-current={current ? "step" : undefined} className="flex shrink-0 items-center gap-2">
              <span className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold ${current ? "bg-primary text-primary-foreground" : complete ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                {complete ? <Check aria-hidden="true" className="size-4" /> : index + 1}
              </span>
              <span className={`text-sm ${current ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{label}</span>
            </div>
            {index < steps.length - 1 && <span aria-hidden="true" className={`mx-3 h-px min-w-4 flex-1 ${complete ? "bg-primary" : "bg-border"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

function NotesStep({
  revision,
  cached,
  failed,
  onNotesChanged,
  onSkip,
  onNext,
  onFailure,
}: {
  revision: number;
  cached?: { revision: number; id: string; suggestions: Suggestions };
  failed: boolean;
  onNotesChanged: () => void;
  onSkip: () => void;
  onNext: (id: string, suggestions: Suggestions, revision: number) => void;
  onFailure: () => void;
}) {
  const fileId = useId();
  const textId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);
  const hasNotes = Boolean(text.trim() || file);
  const inputState = notesInputState(text, file);

  function setNotesText(value: string) {
    setText(value);
    setFailure(undefined);
    onNotesChanged();
  }

  function chooseFile(selected: File | null) {
    if (!selected) return;
    setFailure(undefined);
    const issue = validateNotesFile(selected);
    if (issue) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setFailure(issue);
      return;
    }
    setFile(selected);
    onNotesChanged();
  }

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setFailure(undefined);
    onNotesChanged();
  }

  function proceed() {
    if (pending) return;
    setFailure(undefined);
    if (!hasNotes) {
      onSkip();
      return;
    }
    if (cached?.revision === revision) {
      onNext(cached.id, cached.suggestions, revision);
      return;
    }
    const form = new FormData();
    if (file) form.set("file", file);
    else form.set("text", text);
    startTransition(async () => {
      let result;
      try {
        result = await createFromNotes(form);
      } catch {
        onFailure();
        setFailure("Could not reach the server. Your notes are still here; try again.");
        return;
      }
      if (result.status === "error") {
        onFailure();
        setFailure(result.message);
        return;
      }
      onNext(result.id, result.suggestions, revision);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="text-center">
        <h2 className="text-xl font-semibold tracking-tight">Add meeting notes</h2>
        <p className="mt-1 text-sm text-muted-foreground">Optional. Use notes to pre-fill proposal details.</p>
      </header>

      <div className="flex flex-col gap-5">
        <div>
          <label htmlFor={textId} className="mb-2 block text-sm font-medium">Paste notes</label>
          <Textarea
            id={textId}
            rows={6}
            value={text}
            readOnly={pending || inputState.textareaReadOnly}
            aria-describedby={`${textId}-hint`}
            onChange={(event) => setNotesText(event.target.value)}
            placeholder="Paste meeting notes here…"
          />
          <p id={`${textId}-hint`} className="mt-2 text-sm text-muted-foreground">{inputState.textareaHint}</p>
        </div>

        <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span>or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <Input
          ref={fileInput}
          id={fileId}
          type="file"
          accept={FILE_TYPES.join(",")}
          className="sr-only"
          aria-label="Upload meeting notes"
          disabled={pending || inputState.uploadDisabled}
          aria-describedby={`${fileId}-hint`}
          onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
        />
        <div
          onDragEnter={(event) => { event.preventDefault(); if (!text.trim() && !pending) setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!text.trim() && !pending) chooseFile(event.dataTransfer.files[0] ?? null);
          }}
          className={`flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border"} ${text.trim() ? "opacity-60" : ""}`}
        >
          <CloudUpload aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="font-medium">Choose a file or drag &amp; drop it here</p>
          <p id={`${fileId}-hint`} className="text-sm text-muted-foreground">{inputState.uploadHint}</p>
          <Button type="button" variant="outline" disabled={pending || inputState.uploadDisabled} onClick={() => fileInput.current?.click()}>
            Browse File
          </Button>
        </div>
        {file && (
          <div className="-mt-2 flex min-w-0 items-center gap-3 rounded-xl bg-muted/70 px-4 py-3">
            <FileText aria-hidden="true" className="size-8 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatSize(file.size)}</p>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" className="rounded-full" aria-label={`Remove ${file.name}`} disabled={pending} onClick={clearFile}>
              <X aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {failure && <Alert variant="destructive" role="alert">{failure}</Alert>}
      {failed && !failure && <p className="text-sm text-muted-foreground">You can continue without notes.</p>}
      <Button ref={nextButton} type="button" className="w-full" disabled={pending} onClick={proceed}>
        {pending ? "Reading your notes…" : notesButtonLabel(text, file)}
      </Button>
      <AiWorkingDialog
        open={pending}
        variant="reading"
        title="Reading your notes"
        detail={file ? file.name : wordCount(text)}
        lines={[
          "Looking for the client and company",
          "Looking for goals and challenges",
          "Looking for services and timeline",
          "Looking for pricing",
        ]}
        finalFocus={() => nextButton.current}
      />
      <Link href="/proposals" className={`${buttonVariants({ variant: "link" })} mx-auto`}>Back to proposals</Link>
    </div>
  );
}

function wordCount(text: string) {
  const count = text.trim().split(/\s+/).filter(Boolean).length;
  return `${count.toLocaleString("en")} ${count === 1 ? "word" : "words"} of notes`;
}

function formatSize(size: number) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
