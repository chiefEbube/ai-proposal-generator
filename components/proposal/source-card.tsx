import { Card } from "@/components/ui/card";
import type { Source } from "@/lib/proposals";

export function SourceCard({ source }: { source: Source }) {
  return (
    <Card className="min-w-0 p-4 wrap-anywhere">
      <details>
        <summary className="cursor-pointer font-medium">
          Meeting notes ({source.fileName ?? "pasted"})
        </summary>
        <p className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap">
          {source.text}
        </p>
      </details>
    </Card>
  );
}
