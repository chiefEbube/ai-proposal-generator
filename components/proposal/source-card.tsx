"use client";

import { ChevronDownIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { Source } from "@/lib/proposals";

export function SourceCard({ source }: { source: Source }) {
  return (
    <Card className="min-w-0 wrap-anywhere">
      <CardContent>
        <Collapsible>
          <CollapsibleTrigger className="group/notes flex w-full items-center justify-between gap-3 text-left font-medium">
            Meeting notes ({source.fileName ?? "pasted"})
            <ChevronDownIcon
              aria-hidden
              className="size-4 shrink-0 group-data-panel-open/notes:rotate-180"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap">
              {source.text}
            </p>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
