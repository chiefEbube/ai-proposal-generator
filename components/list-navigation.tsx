"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

type ListNavigation = {
  pending: boolean;
  navigate: (href: string) => void;
};

const ListNavigationContext = createContext<ListNavigation | null>(null);

export function ListNavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function navigate(href: string) {
    startTransition(() => router.push(href));
  }

  return (
    <ListNavigationContext.Provider value={{ pending, navigate }}>
      {children}
    </ListNavigationContext.Provider>
  );
}

export function useListNavigation() {
  const navigation = useContext(ListNavigationContext);
  if (!navigation) throw new Error("List controls need a ListNavigationProvider.");
  return navigation;
}

export function ListResults({
  children,
  label = "Loading proposals…",
}: {
  children: ReactNode;
  label?: string;
}) {
  const { pending } = useListNavigation();

  return (
    <div className="relative" aria-busy={pending}>
      {children}
      {pending && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-background/75 backdrop-blur-[1px]">
          <p role="status" className="flex items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm font-medium shadow-sm">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            {label}
          </p>
        </div>
      )}
    </div>
  );
}
