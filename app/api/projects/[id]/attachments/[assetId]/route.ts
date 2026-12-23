import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq } from "drizzle-orm";
import { requireAuthenticatedUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { projectAssets } from "@/lib/db/schema";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/projects/[id]/attachments/[assetId]">
) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const { id, assetId } = await context.params;
  const asset = await getDb().query.projectAssets.findFirst({
    where: and(
      eq(projectAssets.id, assetId),
      eq(projectAssets.projectId, id),
      eq(projectAssets.ownerId, user.id)
    ),
  });
  const object =
    asset &&
    (await getCloudflareContext().env.ASSETS_BUCKET.get(asset.storagePath));
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(await object.arrayBuffer(), {
    headers: {
      "Content-Type": asset.mimeType,
      "Cache-Control": "private, max-age=3600",
      // Uploads share the app's origin, so never let one run as a page.
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
