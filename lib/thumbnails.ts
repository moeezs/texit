// Small pictures of each document's first page, for the dashboard. They stay
// in this browser, so they cost the server nothing.
const CACHE = "texit-thumbnails";
const WIDTH = 480;

const keyFor = (projectId: string) => `/thumbnails/${projectId}`;

export async function saveThumbnail(projectId: string, page: HTMLCanvasElement) {
  if (!("caches" in window) || !page.width) return;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = Math.round((page.height / page.width) * WIDTH);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.imageSmoothingQuality = "high";
  context.drawImage(page, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.8),
  );
  if (!blob) return;
  const cache = await caches.open(CACHE);
  await cache.put(keyFor(projectId), new Response(blob));
}

/** Object URLs of the thumbnails we have, by project. */
export async function loadThumbnails(projectIds: string[]) {
  const found: Record<string, string> = {};
  if (!("caches" in window)) return found;
  const cache = await caches.open(CACHE);
  await Promise.all(
    projectIds.map(async (id) => {
      const response = await cache.match(keyFor(id));
      if (response) found[id] = URL.createObjectURL(await response.blob());
    }),
  );
  return found;
}

/** They show what's in the documents, so they go when someone signs out. */
export async function clearThumbnails() {
  if ("caches" in window) await caches.delete(CACHE).catch(() => {});
}
