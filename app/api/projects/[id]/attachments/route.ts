import { getCloudflareContext } from "@opennextjs/cloudflare";
import { requireAuthenticatedUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { projectAssets } from "@/lib/db/schema";
import { getOwnedProject } from "@/lib/projects";
import { MAX_FILE_BYTES, resolveMimeType } from "@/lib/uploads";

const sanitizeFileName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-100);

const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

export async function POST(
  request: Request,
  context: RouteContext<"/api/projects/[id]/attachments">
) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  // Refuse oversized uploads before reading them into memory.
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_FILE_BYTES + 10_000) {
    return fail("Files can be up to 4 MB each.", 413);
  }

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return fail("Project not found", 404);

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return fail("No file provided", 400);
  if (file.size > MAX_FILE_BYTES) {
    return fail("Files can be up to 4 MB each.", 413);
  }

  const mimeType = resolveMimeType(file.name, file.type);
  if (!mimeType) {
    return fail("Only PNG, JPEG, WebP, PDF and text files are supported.", 415);
  }

  const storagePath = `${user.id}/${project.id}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
  await getCloudflareContext().env.ASSETS_BUCKET.put(
    storagePath,
    await file.arrayBuffer(),
    { httpMetadata: { contentType: mimeType } }
  );

  const [asset] = await getDb()
    .insert(projectAssets)
    .values({
      ownerId: user.id,
      projectId: project.id,
      storagePath,
      originalFilename: file.name.slice(0, 255),
      mimeType,
      byteSize: file.size,
    })
    .returning();

  return Response.json({
    asset: {
      id: asset.id,
      fileName: asset.originalFilename,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
      createdAt: asset.createdAt,
    },
  });
}
