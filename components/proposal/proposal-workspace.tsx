"use client";

// A generated proposal: read it first, then edit it section by section.
import Link from "next/link";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  generateProposal,
  saveIntake,
} from "@/app/(app)/proposals/actions";
import { InputField, TextareaField } from "@/components/form-fields";
import { PageHeader } from "@/components/page-header";
import { AiWorkingDialog } from "@/components/proposal/ai-working-dialog";
import {
  ProposalEditing,
  type Drafts,
  type Working,
} from "@/components/proposal/proposal-editing";
import {
  ReviewPanel,
  type ReviewPanelProps,
} from "@/components/proposal/review-panel";
import { SectionEditor } from "@/components/proposal/section-editor";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  intakeFields,
  missingForGeneration,
  type IntakeErrors,
  type IntakeInput,
  type IntakeKey,
} from "@/lib/intake";
import type { Gap, ProposalContent } from "@/lib/proposal/content";
import { isEditable, proposalStatuses } from "@/lib/proposal-status";

type FieldGroup = { title: string; note?: string; keys: IntakeKey[] };

// In the order they appear in the proposal. The written sections sit between.
const before: FieldGroup[] = [
  { title: "Client", keys: ["client_name", "client_email", "company_name"] },
  { title: "Call details", keys: ["date_of_call", "salesperson_name"] },
];
const after: FieldGroup[] = [
  { title: "Timeline", keys: ["proposed_timeline"] },
  { title: "Pricing", keys: ["estimated_pricing"] },
  {
    title: "Client brief",
    note: "Used to write the proposal. Changes here show in the text only after you generate it again.",
    keys: [
      "client_needs_summary",
      "project_scope",
      "goals_and_objectives",
      "recommended_services",
    ],
  },
];

type Props = {
  id: string;
  version: number;
  values: IntakeInput;
  content: ProposalContent;
  gaps: Gap[];
  /** Amounts in the text that are not in the estimated pricing. */
  unquoted: string[];
  review: ReviewPanelProps;
  /** The finished proposal, as the client will read it. */
  preview: ReactNode;
  /** The meeting notes, shown while editing. */
  source?: ReactNode;
};

type GroupMessage = { title: string; failure: string };

