import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, desc, eq, isNull } from "drizzle-orm";
import { requireAuthenticatedUser } from "@/lib/auth";
import { readJson } from "@/lib/read-json";
import { getDb } from "@/lib/db";
import {
  chatThreads,
  projectAssets,
  projectRevisions,
  projects,
} from "@/lib/db/schema";
import {
  cleanTitle,
  createProject,
  getOwnedProject,
  listMessages,
  MAX_LATEX_CHARS,
  toProject,
} from "@/lib/projects";

type Context = RouteContext<"/api/projects/[id]">;

const notFound = () =>
  Response.json({ error: "Project not found" }, { status: 404 });

export async function GET(_request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return notFound();

  const threads = await getDb()
    .select({
      id: chatThreads.id,
      title: chatThreads.title,
      updated_at: chatThreads.updatedAt,
      created_at: chatThreads.createdAt,
    })
    .from(chatThreads)
    .where(
      and(
        eq(chatThreads.projectId, project.id),
        eq(chatThreads.ownerId, user.id),
        isNull(chatThreads.archivedAt)
      )
    )
    .orderBy(desc(chatThreads.updatedAt));

  const threadId = threads[0]?.id ?? null;

  return Response.json({
    project: {
      ...toProject(project),
      threadId,
      threads,
      messages: threadId ? await listMessages(threadId, user.id) : [],
    },
  });
}

export async function PATCH(request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return notFound();

  const body = await readJson(request);
  const latexContent =
    typeof body?.latexContent === "string"
      ? body.latexContent
      : project.latexContent;
  if (latexContent.length > MAX_LATEX_CHARS) {
    return Response.json(
      { error: "This document is too large to save." },
      { status: 413 }
    );
  }

  const db = getDb();
  const update = db
    .update(projects)
    .set({ title: cleanTitle(body?.title) || project.title, latexContent })
    .where(and(eq(projects.id, project.id), eq(projects.ownerId, user.id)))
    .returning();

  const [updated] =
    latexContent === project.latexContent
      ? await update
      : (
          await db.batch([
            update,
            db.insert(projectRevisions).values({
              projectId: project.id,
              createdBy: user.id,
              source: "manual",
              latexContent,
            }),
          ])
        )[0];

  return Response.json({ project: toProject(updated) });
}

// Duplicate
export async function POST(_request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return notFound();

  const copy = await createProject({
    ownerId: user.id,
    title: `${project.title} Copy`,
    latexContent: project.latexContent,
    welcome:
      "I am ready to help you with your duplicated project! How can I assist you?",
    notes: "Duplicated project state",
  });

  return Response.json({ project: toProject(copy) });
}

export async function DELETE(_request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return notFound();

  const db = getDb();
  const assets = await db
    .select({ storagePath: projectAssets.storagePath })
    .from(projectAssets)
    .where(eq(projectAssets.projectId, project.id));

  // Threads, messages, revisions and asset rows go with it (cascade).
  await db
    .delete(projects)
    .where(and(eq(projects.id, project.id), eq(projects.ownerId, user.id)));

  // R2 deletes at most 1,000 objects per call.
  const bucket = getCloudflareContext().env.ASSETS_BUCKET;
  for (let i = 0; i < assets.length; i += 1000) {
    await bucket.delete(
      assets.slice(i, i + 1000).map((asset) => asset.storagePath)
    );
  }

  return Response.json({ success: true });
}
