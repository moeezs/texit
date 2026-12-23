// Shared by the browser and the server.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_ATTACHMENTS = 3;
export const ACCEPTED_FILES =
  "image/png,image/jpeg,image/webp,application/pdf,.txt,.tex,.bib,.md,.csv";

const BINARY_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
];

/** The type to store and send to Gemini, or null if the file isn't supported. */
export function resolveMimeType(name: string, type: string) {
  if (BINARY_TYPES.includes(type)) return type;
  return /\.(txt|tex|bib|md|csv)$/i.test(name) ? "text/plain" : null;
}
