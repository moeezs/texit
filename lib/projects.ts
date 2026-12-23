import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  chatMessages,
  chatThreads,
  projectRevisions,
  projects,
} from "@/lib/db/schema";

// D1 has no row-level security. Every query must be limited to the signed-in
// user, either by owner id or by calling getOwnedProject() first.

// D1 rejects rows over 2 MB, and a character can take up to 3 bytes.
export const MAX_LATEX_CHARS = 500_000;

export async function getOwnedProject(ownerId: string, projectId: string) {
  return getDb().query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.ownerId, ownerId)),
  });
}

/** Creates a project with its chat thread, first message and first revision. */
export async function createProject(options: {
  ownerId: string;
  title: string;
  latexContent: string;
  welcome: string;
  notes: string;
}) {
  const { ownerId, title, latexContent, welcome, notes } = options;
  const db = getDb();
  const projectId = crypto.randomUUID();
  const threadId = crypto.randomUUID();

  const [[project]] = await db.batch([
    db
      .insert(projects)
      .values({
        id: projectId,
        ownerId,
        title,
        latexContent,
        lastOpenedAt: new Date().toISOString(),
      })
      .returning(),
    db.insert(chatThreads).values({ id: threadId, projectId, ownerId }),
    db.insert(chatMessages).values({
      threadId,
      projectId,
      userId: ownerId,
      role: "assistant",
      content: welcome,
      metadata: { seeded: true },
    }),
    db.insert(projectRevisions).values({
      projectId,
      createdBy: ownerId,
      source: "system",
      latexContent,
      notes,
    }),
  ]);
  return project;
}

export const toProject = (project: typeof projects.$inferSelect) => ({
  id: project.id,
  title: project.title,
  latexContent: project.latexContent,
  updatedAt: project.updatedAt,
  createdAt: project.createdAt,
});

export const toMessage = (message: typeof chatMessages.$inferSelect) => ({
  id: message.id,
  role: message.role,
  content: message.content,
  createdAt: message.createdAt,
  metadata: message.metadata,
});

export const listMessages = (threadId: string, ownerId: string) =>
  getDb()
    .select({ message: chatMessages })
    .from(chatMessages)
    .innerJoin(chatThreads, eq(chatMessages.threadId, chatThreads.id))
    .where(and(eq(chatThreads.id, threadId), eq(chatThreads.ownerId, ownerId)))
    .orderBy(asc(chatMessages.createdAt), asc(sql`chat_messages.rowid`))
    .then((rows) => rows.map((row) => toMessage(row.message)));

export const cleanTitle = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 200) : "";
