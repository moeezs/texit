// Puts the D1 database id into wrangler.jsonc during a Cloudflare build, so the
// real id never has to be committed.
import { readFileSync, writeFileSync } from "node:fs";

const PLACEHOLDER = "00000000-0000-0000-0000-000000000000";
const id = process.env.D1_DATABASE_ID?.trim() ?? "";

if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
  console.error("Set D1_DATABASE_ID to the database id in the build variables.");
  process.exit(1);
}

const config = readFileSync("wrangler.jsonc", "utf8");
writeFileSync("wrangler.jsonc", config.replace(PLACEHOLDER, id));