export function ProposalWorkspace(props: Props) {
  const { id } = props;
  const { status, isAdmin } = props.review;
  const uid = useId();

  // What the database holds, as far as this page knows.
  const [saved, setSaved] = useState({
    version: props.version,
    values: props.values,
  });
  // Only the fields typed into and not yet saved.
  const [edits, setEdits] = useState<Partial<IntakeInput>>({});
  const [errors, setErrors] = useState<IntakeErrors>({});
  const [message, setMessage] = useState<GroupMessage>();
  const [savingGroup, setSavingGroup] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [generating, startGenerating] = useTransition();
  const [generateFailure, setGenerateFailure] = useState<string>();
  const generateButton = useRef<HTMLButtonElement>(null);
  // Held here so the field cards and the section editor share one version.
  const [drafts, setDrafts] = useState<Drafts>({});
  const [working, setWorking] = useState<Working>(null);
  const [editMode, setEditMode] = useState(false);

  const dirty = Object.keys(edits).length > 0;
  const unsavedSections = Object.keys(drafts).length > 0;
  const busy = pending || generating || working !== null;
  const editable = isEditable(status);
  const editingNow = editMode && editable;
  const values = { ...saved.values, ...edits };
  const missing = missingForGeneration(values);
  const state = proposalStatuses[status];

  // Someone else saved since. Take their version unless there is typing to lose;
  // then the next save is refused as stale.
  if (props.version > saved.version && !dirty) {
    setSaved({ version: props.version, values: props.values });
  }

  // Next keeps this page's state when you leave; old messages should not return.
  useLayoutEffect(
    () => () => {
      setMessage(undefined);
      setGenerateFailure(undefined);
    },
    [],
  );

  function edit(mode: boolean) {
    setEditMode(mode);
    window.scrollTo({ top: 0 });
  }

  function change(key: IntakeKey, value: string) {
    setEdits((all) => {
      const next = { ...all, [key]: value };
      // Typed back to what is stored: nothing left to save.
      if (value === saved.values[key]) delete next[key];
      return next;
    });
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  function discard(keys: IntakeKey[]) {
    setEdits((all) => {
      const rest = { ...all };
      for (const key of keys) delete rest[key];
      return rest;
    });
    setErrors({});
    setMessage(undefined);
  }

  function save({ title, keys }: FieldGroup) {
    if (busy) return;
    // The stored values plus this card's edits, so other cards stay unsaved.
    const submitted = { ...saved.values };
    for (const key of keys) submitted[key] = values[key];
    setMessage(undefined);
    setErrors({});
    setSavingGroup(title);
    startTransition(async () => {
      let result;
      try {
        result = await saveIntake({
          id,
          version: saved.version,
          values: submitted,
        });
      } catch {
        setMessage({
          title,
          failure:
            "Could not reach the server, so the save is not confirmed. Reload the page to check.",
        });
        return;
      }
      // In a transition, so it lands together with the refreshed text.
      startTransition(() => {
        if (result.status === "invalid") {
          setErrors(result.errors);
          return setMessage({
            title,
            failure: "Not saved. Correct the fields marked below.",
          });
        }
        if (result.status === "error") {
          return setMessage({ title, failure: result.message });
        }
        setSaved({ version: result.version, values: result.values });
        // Keep anything typed while the save was running.
        setEdits((latest) => {
          const rest = { ...latest };
          for (const key of keys) {
            if (rest[key] === submitted[key]) delete rest[key];
          }
          return rest;
        });
        if (result.status === "saved") toast.success("Saved.");
        else toast.info("No changes to save.");
      });
    });
  }

  function generate() {
    if (busy) return;
    setGenerateFailure(undefined);
    startGenerating(async () => {
      let result;
      try {
        result = await generateProposal({ id, version: saved.version });
      } catch {
        setGenerateFailure(
          "Could not reach the server, so generation is not confirmed. Reload the page to check.",
        );
        return;
      }
      if (result.status === "error") return setGenerateFailure(result.message);
      const { version } = result;
      startGenerating(() => {
        setSaved((previous) => ({ ...previous, version }));
        toast.success("Proposal generated.");
      });
    });
  }

  function fieldCard(group: FieldGroup) {
    const { title, note, keys } = group;
    const changed = keys.some((key) => edits[key] !== undefined);
    return (
      <Card key={title} className="min-w-0">
        <CardContent className="flex flex-col gap-3">
          <h3 className="font-semibold">{title}</h3>
          {note && <p className="text-muted-foreground">{note}</p>}
          {keys.map((key) => {
            const field = intakeFields.find((f) => f.key === key)!;
            const shared = {
              id: `${uid}-${key}`,
              name: key,
              label: field.label,
              value: values[key],
              error: errors[key],
              readOnly: generating,
              hint: "hint" in field ? field.hint : undefined,
            };
            return field.kind === "multiline" ? (
              <TextareaField
                key={key}
                {...shared}
                onChange={(e) => change(key, e.target.value)}
              />
            ) : (
              <InputField
                key={key}
                {...shared}
                type={field.kind}
                autoComplete="off"
                onChange={(e) => change(key, e.target.value)}
              />
            );
          })}
          <div className="flex flex-wrap justify-end gap-2">
            {changed && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => discard(keys)}
                disabled={busy}
              >
                Discard edit
              </Button>
            )}
            <Button
              type="button"
              onClick={() => save(group)}
              disabled={busy || !changed}
            >
              {pending && savingGroup === title ? "Saving…" : "Save section"}
            </Button>
          </div>
          {message?.title === title && (
            <Alert variant="destructive">{message.failure}</Alert>
          )}
        </CardContent>
      </Card>
    );
  }

  const generateBlocked =
    dirty || unsavedSections
      ? "Save or discard your edits before generating."
      : missing.length > 0
        ? `Fill in and save first: ${missing.map((field) => field.label).join(", ")}.`
        : undefined;

  return (
    <ProposalEditing
      value={{
        id,
        version: saved.version,
        editable,
        formDirty: dirty,
        formBusy: pending || generating,
        fieldsMissing: missing.length > 0,
        advance: (version) =>
          setSaved((previous) => ({ ...previous, version })),
        drafts,
        setDrafts,
        working,
        setWorking,
      }}
    >
      <PageHeader
        title={saved.values.company_name || "Proposal"}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
            <Link href={`/log/${id}`} className={buttonVariants({ variant: "ghost" })}>
              View history
            </Link>
            {/* The PDF shows what is saved, so it waits for edits and running work. */}
            {dirty || unsavedSections || busy ? (
              <Button type="button" variant="outline" disabled>
                Preview PDF
              </Button>
            ) : (
              <Link
                href={`/proposals/${id}/pdf`}
                target="_blank"
                prefetch={false}
                className={buttonVariants({ variant: "outline" })}
              >
                Preview PDF
              </Link>
            )}
            {editingNow ? (
              <Button type="button" disabled={busy} onClick={() => edit(false)}>
                Done editing
              </Button>
            ) : (
              // An admin reviewing has "Make changes" under the proposal instead.
              editable &&
              !(isAdmin && status === "pending_approval") && (
                <Button type="button" variant="outline" onClick={() => edit(true)}>
                  Edit proposal
                </Button>
              )
            )}
          </div>
        }
      />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 py-4">
        {props.unquoted.length > 0 && (
          <Alert variant="destructive">
            Check these amounts. They are in the generated text but not in the
            estimated pricing: {props.unquoted.join(", ")}
          </Alert>
        )}

        {editingNow ? (
          <>
            {status === "pending_approval" && !isAdmin && (
              <p className="text-muted-foreground">
                Saving a change sends this back to draft, and it will need
                submitting again.
              </p>
            )}
            {props.gaps.length > 0 && (
              <Card>
                <CardContent className="flex flex-col gap-2">
                  <h2 className="font-medium">Gaps to fill</h2>
                  <ul className="list-disc pl-5">
                    {props.gaps.map((gap, index) => (
                      <li key={index}>
                        <span className="font-medium">{gap.section}:</span>{" "}
                        {gap.question}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            {before.map(fieldCard)}
            <SectionEditor content={props.content} />
            {after.map(fieldCard)}
            <div className="flex flex-col items-end gap-2">
              <Button
                ref={generateButton}
                type="button"
                variant="outline"
                onClick={generate}
                disabled={busy || generateBlocked !== undefined}
              >
                {generating ? "Generating…" : "Generate again"}
              </Button>
              <p role="status" className="text-right text-muted-foreground">
                {generateBlocked ??
                  "Replaces all the written text. Earlier versions stay in the history."}
              </p>
              {generateFailure && (
                <Alert variant="destructive">{generateFailure}</Alert>
              )}
            </div>
            {props.source}
          </>
        ) : (
          <>
            {!editable && (
              <p className="text-muted-foreground">
                This proposal is {state.label.toLowerCase()}, so it can no longer
                be changed.
              </p>
            )}
            {editable && props.gaps.length > 0 && (
              <p className="text-muted-foreground">
                {props.gaps.length === 1
                  ? "1 gap is still to be filled."
                  : `${props.gaps.length} gaps are still to be filled.`}{" "}
                Edit the proposal to see what is missing.
              </p>
            )}
            {props.preview}
            <ReviewPanel {...props.review} onMakeChanges={() => edit(true)} />
          </>
        )}
      </div>

      <AiWorkingDialog
        open={generating}
        variant="writing"
        title="Writing your proposal"
        detail={values.company_name.trim() || undefined}
        lines={[
          "Drafting the needs summary",
          "Shaping the project scope",
          "Outlining the recommended approach",
          "Listing the deliverables",
        ]}
        finalFocus={() => generateButton.current}
      />
    </ProposalEditing>
  );
}
