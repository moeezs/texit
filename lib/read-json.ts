/** Reads a JSON object from a request, or null if there isn't a valid one. */
export async function readJson(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object"
    ? (body as Record<string, unknown>)
    : null;
}
