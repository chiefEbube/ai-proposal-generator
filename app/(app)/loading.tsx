import { ProposalListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <div className="pt-4">
      <ProposalListSkeleton />
    </div>
  );
}
