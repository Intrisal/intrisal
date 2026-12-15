import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export async function scratchDatabase() {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema extensions;");
    const baseline = [
      "stock-data-schema", "preserve-fundamentals", "valuation-history-review", "adjusted-eps-history",
      "auth-schema", "watchlist-schema", "password-reset-schema", "signal-history",
    ];
    for (const name of baseline) {
      await db.exec(await readFile(new URL("../supabase/" + name + ".sql", import.meta.url), "utf8"));
    }
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const name of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
      try {
        await db.exec(await readFile(new URL(name, migrations), "utf8"));
      } catch (error) {
        throw new Error("Cannot replay migration " + name, { cause: error });
      }
    }
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
