"use client";

// What the intake form shares with the section editor shown inside it.
import {
  createContext,
  useContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { Draft, SectionKey } from "@/lib/proposal/sections";

/** Unsaved section text, with the stored text it started from. */
export type Drafts = Partial<Record<SectionKey, { base: Draft; values: Draft }>>;
export type Working = { section: SectionKey; action: "save" | "regenerate" } | null;

type Editing = {
  id: string | null;
  version: number;
  editable: boolean;
  formDirty: boolean;
  formBusy: boolean;
  fieldsMissing: boolean;
  /** Call after this page's own save, so the form does not look stale. */
  advance: (version: number) => void;
  drafts: Drafts;
  setDrafts: Dispatch<SetStateAction<Drafts>>;
  working: Working;
  setWorking: (working: Working) => void;
};

const Context = createContext<Editing | null>(null);

export function ProposalEditing({
  value,
  children,
}: {
  value: Editing;
  children: ReactNode;
}) {
  return <Context value={value}>{children}</Context>;
}

export function useProposalEditing() {
  const editing = useContext(Context);
  if (!editing) throw new Error("No proposal is being edited.");
  return editing;
}
