"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import { createFromNotes } from "@/app/(app)/proposals/notes-actions";
import { IntakeForm } from "@/components/proposal/intake-form";
import { TextareaField } from "@/components/form-fields";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
      toast.success("Proposal created from your notes.");
      setText("");
      clearFile();
      router.push(`/proposals/${result.id}`);
    });
  }

  return (
    <>
      <PageHeader title="New proposal" />
      <Card>
        <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold">
              Step 1: Meeting notes (optional)
            </h2>
            <p className="text-muted-foreground">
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
            <Label htmlFor={fileId}>Or upload a file</Label>
            <Input
              ref={fileInput}
              id={fileId}
              type="file"
              accept={FILE_TYPES.join(",")}
              disabled={pending}
              aria-describedby={`${fileId}-hint`}
              className="py-2"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p id={`${fileId}-hint`} className="text-muted-foreground">
              {FILE_TYPES.join(", ")}, up to 4 MB.
            </p>
            {file && !pending && (
              <Button type="button" variant="ghost" onClick={clearFile}>
                Remove file
              </Button>
            )}
          </div>
          {failure && <Alert variant="destructive">{failure}</Alert>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Reading your notes…" : "Use these notes"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onSkip}
            >
              Skip
            </Button>
          </div>
          <p role="status" className="text-muted-foreground">
            {pending ? "This can take a minute." : ""}
          </p>
        </form>
        </CardContent>
      </Card>
      <div>
        <Link href="/proposals" className={buttonVariants({ variant: "ghost" })}>
          Back to proposals
        </Link>
      </div>
    </>
  );
}
