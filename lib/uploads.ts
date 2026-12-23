// Shared by the browser and the server.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_ATTACHMENTS = 3;
// PDFs are turned into images in the browser, so the server never sees them.
export const ACCEPTED_FILES =
  "image/png,image/jpeg,image/webp,application/pdf,.txt,.tex,.bib,.md,.csv";

/** The type to store the file as, or null if it isn't supported. */
export function resolveMimeType(name: string, type: string) {
  if (["image/png", "image/jpeg", "image/webp"].includes(type)) return type;
  return /\.(txt|tex|bib|md|csv)$/i.test(name) ? "text/plain" : null;
}
