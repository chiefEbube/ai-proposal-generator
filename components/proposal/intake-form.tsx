"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useId,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { InputField, TextareaField } from "@/components/form-fields";
import { PageHeader } from "@/components/page-header";
import {
  generateProposal,
  saveIntake,
  type SaveResult,
} from "@/app/(app)/proposals/actions";
import { AiWorkingDialog } from "@/components/proposal/ai-working-dialog";
import {
  ProposalEditing,
  type Drafts,
  type Working,
} from "@/components/proposal/proposal-editing";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import {
  intakeFields,
  missingForGeneration,
  validateIntake,
  type IntakeErrors,
  type IntakeInput,
  type IntakeKey,
} from "@/lib/intake";
import { prefill, type Suggestions } from "@/lib/notes/suggestions";
import {
  isEditable,
  proposalStatuses,
  type ProposalStatus,
} from "@/lib/proposal-status";

const groups: { title: string; keys: IntakeKey[] }[] = [
  { title: "Client", keys: ["client_name", "client_email", "company_name"] },
  { title: "The call", keys: ["date_of_call", "salesperson_name"] },
  {
    title: "Proposal",
    keys: [
      "client_needs_summary",
      "project_scope",
      "goals_and_objectives",
      "recommended_services",
      "proposed_timeline",
      "estimated_pricing",
    ],
  },
];

type Props = {
  /** Null until the first save. */
  id: string | null;
  version: number;
  status: ProposalStatus;
  values: IntakeInput;
  isAdmin: boolean;
  hasContent?: boolean;
  /**
   * Values suggested by meeting notes and not yet reviewed. Null when the
   * pre-fill failed; left out when there is nothing to review.
   */
  suggestions?: Suggestions | null;
  /** Called after the first save creates the proposal. */
  onCreated?: () => void;
  /** Called after a wizard draft is saved or created. */
  onDraftStateChange?: (id: string, version: number, values: IntakeInput) => void;
  onValuesChange?: (values: IntakeInput) => void;
  onWizardComplete?: () => void;
  /** Return to meeting notes while keeping the intake fields mounted. */
  onPrevious?: () => void;
  /** Wizard header action state. */
  wizardFormId?: string;
  onWorkStateChange?: (state: { saving: boolean; generating: boolean; working: boolean }) => void;
  /** Approval and delivery, shown above the form. */
  review?: ReactNode;
  /** The notes and the generated proposal, shown below the form. */
  children?: ReactNode;
};

const same = (a: IntakeInput, b: IntakeInput) =>
  intakeFields.every(({ key }) => a[key] === b[key]);

