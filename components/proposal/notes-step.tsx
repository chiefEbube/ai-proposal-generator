"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { createFromNotes } from "@/app/(app)/proposals/notes-actions";
import { IntakeForm } from "@/components/proposal/intake-form";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextareaField } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import type { IntakeInput } from "@/lib/intake";
import { FILE_TYPES, MAX_FILE_BYTES } from "@/lib/notes/limits";

/** A new proposal: meeting notes first, or straight to the empty form. */
export function NewProposal({
  values,
  isAdmin,
}: {
  values: IntakeInput;
  isAdmin: boolean;
}) {
  const [skipped, setSkipped] = useState(false);

  if (!skipped) return <NotesStep onSkip={() => setSkipped(true)} />;
  return (
    <IntakeForm
      id={null}
      version={0}
      status="draft"
      values={values}
      isAdmin={isAdmin}
      // The next new proposal starts at step 1 again.
      onCreated={() => setSkipped(false)}
    />
  );
}

function NotesStep({ onSkip }: { onSkip: () => void }) {
  const router = useRouter();
  const fileId = useId();
  const textId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();

  // Next keeps this page's state when you leave; old messages should not return.
  useLayoutEffect(() => () => setFailure(undefined), []);

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setFailure(undefined);

    if (file && text.trim()) {
      return setFailure("Paste the notes or choose a file, not both.");
    }
    if (!file && !text.trim()) {
      return setFailure("Paste some notes or choose a file, or skip this step.");
    }
    // Checked here too: the server refuses a larger request before reading it.
    if (file && file.size > MAX_FILE_BYTES) {
      return setFailure("The file is larger than 4 MB.");
    }

    const form = new FormData();
    if (file) form.set("file", file);
    else form.set("text", text);
    startTransition(async () => {
      let result;
      try {
        result = await createFromNotes(form);
      } catch {
        setFailure(
          "Could not reach the server. Check the proposals list before trying again.",
        );
        return;
      }
      if (result.status === "error") return setFailure(result.message);
      setText("");
      clearFile();
      router.push(`/proposals/${result.id}`);
    });
  }

  return (
    <>
      <PageHeader title="New proposal" />
      <Card className="p-4">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold">
              Step 1: Meeting notes (optional)
            </h2>
            <p className="text-muted">
              Notes are used to suggest values for the form, which you check
              before saving, and as background for the proposal.
            </p>
          </div>
          <TextareaField
            id={textId}
            name="text"
            label="Paste notes"
            value={text}
            readOnly={pending}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-col items-start gap-1">
            <label htmlFor={fileId} className="font-medium">
              Or upload a file
            </label>
            <input
              ref={fileInput}
              id={fileId}
              type="file"
              accept={FILE_TYPES.join(",")}
              disabled={pending}
              aria-describedby={`${fileId}-hint`}
              className="max-w-full"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p id={`${fileId}-hint`} className="text-muted">
              {FILE_TYPES.join(", ")}, up to 4 MB.
            </p>
            {file && !pending && (
              <Button type="button" variant="ghost" onClick={clearFile}>
                Remove file
              </Button>
            )}
          </div>
          {failure && (
            <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
              {failure}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Reading your notes…" : "Use these notes"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={onSkip}
            >
              Skip
            </Button>
          </div>
          <p role="status" className="text-muted">
            {pending ? "This can take a minute." : ""}
          </p>
        </form>
      </Card>
      <div>
        <ButtonLink href="/proposals" variant="ghost">
          Back to proposals
        </ButtonLink>
      </div>
    </>
  );
}
