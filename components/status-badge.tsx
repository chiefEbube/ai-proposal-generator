import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";

export type BadgeTone = "neutral" | "accent" | "solid" | "danger";

const tones = {
  neutral: { variant: "outline", className: "border-input text-muted-foreground" },
  accent: { variant: "secondary", className: "" },
  solid: { variant: "default", className: "" },
  danger: { variant: "destructive", className: "" },
} as const;

export function StatusBadge({
  tone = "neutral",
  ...props
}: Omit<ComponentProps<"span">, "className"> & { tone?: BadgeTone }) {
  const { variant, className } = tones[tone];
  return <Badge variant={variant} className={className} {...props} />;
}
