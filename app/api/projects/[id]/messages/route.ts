import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { AiError, generateLatexReply, type ChatTurn } from "@/lib/ai";
import { toOpenDocument, type OpenDocument } from "@/lib/assistant/context";
import { requireAuthenticatedUser } from "@/lib/auth";
import { readJson } from "@/lib/read-json";
import { getDb } from "@/lib/db";
import {
  chatMessages,
  chatThreads,
  projectAssets,
  projects,
} from "@/lib/db/schema";
import { getOwnedProject, listMessages, toMessage } from "@/lib/projects";
import { MAX_ATTACHMENTS } from "@/lib/uploads";
import { MONTHLY_AI_LIMIT } from "@/lib/limits";
import { countAiRequestsThisMonth } from "@/lib/usage";

type Context = RouteContext<"/api/projects/[id]/messages">;

const MAX_PROMPT_CHARS = 12_000;
const HISTORY_LENGTH = 10;

const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

function findThread(ownerId: string, projectId: string, threadId: string) {
  return getDb().query.chatThreads.findFirst({
    columns: { id: true },
    where: and(
      eq(chatThreads.id, threadId),
      eq(chatThreads.projectId, projectId),
      eq(chatThreads.ownerId, ownerId)
    ),
  });
}

async function askAi(
  threadId: string,
  userMessageId: string,
  content: string,
  assets: (typeof projectAssets.$inferSelect)[],
  document: OpenDocument | null
) {
  const bucket = getCloudflareContext().env.ASSETS_BUCKET;

  const [recent, files] = await Promise.all([
    getDb()
      .select({ role: chatMessages.role, content: chatMessages.content })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.threadId, threadId),
          ne(chatMessages.id, userMessageId)
        )
      )
      .orderBy(desc(chatMessages.createdAt), desc(sql`rowid`))
      .limit(HISTORY_LENGTH),
    Promise.all(
      assets.map(async (asset) => {
        const object = await bucket.get(asset.storagePath);
        if (!object) throw new Error(`Missing file ${asset.id}`);
        return { asset, data: Buffer.from(await object.arrayBuffer()) };
      })
    ),
  ]);

  const images: string[] = [];
  let prompt = content || "Turn the attached files into LaTeX.";
  for (const { asset, data } of files) {
    if (asset.mimeType.startsWith("image/")) {
      images.push(`data:${asset.mimeType};base64,${data.toString("base64")}`);
    } else {
      prompt += `\n\nAttached file "${asset.originalFilename}":\n${data.toString("utf8")}`;
    }
  }

  const history = recent.reverse().map(
    (message): ChatTurn => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content,
    })
  );
  return generateLatexReply({ history, prompt, images, document });
}

export async function POST(request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const body = await readJson(request);
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  const attachmentIds: string[] = Array.isArray(body?.attachmentIds)
    ? body.attachmentIds.filter((id: unknown) => typeof id === "string")
    : [];

  if (!content && attachmentIds.length === 0) {
    return fail("A message or attachment is required", 400);
  }
  if (content.length > MAX_PROMPT_CHARS) {
    return fail("This message is too long.", 413);
  }
  if (attachmentIds.length > MAX_ATTACHMENTS) {
    return fail(`You can attach up to ${MAX_ATTACHMENTS} files.`, 400);
  }

  const { id } = await context.params;
  const project = await getOwnedProject(user.id, id);
  if (!project) return fail("Project not found", 404);

  if ((await countAiRequestsThisMonth(user.id)) >= MONTHLY_AI_LIMIT) {
    return fail(
      `Rate limit exceeded. Free accounts are currently limited to ${MONTHLY_AI_LIMIT} AI requests.`,
      429
    );
  }

  const db = getDb();
  const assets = attachmentIds.length
    ? await db
        .select()
        .from(projectAssets)
        .where(
          and(
            inArray(projectAssets.id, attachmentIds),
            eq(projectAssets.projectId, project.id),
            eq(projectAssets.ownerId, user.id)
          )
        )
    : [];

  const existingThread =
    typeof body?.threadId === "string" && body.threadId !== "new"
      ? await findThread(user.id, project.id, body.threadId)
      : undefined;
  const threadId =
    existingThread?.id ??
    (
      await db
        .insert(chatThreads)
        .values({ projectId: project.id, ownerId: user.id })
        .returning({ id: chatThreads.id })
    )[0].id;

  const [userMessage] = await db
    .insert(chatMessages)
    .values({
      threadId,
      projectId: project.id,
      userId: user.id,
      role: "user",
      content: content || "Uploaded attachments",
      metadata: {
        attachments: assets.map((asset) => ({
          id: asset.id,
          name: asset.originalFilename,
          type: asset.mimeType,
        })),
      },
    })
    .returning();

  // From the editor, not the database, so it includes unsaved changes.
  const document = toOpenDocument(body?.document);
  let reply: string;
  let cutOff: boolean;
  try {
    ({ reply, cutOff } = await askAi(
      threadId,
      userMessage.id,
      content,
      assets,
      document
    ));
  } catch (err) {
    console.error("AI reply failed:", err);
    // Undo the message, so a failed request doesn't use up the user's limit.
    // The editor puts the text and files back for another try.
    await (existingThread
      ? db.delete(chatMessages).where(eq(chatMessages.id, userMessage.id))
      : db.delete(chatThreads).where(eq(chatThreads.id, threadId)));
    return fail(
      err instanceof AiError
        ? err.message
        : "Sorry, I couldn't generate a response just now. Please try again in a moment.",
      503
    );
  }

  // What the reply's code should replace. Not kept when the code is cut off,
  // because that would lose the rest of the selection.
  const replaces =
    document && !cutOff ? document.source.slice(document.from, document.to) : "";

  const timestamp = new Date().toISOString();
  const [[assistantMessage]] = await db.batch([
    db
      .insert(chatMessages)
      .values({
        threadId,
        projectId: project.id,
        userId: user.id,
        role: "assistant",
        content: reply,
        metadata: {
          generatedFromMessageId: userMessage.id,
          ...(replaces.trim() && { replaces }),
        },
      })
      .returning(),
    db
      .update(chatThreads)
      .set({ updatedAt: timestamp })
      .where(eq(chatThreads.id, threadId)),
    db
      .update(projects)
      .set({ updatedAt: timestamp })
      .where(eq(projects.id, project.id)),
  ]);

  return Response.json({
    threadId,
    messages: [toMessage(userMessage), toMessage(assistantMessage)],
  });
}

export async function GET(request: Request, context: Context) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const threadId = new URL(request.url).searchParams.get("threadId");
  if (!threadId) return fail("threadId required", 400);

  const { id } = await context.params;
  const thread = await findThread(user.id, id, threadId);
  if (!thread) return fail("Chat not found", 404);

  return Response.json({ messages: await listMessages(thread.id, user.id) });
}
