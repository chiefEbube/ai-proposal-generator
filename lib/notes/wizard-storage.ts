import type { IntakeInput } from "@/lib/intake";
import type { Suggestions } from "@/lib/notes/suggestions";
import type { WizardStep } from "@/lib/notes/wizard";

const DATABASE = "koya-proposal-wizard";
const FILES = "files";
const VERSION = 2;
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export type PersistedWizard = {
  userId: string;
  step: WizardStep;
  proposalId: string | null;
  proposalVersion: number;
  suggestions?: Suggestions;
  cached?: { revision: number; id: string; version: number; suggestions: Suggestions };
  notesRevision: number;
  notesText: string;
  file: File | null;
  values: IntakeInput;
  updatedAt: number;
};

type StoredFile = { userId: string; file: File };

let opening: Promise<IDBDatabase> | undefined;

function database() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(FILES)) {
          request.result.createObjectStore(FILES, { keyPath: "userId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return opening;
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const storageKey = (userId: string) => `proposal-wizard:${userId}`;

export async function loadWizard(userId: string): Promise<PersistedWizard | null> {
  try {
    const raw = sessionStorage.getItem(storageKey(userId));
    if (!raw) {
      await saveWizardFile(userId, null);
      return null;
    }
    const draft = JSON.parse(raw) as Omit<PersistedWizard, "file">;
    if (draft.userId !== userId || Date.now() - draft.updatedAt > MAX_AGE) {
      await clearWizard(userId);
      return null;
    }
    let stored: StoredFile | undefined;
    try {
      const db = await database();
      const transaction = db.transaction(FILES, "readonly");
      stored = await requestResult(transaction.objectStore(FILES).get(userId)) as StoredFile | undefined;
    } catch {
      stored = undefined;
    }
    return { ...draft, file: stored?.file ?? null };
  } catch {
    return null;
  }
}

export async function saveWizard(draft: PersistedWizard) {
  try {
    const metadata: Omit<PersistedWizard, "file"> = {
      userId: draft.userId,
      step: draft.step,
      proposalId: draft.proposalId,
      proposalVersion: draft.proposalVersion,
      suggestions: draft.suggestions,
      cached: draft.cached,
      notesRevision: draft.notesRevision,
      notesText: draft.notesText,
      values: draft.values,
      updatedAt: draft.updatedAt,
    };
    sessionStorage.setItem(storageKey(draft.userId), JSON.stringify({ ...metadata, updatedAt: Date.now() }));
  } catch {
    // Persistence is best effort; server saves remain authoritative.
  }
}

export async function saveWizardFile(userId: string, file: File | null) {
  try {
    const db = await database();
    const transaction = db.transaction(FILES, "readwrite");
    if (file) transaction.objectStore(FILES).put({ userId, file } satisfies StoredFile);
    else transaction.objectStore(FILES).delete(userId);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } catch {
    // The rest of the wizard state still survives in session storage.
  }
}

export async function clearWizard(userId: string) {
  try {
    sessionStorage.removeItem(storageKey(userId));
    await saveWizardFile(userId, null);
  } catch {
    // A stale local copy can be discarded by the age check on the next visit.
  }
}
