import type { SqlDatabase } from "./sql-database";

/**
 * No database on the web, which only serves development: expo-sqlite's web
 * support is in alpha. Everything stays in memory.
 */
export async function openDatabase(): Promise<SqlDatabase | null> {
    return null;
}
