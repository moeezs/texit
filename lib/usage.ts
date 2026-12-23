import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { chatMessages } from "@/lib/db/schema";

export const MONTHLY_AI_LIMIT = 10;

export async function countAiRequestsThisMonth(userId: string) {
  const today = new Date();
  const startOfMonth = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)
  ).toISOString();

  const [row] = await getDb()
    .select({ value: count() })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.userId, userId),
        eq(chatMessages.role, "user"),
        gte(chatMessages.createdAt, startOfMonth)
      )
    );
  return row.value;
}
