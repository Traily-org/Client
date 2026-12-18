import { openDatabaseAsync } from "expo-sqlite";

import { migrate } from "./migrations";
import { createSqlDatabase, type SqlDatabase } from "./sql-database";

const DATABASE_NAME = "traily.db";

/**
 * Opens the phone's database. Null when it can't be: the app then works
 * without keeping anything, rather than not at all.
 */
export async function openDatabase(): Promise<SqlDatabase | null> {
    try {
        const raw = await openDatabaseAsync(DATABASE_NAME);
        await raw.execAsync("PRAGMA journal_mode = WAL");
        await migrate(raw);
        return createSqlDatabase(raw);
    } catch (error) {
        if (__DEV__) console.log(`[db] not opened: ${String(error)}`);
        return null;
    }
}
