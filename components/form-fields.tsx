import type { ComponentProps, ReactNode } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type FieldProps = {
  label: ReactNode;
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
    <Field className="gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {/* Not an alert each: the form announces the failure once. */}
      {error && (
        <FieldError id={`${id}-error`} role={undefined}>
          {error}
        </FieldError>
      )}
    </Field>
  );
}

export function InputField({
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

/** A native select, so a plain GET form still submits it. */
export function SelectField({
  label,
  name,
  id = name,
  error,
  hint,
  ...props
}: Omit<ComponentProps<"select">, "size"> & FieldProps) {
  return (
    <FieldFrame label={label} id={id} error={error} hint={hint}>
      {(aria) => (
        <NativeSelect name={name} className="w-full" {...props} {...aria} />
      )}
    </FieldFrame>
  );
}
