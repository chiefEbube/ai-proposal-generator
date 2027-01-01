"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Check, CloudUpload, FileText, X } from "lucide-react";
import { createFromNotes } from "@/app/(app)/proposals/notes-actions";
import { saveIntake } from "@/app/(app)/proposals/actions";
import { AiWorkingDialog } from "@/components/proposal/ai-working-dialog";
import { IntakeForm } from "@/components/proposal/intake-form";
import { InputField } from "@/components/form-fields";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { IntakeErrors, IntakeInput } from "@/lib/intake";
import { isEditable, type ProposalStatus } from "@/lib/proposal-status";
import { FILE_TYPES } from "@/lib/notes/limits";
import { moveWizard, notesButtonLabel, notesInputState, validateNotesFile, type WizardStep } from "@/lib/notes/wizard";
import { prefill, type Suggestions } from "@/lib/notes/suggestions";
import { clearWizard, loadWizard, saveWizard, saveWizardFile } from "@/lib/notes/wizard-storage";

export function NewProposal({
  userId,
  wizardKey,
  values: defaults,
  isAdmin,
  initialDraft,
  children,
}: {
  userId: string;
  wizardKey?: string;
  values: IntakeInput;
  isAdmin: boolean;
  initialDraft?: {
    id: string;
    version: number;
    status: ProposalStatus;
    notesText: string;
    values: IntakeInput;
    suggestions?: Suggestions;
    hasSource: boolean;
  };
  children?: ReactNode;
}) {
  const formId = useId();
  const storageUserId = initialDraft
    ? `${userId}:${initialDraft.id}`
    : `${userId}:new:${wizardKey ?? "default"}`;
  const [step, setStep] = useState<WizardStep>(() => initialDraft ? "details" : "notes");
  const [proposalId, setProposalId] = useState<string | null>(() => initialDraft?.id ?? null);
  const [proposalVersion, setProposalVersion] = useState(() => initialDraft?.version ?? 0);
  const [proposalStatus] = useState<ProposalStatus>(() => initialDraft?.status ?? "draft");
  const canEditProposal = isEditable(proposalStatus);
  const [suggestions, setSuggestions] = useState<Suggestions | undefined>(() => initialDraft?.suggestions);
  const [cached, setCached] = useState<{ revision: number; id: string; version: number; suggestions: Suggestions } | undefined>(() =>
    initialDraft?.hasSource
      ? { revision: 0, id: initialDraft.id, version: initialDraft.version, suggestions: initialDraft.suggestions ?? {} }
      : undefined,
  );
  const [notesText, setNotesText] = useState(() => initialDraft?.notesText ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [values, setValues] = useState(() => initialDraft?.values ?? defaults);
  const [prefillFailed, setPrefillFailed] = useState(false);
  const [notesRevision, setNotesRevision] = useState(0);
  const [workState, setWorkState] = useState({ saving: false, generating: false });
  const [ready, setReady] = useState(false);
  const [advancePending, setAdvancePending] = useState(false);
  const [advanceFailure, setAdvanceFailure] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<IntakeErrors>({});

  useEffect(() => {
    let active = true;
    void loadWizard(storageUserId).then((draft) => {
      if (!active) return;
      if (draft) {
        setStep(draft.step);
        setProposalId(draft.proposalId);
        setProposalVersion(draft.proposalVersion);
        setSuggestions(draft.suggestions);
        setCached(draft.cached);
        setNotesRevision(draft.notesRevision);
        setNotesText(draft.notesText);
        setFile(draft.file);
        setValues(draft.values);
      }
      setReady(true);
    });
    return () => { active = false; };
  }, [storageUserId]);

  useEffect(() => {
    if (!ready) return;
    const draft = {
      userId: storageUserId,
      step,
      proposalId,
      proposalVersion,
      suggestions,
      cached,
      notesRevision,
      notesText,
      file,
      values,
      updatedAt: Date.now(),
    };
    const timer = window.setTimeout(() => {
      void saveWizard(draft);
    }, 100);
    const flush = () => {
      void saveWizard(draft);
      void saveWizardFile(storageUserId, file);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [ready, storageUserId, step, proposalId, proposalVersion, suggestions, cached, notesRevision, notesText, file, values]);

  async function skipNotes() {
    if (proposalId) {
      setStep("details");
      return;
    }
    if (advancePending) return;
    setAdvancePending(true);
    setAdvanceFailure(undefined);
    try {
      const result = await saveIntake({ id: null, version: 0, values });
      if (result.status === "invalid") {
        setAdvanceFailure("Some proposal details are invalid. Correct them before continuing.");
        return;
      }
      if (result.status === "error") {
        setAdvanceFailure(result.message);
        return;
      }
      setProposalId(result.id);
      setProposalVersion(result.version);
      setValues(result.values);
      setStep("details");
    } catch {
      setAdvanceFailure("Could not save the draft. Your notes are still here; try again.");
    } finally {
      setAdvancePending(false);
    }
  }

  function updateNotes(text: string, selectedFile: File | null) {
    if (selectedFile !== file) void saveWizardFile(storageUserId, selectedFile);
    void saveWizard({
      userId: storageUserId,
      step,
      proposalId,
      proposalVersion,
      suggestions,
      cached,
      notesRevision: notesRevision + 1,
      notesText: text,
      file: selectedFile,
      values,
      updatedAt: Date.now(),
    });
    setNotesText(text);
    setFile(selectedFile);
    setNotesRevision((revision) => revision + 1);
  }

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-12 pt-8 sm:pt-10">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">New proposal</h1>
        {step === "details" && canEditProposal && (
        <Button type="submit" form={formId} disabled={workState.saving || workState.generating}>
            {workState.saving ? "Saving…" : "Save draft"}
          </Button>
        )}
      </div>
      <StepIndicator step={step} />
      {!ready ? (
        <p role="status" className="mt-10 text-sm text-muted-foreground">Restoring your draft…</p>
      ) : (
        <>
          <section hidden={step !== "notes"} aria-label="Meeting notes" className="mt-10">
            <NotesStep
              revision={notesRevision}
              cached={cached}
              initialText={notesText}
              initialFile={file}
              skipPending={advancePending}
              skipFailure={advanceFailure}
              failed={prefillFailed}
              values={values}
              fieldErrors={fieldErrors}
              onClientFieldChange={(key, value) => {
                setValues((current) => ({ ...current, [key]: value }));
                setFieldErrors((current) => ({ ...current, [key]: undefined }));
              }}
              onNotesChanged={updateNotes}
              onSkip={() => void skipNotes()}
              onNext={(id, version, found, revision) => {
                const filled = prefill(values, found);
                setCached({ revision, id, version, suggestions: found });
                setProposalId(id);
                setProposalVersion(version);
                setSuggestions(found);
                setValues(filled);
                setAdvanceFailure(undefined);
                setPrefillFailed(false);
                setStep(moveWizard(step, "next"));
              }}
              onFailure={() => setPrefillFailed(true)}
            />
          </section>
          <section hidden={step !== "details"} aria-label="Proposal details" className="mt-10">
            <IntakeForm
              key={`${proposalId ?? "new-proposal"}-${step}`}
              wizardFormId={formId}
              onWorkStateChange={setWorkState}
              id={proposalId}
              version={proposalVersion}
              status={proposalStatus}
              values={values}
              isAdmin={isAdmin}
              {...(suggestions !== undefined ? { suggestions } : {})}
              onValuesChange={setValues}
              onValidationErrorsChange={(errors) => {
                setFieldErrors(errors);
                if (errors.client_name || errors.client_email || errors.company_name) {
                  setStep("notes");
                }
              }}
              onPrevious={() => setStep(moveWizard(step, "previous"))}
              onDraftStateChange={(id, version) => {
                setProposalId(id);
                setProposalVersion(version);
              }}
              onWizardComplete={() => {
                setReady(false);
                void clearWizard(storageUserId);
              }}
              onCreated={() => {
                setReady(false);
                void clearWizard(storageUserId);
                setProposalId(null);
                setProposalVersion(0);
                setSuggestions(undefined);
                setPrefillFailed(false);
                setNotesText("");
                setFile(null);
                setNotesRevision(0);
                setValues(defaults);
                setCached(undefined);
                setStep("notes");
              }}
            >
              {children}
            </IntakeForm>
          </section>
        </>
      )}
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
  initialText,
  initialFile,
  skipPending,
  skipFailure,
  failed,
  values,
  fieldErrors,
  onClientFieldChange,
  onNotesChanged,
  onSkip,
  onNext,
  onFailure,
}: {
  revision: number;
  cached?: { revision: number; id: string; version: number; suggestions: Suggestions };
  initialText: string;
  initialFile: File | null;
  skipPending: boolean;
  skipFailure?: string;
  failed: boolean;
  values: IntakeInput;
  fieldErrors: IntakeErrors;
  onClientFieldChange: (key: "client_name" | "client_email" | "company_name", value: string) => void;
  onNotesChanged: (text: string, file: File | null) => void;
  onSkip: () => void;
  onNext: (id: string, version: number, suggestions: Suggestions, revision: number) => void;
  onFailure: () => void;
}) {
  const fileId = useId();
  const textId = useId();
  const clientFieldsId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState(initialText);
  const [file, setFile] = useState<File | null>(initialFile);
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);
  const hasNotes = Boolean(text.trim() || file);
  const inputState = notesInputState(text, file);

  useEffect(() => {
    const key = (["client_name", "client_email", "company_name"] as const)
      .find((field) => fieldErrors[field]);
    if (key) document.getElementById(`${clientFieldsId}-${key}`)?.focus();
  }, [clientFieldsId, fieldErrors]);

  function setNotesText(value: string) {
    setText(value);
    setFailure(undefined);
    onNotesChanged(value, file);
  }

  function chooseFile(selected: File | null) {
    if (!selected) return;
    setFailure(undefined);
    const issue = validateNotesFile(selected);
    if (issue) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      onNotesChanged(text, null);
      setFailure(issue);
      return;
    }
    setFile(selected);
    onNotesChanged(text, selected);
  }

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setFailure(undefined);
    onNotesChanged(text, null);
  }

  function proceed() {
    if (pending || skipPending) return;
    setFailure(undefined);
    if (!hasNotes) {
      onSkip();
      return;
    }
    if (cached?.revision === revision) {
      onNext(cached.id, cached.version, cached.suggestions, revision);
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
      onNext(result.id, result.version, result.suggestions, revision);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={`${clientFieldsId}-title`} className="flex flex-col gap-4">
        <h3 id={`${clientFieldsId}-title`} className="text-sm font-semibold">Client details</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {([
            ["client_name", "Client name", "text"],
            ["client_email", "Client email", "email"],
            ["company_name", "Company name", "text"],
          ] as const).map(([key, label, type]) => (
            <InputField
              key={key}
              id={`${clientFieldsId}-${key}`}
              name={key}
              type={type}
              label={<>{label}<span aria-hidden="true" className="text-destructive"> *</span></>}
              value={values[key]}
              error={fieldErrors[key]}
              aria-required="true"
              autoComplete="off"
              onChange={(event) => onClientFieldChange(key, event.target.value)}
            />
          ))}
        </div>
      </section>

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
      {skipFailure && <Alert variant="destructive" role="alert">{skipFailure}</Alert>}
      {failed && !failure && <p className="text-sm text-muted-foreground">You can continue without notes.</p>}
      <Button ref={nextButton} type="button" className="w-full" disabled={pending || skipPending} onClick={proceed}>
        {skipPending ? "Saving draft…" : pending ? "Reading your notes…" : notesButtonLabel(text, file)}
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
