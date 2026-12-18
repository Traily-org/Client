import { openDatabase } from "./database";
import type { SqlDatabase } from "./sql-database";

let opened: Promise<SqlDatabase | null> | null = null;

/** The app's database, opened on first use; null when there is none. */
export function getDatabase(): Promise<SqlDatabase | null> {
    opened ??= openDatabase();
    return opened;
}

export type { SqlDatabase, SqlQueries, SqlValue } from "./sql-database";
