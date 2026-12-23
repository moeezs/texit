const MAX_SIDE = 1600;

/** Shrinks large photos in the browser so uploads and AI requests stay small. */
export async function resizeImage(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file;

  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) return file;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, file.type, 0.85)
  );
  return blob ? new File([blob], file.name, { type: blob.type }) : file;
}
