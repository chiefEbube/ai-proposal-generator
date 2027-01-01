import { FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { Source } from "@/lib/proposals";

export function SourceCard({ source }: { source: Source }) {
  return (
    <Card className="min-w-0 wrap-anywhere">
      <CardContent className="flex items-center gap-3">
        <FileText aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="font-medium">Meeting notes attached</p>
          <p className="truncate text-muted-foreground">{source.fileName ?? "Pasted notes"}</p>
        </div>
      </CardContent>
    </Card>
  );
}
