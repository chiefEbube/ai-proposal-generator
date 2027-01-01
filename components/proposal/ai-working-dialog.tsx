"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const LINE_MS = 3000;

type Variant = "reading" | "writing";

/**
 * Shown while Claude works. The server reports nothing until it finishes, so
 * this shows no progress and marks nothing as done. It cannot be dismissed,
 * because the request behind it cannot be cancelled.
 */
export function AiWorkingDialog({
  open,
  variant,
  title,
  detail,
  lines,
  finalFocus,
}: {
  open: boolean;
  variant: Variant;
  title: string;
  detail?: string;
  /** Kinds of work being done. They take turns, and repeat. */
  lines: string[];
  /** Where focus goes on close: the button that started the work is disabled
   * by then, so the dialog cannot remember it. */
  finalFocus: () => HTMLElement | null;
}) {
  return (
    // No onOpenChange: Escape and outside presses leave it open.
    <Dialog open={open} disablePointerDismissal>
      <DialogContent
        showCloseButton={false}
        finalFocus={() => finalFocus() ?? true}
        className="justify-items-center gap-3 px-6 py-8 text-center motion-reduce:animate-none"
      >
        <Artwork variant={variant} />
        <DialogTitle className="mt-2 text-lg leading-snug font-semibold motion-safe:animate-shimmer motion-safe:bg-[linear-gradient(110deg,var(--foreground)_40%,var(--primary)_50%,var(--foreground)_60%)] motion-safe:bg-[length:200%_100%] motion-safe:bg-clip-text motion-safe:text-transparent">
          {title}
        </DialogTitle>
        {detail && (
          <p className="max-w-full truncate rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            {detail}
          </p>
        )}
        <RotatingLine lines={lines} />
        <DialogDescription className="text-xs">
          This can take a minute or two. Keep this page open.
        </DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

/** Mounted only while the dialog is open, so it starts from the first line. */
function RotatingLine({ lines }: { lines: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setIndex((i) => i + 1), LINE_MS);
    return () => clearInterval(timer);
  }, []);

  const line = lines[index % lines.length];
  return (
    <p
      key={line}
      aria-hidden="true"
      className="min-h-5 motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2"
    >
      {line}…
    </p>
  );
}

const textLines = ["w-3/5", "w-full", "w-5/6", "w-full", "w-2/3", "w-4/5"];

/** A page being read (a beam passes over it) or written (its lines appear). */
function Artwork({ variant }: { variant: Variant }) {
  return (
    <div aria-hidden="true" className="relative flex h-36 w-40 items-center justify-center">
      <div className="absolute inset-4 rounded-full bg-primary/25 blur-2xl motion-safe:animate-pulse" />
      <div className="relative flex h-32 w-24 flex-col gap-2.5 overflow-hidden rounded-lg border border-border bg-card p-3 shadow-lg">
        {textLines.map((width, i) => (
          <span
            key={i}
            style={{ animationDelay: `${i * 0.25}s` }}
            className={cn(
              "h-1.5 shrink-0 origin-left rounded-full",
              i === 0 ? "bg-primary/60" : "bg-muted",
              width,
              variant === "writing" && "motion-safe:animate-write",
            )}
          />
        ))}
        {variant === "reading" && (
          <span className="absolute inset-x-0 top-0 h-10 border-b-2 border-primary bg-linear-to-b from-transparent to-primary/25 motion-safe:animate-scan motion-reduce:hidden" />
        )}
      </div>
      <Sparkles className="absolute top-1 right-3 size-6 text-primary motion-safe:animate-twinkle" />
      <Sparkles className="absolute bottom-3 left-4 size-4 text-primary/70 [animation-delay:0.8s] motion-safe:animate-twinkle" />
    </div>
  );
}
