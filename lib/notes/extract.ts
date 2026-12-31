// Plain text from pasted notes or an uploaded file.
import "server-only";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { FILE_TYPES, MAX_FILE_BYTES, MAX_NOTES_CHARS } from "@/lib/notes/limits";

const MAX_PDF_PAGES = 100;

export type FileType = (typeof FILE_TYPES)[number];
export type Extracted =
  | { ok: true; text: string }
  | { ok: false; message: string };

const reject = (message: string): Extracted => ({ ok: false, message });

export const contentTypes: Record<FileType, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const fileType = (name: string): FileType | undefined =>
  FILE_TYPES.find((type) => name.toLowerCase().endsWith(type));

/** Tidies text and applies the rules that pasted and file notes share. */
export function checkText(raw: string): Extracted {
  // Postgres rejects NUL characters.
  const text = raw.replace(/\r\n?/g, "\n").replaceAll("\0", "").trim();
  if (!text) return reject("No text was found in the notes.");
  if (text.length > MAX_NOTES_CHARS) {
    return reject(
      `The notes are longer than ${MAX_NOTES_CHARS.toLocaleString("en")} characters. Shorten them and try again.`,
    );
  }
  return { ok: true, text };
}

export async function extractFile(
  name: string,
  bytes: Uint8Array,
): Promise<Extracted> {
  const type = fileType(name);
  if (!type) return reject("Choose a .txt, .md, .pdf or .docx file.");
  if (bytes.length === 0) return reject("The file is empty.");
  if (bytes.length > MAX_FILE_BYTES) return reject("The file is larger than 4 MB.");

  if (type === ".pdf") return readPdf(bytes);
  if (type === ".docx") return readDocx(bytes);
  return readPlain(bytes);
}

const startsWith = (bytes: Uint8Array, signature: string) =>
  signature === String.fromCharCode(...bytes.subarray(0, signature.length));

function readPlain(bytes: Uint8Array): Extracted {
  // Windows editors may save UTF-16, which announces itself in two bytes.
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return reject("The file could not be read as text. Save it as UTF-8 and try again.");
  }
  // A NUL after decoding means this is not a text file at all.
  if (text.includes("\0")) return reject("The file is not a text file.");
  return checkText(text);
}

async function readPdf(bytes: Uint8Array): Promise<Extracted> {
  const unreadable = "The PDF could not be read. It may be damaged.";
  if (!startsWith(bytes, "%PDF-")) return reject(unreadable);
  try {
    // PDF.js takes ownership of the bytes it is given, so it gets a copy.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      if (pdf.numPages > MAX_PDF_PAGES) {
        return reject(`The PDF has more than ${MAX_PDF_PAGES} pages.`);
      }
      const { text } = await extractText(pdf, { mergePages: true });
      if (!text.trim()) {
        return reject(
          "No text was found in the PDF. If it is a scan, paste the notes instead.",
        );
      }
      return checkText(text);
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    return reject(
      error instanceof Error && error.name === "PasswordException"
        ? "The PDF is password-protected. Remove the password and try again."
        : unreadable,
    );
  }
}

async function readDocx(bytes: Uint8Array): Promise<Extracted> {
  const unreadable = "The Word document could not be read. It may be damaged.";
  if (!startsWith(bytes, "PK")) return reject(unreadable);
  try {
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return checkText(value);
  } catch {
    return reject(unreadable);
  }
}
