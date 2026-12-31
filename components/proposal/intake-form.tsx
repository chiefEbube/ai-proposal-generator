"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useLayoutEffect,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { generateProposal, saveIntake } from "@/app/(app)/proposals/actions";
import {
  ProposalEditing,
  type Drafts,
  type Working,
} from "@/components/proposal/proposal-editing";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, TextareaField } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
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
  /** Approval and delivery, shown above the form. */
  review?: ReactNode;
  /** The notes and the generated proposal, shown below the form. */
  children?: ReactNode;
};

const same = (a: IntakeInput, b: IntakeInput) =>
  intakeFields.every(({ key }) => a[key] === b[key]);

export function IntakeForm(props: Props) {
  const { id, status, isAdmin } = props;
  const router = useRouter();
  // Hidden pages stay in the document, so ids must not repeat between them.
  const uid = useId();
  const formId = `${uid}-intake`;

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
  const [notice, setNotice] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [generating, startGenerating] = useTransition();
  const [generateFailure, setGenerateFailure] = useState<string>();
  // Held here so this form and the section editor share one version.
  const [drafts, setDrafts] = useState<Drafts>({});
  const [working, setWorking] = useState<Working>(null);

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
      setNotice(undefined);
      setFailure(undefined);
      setGenerateFailure(undefined);
    },
    [],
  );

  const editable = isEditable(status);
  const missing = missingForGeneration(values);

  function change(key: IntakeKey, value: string) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
    setNotice(undefined);
  }

  function showErrors(found: IntakeErrors) {
    setErrors(found);
    setFailure("Not saved. Correct the fields marked below.");
    const first = intakeFields.find(({ key }) => found[key]);
    if (first) document.getElementById(`${uid}-${first.key}`)?.focus();
  }

  function submit(event: FormEvent) {
    // Not a form action: React would reset the fields after it.
    event.preventDefault();
    if (pending || generating || working) return;
    setFailure(undefined);
    setNotice(undefined);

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
      setNotice(result.status === "saved" ? "Saved." : "No changes to save.");
    });
  }

  function generate() {
    if (!id || pending || generating || working) return;
    setGenerateFailure(undefined);
    setNotice(undefined);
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
      // The fields did not change, only the version.
      const { version } = result;
      setSaved((previous) => ({ ...previous, version }));
      setNotice("Proposal generated.");
    });
  }

  const blocked = dirty
    ? "Save your changes before generating."
    : missing.length > 0
      ? "Fill in and save the fields listed above first."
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
      <PageHeader
        title={id ? saved.values.company_name || "Proposal" : "New proposal"}
        action={
          <div className="flex flex-wrap items-center gap-3">
            {id && <Badge tone={state.tone}>{state.label}</Badge>}
            {editable && (
              <>
                <p role="status" className="text-muted">
                  {dirty
                    ? "Unsaved changes"
                    : unsavedSections
                      ? "Unsaved section edits"
                      : notice}
                </p>
                {id &&
                  props.hasContent &&
                  (previewBlocked ? (
                    <Button type="button" variant="secondary" disabled>
                      Preview PDF
                    </Button>
                  ) : (
                    <ButtonLink
                      href={`/proposals/${id}/pdf`}
                      target="_blank"
                      prefetch={false}
                      variant="secondary"
                    >
                      Preview PDF
                    </ButtonLink>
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

      {failure && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {failure}
        </p>
      )}

      {!editable && (
        <Card className="p-4">
          This proposal is {state.label.toLowerCase()}, so its details can no
          longer be changed.
        </Card>
      )}
      {status === "pending_approval" && (
        <Card className="p-4">
          {isAdmin
            ? "Under review. Your changes keep it in the approval queue."
            : "Waiting for approval. Saving a change or generating again sends it back to draft, and it will need submitting again."}
        </Card>
      )}

      {props.review && (
        <ProposalEditing value={editing}>{props.review}</ProposalEditing>
      )}

      {editable && props.suggestions !== undefined && (
        <Card className="p-4">
          {props.suggestions === null
            ? "Your notes were saved, but the form could not be pre-filled from them. Fill it in yourself."
            : intakeFields.some(({ key }) => toReview(key))
              ? "Fields marked Review were filled from your notes and are not saved yet. Check each one, then save."
              : "No fields from your notes are waiting for review."}
        </Card>
      )}

      {editable && (
        <Card className="flex flex-col gap-2 p-4" aria-live="polite">
          {missing.length === 0 ? (
            <p className="font-medium">
              All the fields needed to generate are filled in.
            </p>
          ) : (
            <>
              <h2 className="font-medium">Needed before generating</h2>
              <ul className="flex flex-wrap gap-2">
                {missing.map((field) => (
                  <li key={field.key}>
                    <a
                      href={`#${uid}-${field.key}`}
                      className="text-accent underline"
                    >
                      {field.label}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-muted">
                You can save a draft without them.
              </p>
            </>
          )}
        </Card>
      )}

      {editable && id && (
        <Card className="flex flex-col items-start gap-2 p-4">
          <Button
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
          <p role="status" className="text-muted">
            {generating
              ? "Writing the proposal. This can take a minute or two."
              : (blocked ??
                (props.hasContent
                  ? "Replaces the generated text below. Earlier versions stay in the history."
                  : ""))}
          </p>
          {generateFailure && (
            <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
              {generateFailure}
            </p>
          )}
        </Card>
      )}

      <form
        id={formId}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        {groups.map((group) => (
          <Card key={group.title} className="p-4">
            <fieldset className="grid min-w-0 gap-4 md:grid-cols-2">
              <legend className="float-left col-span-full text-base font-semibold">
                {group.title}
              </legend>
              {group.keys.map((key) => {
                const field = intakeFields.find((f) => f.key === key)!;
                const needed = editable && missing.includes(field);
              const suggested = toReview(key);
                const shared = {
                  id: `${uid}-${key}`,
                  name: key,
                  label: field.label,
                  value: values[key],
                  error: errors[key],
                  readOnly: !editable || generating,
                  hint: suggested ? (
                    <>
                      <Badge tone="accent">Review</Badge> From your notes: “
                      {suggested.passage}”
                    </>
                  ) : needed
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
                  <Field
                    key={key}
                    {...shared}
                    type={field.kind}
                    autoComplete="off"
                    onChange={(e) => change(key, e.target.value)}
                  />
                );
              })}
            </fieldset>
          </Card>
        ))}
      </form>

      <ProposalEditing value={editing}>
        {props.children}
      </ProposalEditing>

      <div>
        <ButtonLink href="/proposals" variant="ghost">
          Back to proposals
        </ButtonLink>
      </div>
    </>
  );
}