export function IntakeForm(props: Props) {
  const { id, status, isAdmin } = props;
  const wizard = props.onPrevious !== undefined;
  const onWorkStateChange = props.onWorkStateChange;
  const router = useRouter();
  // Hidden pages stay in the document, so ids must not repeat between them.
  const uid = useId();
  const formId = props.wizardFormId ?? `${uid}-intake`;

  // What the database holds, as far as this form knows.
  const [saved, setSaved] = useState({
    version: props.version,
    values: props.values,
  });
  // Suggestions start as unsaved changes, so saving them is the review.
  const [values, setValues] = useState(() =>
    prefill(props.values, props.suggestions ?? {}),
  );
  const [errors, setErrors] = useState<IntakeErrors>({});
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [generating, startGenerating] = useTransition();
  const [generateFailure, setGenerateFailure] = useState<string>();
  const generateButton = useRef<HTMLButtonElement>(null);
  // A field the server refused, to focus once the loader has closed.
  const refusedField = useRef<string>(null);
  // Held here so this form and the section editor share one version.
  const [drafts, setDrafts] = useState<Drafts>({});
  const [working, setWorking] = useState<Working>(null);

  useEffect(() => {
    if (!props.suggestions) return;
    // Notes extraction is asynchronous; apply new suggestions only to fields
    // that are still empty so going back never replaces what the user typed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValues((previous) => prefill(previous, props.suggestions ?? {}));
  }, [props.suggestions]);

  useEffect(() => {
    onWorkStateChange?.({ saving: pending, generating, working: working !== null });
  }, [pending, generating, working, onWorkStateChange]);

  const dirty = !same(values, saved.values);

  // Someone else saved since. Take their version unless there is typing to lose;
  // then the next save is refused as stale.
  if (props.version > saved.version && !dirty) {
    setSaved({ version: props.version, values: props.values });
    setValues(props.values);
  }

  // Next keeps this page's state when you leave; old messages should not return.
  useLayoutEffect(
    () => () => {
      setFailure(undefined);
      setGenerateFailure(undefined);
    },
    [],
  );

  const editable = isEditable(status);
  const missing = missingForGeneration(values);

  function change(key: IntakeKey, value: string) {
    const next = { ...values, [key]: value };
    setValues(next);
    props.onValuesChange?.(next);
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  /** Marks the fields and returns the id of the first one. */
  function markErrors(found: IntakeErrors) {
    setErrors(found);
    setFailure("Not saved. Correct the fields marked below.");
    const first = intakeFields.find(({ key }) => found[key]);
    return first ? `${uid}-${first.key}` : null;
  }

  function showErrors(found: IntakeErrors) {
    const first = markErrors(found);
    if (first) document.getElementById(first)?.focus();
  }

  function submit(event: FormEvent) {
    // Not a form action: React would reset the fields after it.
    event.preventDefault();
    if (pending || generating || working) return;
    setFailure(undefined);

    const checked = validateIntake(values);
    if (!checked.ok) return showErrors(checked.errors);
    setErrors({});

    const submitted = values;
    startTransition(async () => {
      let result;
      try {
        result = await saveIntake({
          id,
          version: saved.version,
          values: submitted,
        });
      } catch {
        setFailure(
          "Could not reach the server, so the save is not confirmed. Check your connection and try again.",
        );
        return;
      }

      if (result.status === "invalid") return showErrors(result.errors);
      if (result.status === "error") return setFailure(result.message);

      if (result.status === "saved") toast.success("Saved.");
      else toast.info("No changes to save.");

      if (id === null) {
        // Leave the "new" form empty for next time.
        setValues(props.values);
        props.onCreated?.();
        router.push(`/proposals/${result.id}`);
        return;
      }
      setSaved({ version: result.version, values: result.values });
      // Keep anything typed while the save was running.
      setValues((latest) => (same(latest, submitted) ? result.values : latest));
      props.onDraftStateChange?.(result.id, result.version, result.values);
      if (wizard) {
        props.onWizardComplete?.();
        router.push(`/proposals/${result.id}`);
      }
    });
  }

  function generate() {
    if (pending || generating || working) return;
    setGenerateFailure(undefined);
    setFailure(undefined);
    refusedField.current = null;
    const saveFirst = wizard;
    // Checked before the loader opens, so the field can take focus.
    if (saveFirst) {
      const checked = validateIntake(values);
      if (!checked.ok) return showErrors(checked.errors);
      setErrors({});
    }
    startGenerating(async () => {
      let proposalId = id;
      let proposalVersion = saved.version;

      if (saveFirst) {
        const submitted = values;
        let savedDraft: SaveResult;
        try {
          savedDraft = await saveIntake({
            id: proposalId,
            version: saved.version,
            values: submitted,
          });
        } catch {
          setFailure(
            "Could not reach the server, so the save is not confirmed. Check your connection and try again.",
          );
          return;
        }

        if (savedDraft.status === "invalid") {
          refusedField.current = markErrors(savedDraft.errors);
          return;
        }
        if (savedDraft.status === "error") return setFailure(savedDraft.message);

        proposalId = savedDraft.id;
        proposalVersion = savedDraft.version;
        setSaved({ version: savedDraft.version, values: savedDraft.values });
        setValues(savedDraft.values);
        props.onDraftStateChange?.(savedDraft.id, savedDraft.version, savedDraft.values);
      }

      if (!proposalId) return;
      let result;
      try {
        result = await generateProposal({ id: proposalId, version: proposalVersion });
      } catch {
        setGenerateFailure(
          "Could not reach the server, so generation is not confirmed. Reload the page to check.",
        );
        return;
      }
      if (result.status === "error") return setGenerateFailure(result.message);
      // The fields did not change, only the version.
      const { version } = result;
      setSaved((previous) => ({ ...previous, version }));
      props.onDraftStateChange?.(proposalId, version, values);
      toast.success("Proposal generated.");
      if (wizard) {
        props.onWizardComplete?.();
        router.push(`/proposals/${proposalId}`);
      }
    });
  }

  const blocked = (dirty && !wizard)
    ? "Save your changes before generating."
    : missing.length > 0
      ? wizard
        ? "Complete the required fields before generating."
        : "Fill in and save the fields listed above first."
      : Object.keys(drafts).length > 0
        ? "Save or discard your section edits before generating."
        : undefined;
  const state = proposalStatuses[status];
  const unsavedSections = Object.keys(drafts).length > 0;
  // The PDF shows what is saved, so it waits for edits and running work.
  const previewBlocked =
    dirty || unsavedSections || pending || generating || working !== null;

  /** The suggestion still shown, unsaved and unchanged, in a field. */
  const toReview = (key: IntakeKey) => {
    const found = props.suggestions?.[key];
    return found && !saved.values[key] && values[key] === found.value
      ? found
      : undefined;
  };

  const editing = {
    id,
    version: saved.version,
    editable,
    formDirty: dirty,
    formBusy: pending || generating,
    fieldsMissing: missing.length > 0,
    advance: (version: number) =>
      setSaved((previous) => ({ ...previous, version })),
    drafts,
    setDrafts,
    working,
    setWorking,
  };

  return (
    <>
      {!props.onPrevious && (
        <PageHeader
          title={id ? saved.values.company_name || "Proposal" : "New proposal"}
          action={
          <div className="flex flex-wrap items-center gap-3">
            {id && <StatusBadge tone={state.tone}>{state.label}</StatusBadge>}
            {editable && (
              <>
                <p role="status" className="text-muted-foreground">
                  {dirty
                    ? "Unsaved changes"
                    : unsavedSections
                      ? "Unsaved section edits"
                      : ""}
                </p>
                {id &&
                  props.hasContent &&
                  (previewBlocked ? (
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
                  ))}
                <Button
                  type="submit"
                  form={formId}
                  disabled={pending || generating || working !== null}
                >
                  {pending
                    ? "Saving…"
                    : status === "draft"
                      ? "Save draft"
                      : "Save changes"}
                </Button>
              </>
            )}
          </div>
          }
        />
      )}

      <div className={wizard ? "flex flex-col gap-6" : undefined}>
      {failure && <Alert variant="destructive">{failure}</Alert>}

      {!editable && (
        <Card className={wizard ? "bg-muted/60 ring-border/60 py-0" : undefined}>
          <CardContent className={wizard ? "p-6" : undefined}>
            This proposal is {state.label.toLowerCase()}, so its details can no
            longer be changed.
          </CardContent>
        </Card>
      )}
      {status === "pending_approval" && (
        <Card className={wizard ? "bg-primary/5 ring-primary/15 py-0" : undefined}>
          <CardContent className={wizard ? "p-6" : undefined}>
            {isAdmin
              ? "Under review. Your changes keep it in the approval queue."
              : "Waiting for approval. Saving a change or generating again sends it back to draft, and it will need submitting again."}
          </CardContent>
        </Card>
      )}

      {props.review && (
        <ProposalEditing value={editing}>{props.review}</ProposalEditing>
      )}

      {editable && props.suggestions !== undefined && (
        <Card className={wizard ? "bg-muted/50 py-0" : undefined}>
          <CardContent className={wizard ? "p-6" : undefined}>
            {props.suggestions === null
              ? "Your notes were saved, but the form could not be pre-filled from them. Fill it in yourself."
              : intakeFields.some(({ key }) => toReview(key))
                ? "Some fields were filled from your notes and are not saved yet. Check them, then save."
                : "No fields from your notes are waiting for review."}
          </CardContent>
        </Card>
      )}

      {!wizard && editable && (
        <Card aria-live="polite">
          <CardContent className="flex flex-col gap-2">
            {missing.length === 0 ? (
              <p className="font-medium">All the fields needed to generate are filled in.</p>
            ) : (
              <>
                <h2 className="font-medium">Needed before generating</h2>
                <ul className="flex flex-wrap gap-2">
                  {missing.map((field) => (
                    <li key={field.key}>
                      <a href={`#${uid}-${field.key}`} className="text-primary underline">{field.label}</a>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground">You can save a draft without them.</p>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {editable && id && !props.onPrevious && (
        <Card>
          <CardContent className="flex flex-col items-start gap-2">
          <Button
            ref={generateButton}
            type="button"
            onClick={generate}
            disabled={
              pending || generating || working !== null || blocked !== undefined
            }
          >
            {generating
              ? "Generating…"
              : props.hasContent
                ? "Generate again"
                : "Generate proposal"}
          </Button>
          <p role="status" className="text-muted-foreground">
            {blocked ??
              (props.hasContent
                ? "Replaces the generated text below. Earlier versions stay in the history."
                : "")}
          </p>
          {generateFailure && (
            <Alert variant="destructive">{generateFailure}</Alert>
          )}
          </CardContent>
        </Card>
      )}

      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className={wizard ? "flex flex-col gap-6" : "flex flex-col gap-4"}
      >
        {groups.map((group) => (
          <Card key={group.title} className={wizard ? "py-0" : undefined}>
            <CardContent className={wizard ? "p-6" : undefined}>
            <FieldSet className={wizard ? "min-w-0 gap-5" : "min-w-0 gap-0"}>
              <FieldLegend className="font-semibold">{group.title}</FieldLegend>
              <div className={wizard ? "grid gap-5 md:grid-cols-2" : "grid gap-4 md:grid-cols-2"}>
              {group.keys.map((key) => {
                const field = intakeFields.find((f) => f.key === key)!;
                const needed = editable && missing.includes(field);
                const shared = {
                  id: `${uid}-${key}`,
                  name: key,
                  label: (
                    <>
                      {field.label}
                      {wizard && field.required && (
                        <span aria-hidden="true" className="text-destructive"> *</span>
                      )}
                    </>
                  ),
                  value: values[key],
                  error: errors[key],
                  "aria-required": wizard && field.required,
                  readOnly: !editable || generating,
                  hint: wizard
                    ? undefined
                    : needed
                      ? [("hint" in field && field.hint) || "", "Needed to generate."]
                          .filter(Boolean)
                          .join(" ")
                      : "hint" in field
                        ? field.hint
                        : undefined,
                };
                return field.kind === "multiline" ? (
                  <div key={key} className="col-span-full">
                    <TextareaField
                      {...shared}
                      onChange={(e) => change(key, e.target.value)}
                    />
                  </div>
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
              </div>
            </FieldSet>
            </CardContent>
          </Card>
        ))}
      </form>

      {props.onPrevious && (
        <footer className="flex flex-col gap-3 border-t border-border pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={pending || generating || working !== null}
              onClick={props.onPrevious}
            >
              Previous
            </Button>
            <div className="ml-auto flex flex-wrap justify-end gap-3">
              {editable && (id || wizard) && (
                <Button
                  ref={generateButton}
                  type="button"
                  onClick={generate}
                  disabled={pending || generating || working !== null || blocked !== undefined}
                >
                  {generating ? "Generating…" : props.hasContent ? "Generate again" : "Generate proposal"}
                </Button>
              )}
            </div>
          </div>
          {(generateFailure || ((id || wizard) && blocked)) && (
            <div className="flex flex-col gap-2">
              {generateFailure && <Alert variant="destructive">{generateFailure}</Alert>}
              {blocked && <p className="text-sm text-muted-foreground">{blocked}</p>}
            </div>
          )}
        </footer>
      )}

      <ProposalEditing value={editing}>
        {props.children}
      </ProposalEditing>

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
        finalFocus={() =>
          refusedField.current
            ? document.getElementById(refusedField.current)
            : generateButton.current
        }
      />

      <div>
        {!props.onPrevious && (
          <Link href="/proposals" className={buttonVariants({ variant: "ghost" })}>
            Back to proposals
          </Link>
        )}
      </div>
      </div>
    </>
  );
}
