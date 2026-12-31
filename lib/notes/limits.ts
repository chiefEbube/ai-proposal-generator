// Limits on meeting notes. Used by the browser and the server.

/** PLAN.md section 7. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Notes go to Claude on every generation, and are never cut short. */
export const MAX_NOTES_CHARS = 100_000;
export const FILE_TYPES = [".txt", ".md", ".pdf", ".docx"] as const;
