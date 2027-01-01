"use client";

import { startTransition, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  regenerateProposalSection,
  saveSection,
} from "@/app/(app)/proposals/actions";
import { AiWorkingDialog } from "@/components/proposal/ai-working-dialog";
import { useProposalEditing } from "@/components/proposal/proposal-editing";
import { InputField, TextareaField } from "@/components/form-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ProposalContent } from "@/lib/proposal/content";
import {
  sameDraft,
  sectionKeys,
  sections,
  toDraft,
  validateDraft,
  type ContentKey,
  type DraftErrors,
  type SectionKey,
} from "@/lib/proposal/sections";

type Message = {
  section: SectionKey;
  failure?: string;
  errors?: DraftErrors;
};

export function SectionEditor({ content }: { content: ProposalContent }) {
  const editing = useProposalEditing();
  const uid = useId();
  const [instructions, setInstructions] = useState<
    Partial<Record<SectionKey, string>>
  >({});
  const [message, setMessage] = useState<Message>();
  const regenerateButtons = useRef<Partial<Record<SectionKey, HTMLButtonElement>>>({});

  // Next keeps this page's state when you leave; old messages should not return.
  useLayoutEffect(() => () => setMessage(undefined), []);

  const { id, drafts, setDrafts, working, setWorking, formBusy } = editing;
  if (!editing.editable || !id) return null;
  const busy = formBusy || working !== null;

  function discard(section: SectionKey) {
    setDrafts((all) => {
      const rest = { ...all };
      delete rest[section];
      return rest;
    });
    setMessage(undefined);
  }

  function change(section: SectionKey, key: ContentKey, value: string) {
    const stored = toDraft(content, section);
    setDrafts((all) => {
      const draft = all[section] ?? { base: stored, values: stored };
      const values = { ...draft.values, [key]: value };
      const next = { ...all, [section]: { ...draft, values } };
      // Typed back to what is stored: nothing left to save.
      if (sameDraft(values, stored, section)) delete next[section];
      return next;
    });
    setMessage(undefined);
  }

  function save(section: SectionKey) {
    const draft = drafts[section];
    if (!draft || busy) return;
    const checked = validateDraft(section, draft.values);
    if (!checked.ok) {
      return setMessage({
        section,
        failure: "Not saved. Correct the text marked below.",
        errors: checked.errors,
      });
    }
    setMessage(undefined);
    setWorking({ section, action: "save" });
    startTransition(async () => {
      let result;
      try {
        result = await saveSection({
          id: id!,
          version: editing.version,
          section,
          values: draft.values as Record<string, string>,
        });
      } catch {
        setWorking(null);
        setMessage({
          section,
          failure:
            "Could not reach the server, so the save is not confirmed. Reload the page to check.",
        });
        return;
      }
      // In a transition, so it lands together with the refreshed text.
      startTransition(() => {
        setWorking(null);
        if (result.status === "invalid") {
          return setMessage({
            section,
            failure: "Not saved. Correct the text marked below.",
            errors: result.errors,
          });
        }
        if (result.status === "error") {
          return setMessage({ section, failure: result.message });
        }
        editing.advance(result.version);
        discard(section);
        if (result.status === "saved") toast.success("Saved.");
        else toast.info("No changes to save.");
      });
    });
  }

  function regenerate(section: SectionKey) {
    if (busy) return;
    setMessage(undefined);
    setWorking({ section, action: "regenerate" });
    startTransition(async () => {
      let result;
      try {
        result = await regenerateProposalSection({
          id: id!,
          version: editing.version,
          section,
          instruction: instructions[section] ?? "",
        });
      } catch {
        setWorking(null);
        setMessage({
          section,
          failure:
            "Could not reach the server, so regeneration is not confirmed. Reload the page to check.",
        });
        return;
      }
      startTransition(() => {
        setWorking(null);
        if (result.status === "error") {
          return setMessage({ section, failure: result.message });
        }
        editing.advance(result.version);
        setInstructions((all) => ({ ...all, [section]: "" }));
        toast.success("Regenerated.");
      });
    });
  }

  return (
    <>
      <h2 className="text-base font-semibold">Edit the written sections</h2>
      {sectionKeys.map((section) => {
        const { label, fields } = sections[section];
        const stored = toDraft(content, section);
        const draft = drafts[section];
        const values = draft?.values ?? stored;
        const outdated = draft && !sameDraft(draft.base, stored, section);
        const own = message?.section === section ? message : undefined;
        const action = working?.section === section ? working.action : undefined;
        const blocked = draft
          ? "Save or discard your edit before regenerating."
          : editing.formDirty
            ? "Save your field changes before regenerating."
            : editing.fieldsMissing
              ? "Fill in and save the required fields before regenerating."
              : undefined;

        return (
          <Card key={section} className="min-w-0">
            <CardContent className="flex flex-col gap-3">
            <h3 className="font-semibold">{label}</h3>
            {fields.map((field) => (
              <TextareaField
                key={field.key}
                id={`${uid}-${field.key}`}
                name={field.key}
                label={field.label}
                value={values[field.key] ?? ""}
                error={own?.errors?.[field.key]}
                readOnly={busy}
                onChange={(e) => change(section, field.key, e.target.value)}
              />
            ))}
            {outdated && (
              <p role="alert" className="text-destructive">
                This section changed after you started editing. Copy anything you
                need, then discard your edit.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => save(section)}
                disabled={busy || !draft || outdated}
              >
                {action === "save" ? "Saving…" : "Save section"}
              </Button>
              {draft && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => discard(section)}
                  disabled={busy}
                >
                  Discard edit
                </Button>
              )}
            </div>
            <InputField
              id={`${uid}-${section}-instruction`}
              name={`${section}-instruction`}
              label="Instruction for regenerating (optional)"
              placeholder="For example: make it shorter"
              maxLength={1000}
              autoComplete="off"
              value={instructions[section] ?? ""}
              readOnly={busy}
              onChange={(e) =>
                setInstructions((all) => ({ ...all, [section]: e.target.value }))
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                ref={(button) => {
                  if (button) regenerateButtons.current[section] = button;
                }}
                type="button"
                variant="outline"
                onClick={() => regenerate(section)}
                disabled={busy || blocked !== undefined}
                aria-label={`Regenerate ${label}`}
              >
                {action === "regenerate" ? "Regenerating…" : "Regenerate"}
              </Button>
              <p role="status" className="text-muted-foreground">
                {blocked}
              </p>
            </div>
            {own?.failure && <Alert variant="destructive">{own.failure}</Alert>}
            <AiWorkingDialog
              open={action === "regenerate"}
              variant="writing"
              title={`Rewriting: ${label}`}
              lines={[
                "Reading the current text",
                "Reworking the wording",
                "Keeping to the proposal details",
              ]}
              finalFocus={() => regenerateButtons.current[section] ?? null}
            />
            </CardContent>
          </Card>
        );
      })}
    </>
  );
}
