"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import {
  checkText,
  contentTypes,
  extractFile,
  fileType,
} from "@/lib/notes/extract";
import { MAX_FILE_BYTES } from "@/lib/notes/limits";
import { usableSuggestions } from "@/lib/notes/suggestions";
import type { Suggestions } from "@/lib/notes/suggestions";
import { extractIntake } from "@/lib/proposal/generate";
import { createAdminClient } from "@/lib/supabase/admin";

export type NotesResult =
  | { status: "created"; id: string; version: number; suggestions: Suggestions }
  | { status: "error"; message: string };

const BUCKET = "proposal-files";
const NOT_SAVED = "The notes were not saved and no proposal was created.";

const error = (message: string): NotesResult => ({ status: "error", message });

/**
 * Step 1 of a new proposal: keeps the notes, asks Claude what they state, and
 * creates a draft. The suggested values wait with the notes until reviewed.
 */
export async function createFromNotes(form: FormData): Promise<NotesResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();

  const pasted = form.get("text");
  const upload = form.get("file");
  const file = upload instanceof File && upload.name ? upload : null;
  const hasText = typeof pasted === "string" && pasted.trim() !== "";
  if (file && hasText) return error("Paste the notes or choose a file, not both.");
  if (!file && !hasText) return error("Paste some notes or choose a file.");

  // Log codes and ids only: the notes are client data.
  let saving = false;
  try {
    let bytes: Uint8Array | null = null;
    if (file) {
      // Checked before the file is read into memory.
      if (file.size > MAX_FILE_BYTES) return error("The file is larger than 4 MB.");
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    const notes = file
      ? await extractFile(file.name, bytes!)
      : checkText(pasted as string);
    if (!notes.ok) return error(notes.message);

    const reply = await extractIntake(notes.text);
    if (!reply.ok) return error(`Could not pre-fill from these notes. ${reply.message}`);
    const suggestions = usableSuggestions(reply.data, notes.text);

    const admin = createAdminClient();
    const storage = admin.storage.from(BUCKET);
    let path: string | null = null;
    if (file) {
      const type = fileType(file.name)!;
      // Not the file's own name, which may hold anything.
      path = `sources/${randomUUID()}${type}`;
      const { error: failure } = await storage.upload(path, bytes!, {
        contentType: contentTypes[type],
      });
      if (failure) {
        console.error("Storing a notes file failed", failure.message);
        return error(`The file could not be stored. ${NOT_SAVED}`);
      }
    }

    saving = true;
    const { data, error: failure } = await admin.rpc(
      "create_proposal_from_notes",
      {
        p_actor_id: user.id,
        p_fields: { salesperson_name: user.fullName },
        p_kind: file ? "file" : "pasted",
        p_extracted_text: notes.text,
        p_file_name: file?.name.slice(0, 200) ?? null,
        p_storage_path: path,
        p_suggestions: suggestions,
        p_detail: { request_id: reply.requestId },
      },
    );
    if (failure) {
      console.error("Saving notes failed", failure.code, failure.message);
      if (path) {
        const { error: removal } = await storage.remove([path]);
        if (removal) console.error("Removing an unused notes file failed", path);
      }
      return error(NOT_SAVED);
    }

    revalidatePath("/", "layout");
    return { status: "created", id: data.id, version: data.version, suggestions };
  } catch (thrown) {
    console.error("Saving notes failed", thrown instanceof Error ? thrown.message : "");
    // A save that threw may still have been applied, so its file is kept.
    return error(
      saving
        ? "Could not confirm that the proposal was created. Check the proposals list before trying again."
        : NOT_SAVED,
    );
  }
}
