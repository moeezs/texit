import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { requireAuthenticatedUser } from "@/lib/auth";
import { readJson } from "@/lib/read-json";
import { getDb } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { SAMPLE_DOCUMENT, WELCOME_MESSAGE } from "@/lib/editor-defaults";
import {
  cleanTitle,
  createProject,
  MAX_LATEX_CHARS,
  toProject,
} from "@/lib/projects";

export async function GET() {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const rows = await getDb()
    .select({
      id: projects.id,
      title: projects.title,
      // Enough to fill the page thumbnail on the dashboard.
      snippet: sql<string>`substr(${projects.latexContent}, 1, 1500)`,
      updatedAt: projects.updatedAt,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(and(eq(projects.ownerId, user.id), isNull(projects.archivedAt)))
    .orderBy(desc(projects.updatedAt));

  return Response.json({ projects: rows });
}

export async function POST(request: Request) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const body = await readJson(request);
  const latexContent =
    typeof body?.latexContent === "string" ? body.latexContent : SAMPLE_DOCUMENT;
  if (latexContent.length > MAX_LATEX_CHARS) {
    return Response.json({ error: "This document is too large." }, { status: 413 });
  }

  const project = await createProject({
    ownerId: user.id,
    title: cleanTitle(body?.title) || "Untitled document",
    latexContent,
    welcome: WELCOME_MESSAGE,
    notes: "Initial project scaffold",
  });

  return Response.json({ project: toProject(project) });
}
