import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

// text-base stops iOS zooming into the field on focus.
const control =
  "w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted read-only:border-line read-only:bg-canvas aria-invalid:border-danger";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn("min-h-10", control, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn("min-h-24 py-2 field-sizing-content", control, className)}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("min-h-10", control, className)} {...props} />;
}

type FieldProps = {
  label: string;
  name: string;
  /** Must be unique on the page; defaults to the name. */
  id?: string;
  error?: string;
  hint?: ReactNode;
};

/** A label, a control, and the hint and error beside it. */
function FieldFrame({
  label,
  id,
  error,
  hint,
  children,
}: Omit<FieldProps, "name" | "id"> & {
  id: string;
  children: (aria: {
    id: string;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  name,
  id = name,
  error,
  hint,
  ...props
}: ComponentProps<"input"> & FieldProps) {
  return (
    <FieldFrame label={label} id={id} error={error} hint={hint}>
      {(aria) => <Input name={name} {...props} {...aria} />}
    </FieldFrame>
  );
}

export function TextareaField({
  label,
  name,
  id = name,
  error,
  hint,
  ...props
}: ComponentProps<"textarea"> & FieldProps) {
  return (
    <FieldFrame label={label} id={id} error={error} hint={hint}>
      {(aria) => <Textarea name={name} {...props} {...aria} />}
    </FieldFrame>
  );
}

export function SelectField({
  label,
  name,
  id = name,
  error,
  hint,
  ...props
}: ComponentProps<"select"> & FieldProps) {
  return (
    <FieldFrame label={label} id={id} error={error} hint={hint}>
      {(aria) => <Select name={name} {...props} {...aria} />}
    </FieldFrame>
  );
}
