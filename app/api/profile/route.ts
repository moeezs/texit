import { eq } from "drizzle-orm";
import { requireAuthenticatedUser } from "@/lib/auth";
import { readJson } from "@/lib/read-json";
import { getDb } from "@/lib/db";
import { user as users } from "@/lib/db/schema";
import { countAiRequestsThisMonth } from "@/lib/usage";

export async function GET() {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  return Response.json({
    profile: {
      id: user.id,
      email: user.email,
      full_name: user.name,
      avatar_url: user.image ?? null,
      created_at: user.createdAt.toISOString(),
    },
    aiRequestsCount: await countAiRequestsThisMonth(user.id),
  });
}

export async function PATCH(request: Request) {
  const { error, user } = await requireAuthenticatedUser();
  if (error) return error;

  const body = await readJson(request);
  const fullName = body?.full_name;
  if (typeof fullName !== "string" || fullName.length > 200) {
    return Response.json({ error: "Invalid full name" }, { status: 400 });
  }

  await getDb()
    .update(users)
    .set({ name: fullName.trim(), updatedAt: new Date() })
    .where(eq(users.id, user.id));

  return Response.json({ success: true });
}
