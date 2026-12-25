import { inTransaction, type RawDatabase } from "./sql-database";

/**
 * Schema of the local database, one entry per version. Never edit an entry
 * once it is on `develop`: phones that ran it won't run it again. Add one.
 */
export const MIGRATIONS: readonly string[] = [
    `
    CREATE TABLE sync_actions (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL,
        progress TEXT,
        depends_on TEXT,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL,
        next_attempt_at INTEGER NOT NULL,
        last_error TEXT,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX idx_sync_actions_user ON sync_actions (user_id, seq);

    CREATE TABLE saved_trails (
        id TEXT PRIMARY KEY NOT NULL,
        data TEXT NOT NULL,
        saved_at INTEGER NOT NULL
    );

    CREATE TABLE hike (
        user_id TEXT PRIMARY KEY NOT NULL,
        state TEXT NOT NULL,
        saved_at INTEGER NOT NULL
    );
    CREATE TABLE hike_points (
        user_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        lng REAL NOT NULL,
        lat REAL NOT NULL,
        recorded_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, seq)
    );
    `,
    // Positions received while the app was closed, until the hike takes them in.
    `
    CREATE TABLE hike_fixes (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        lng REAL NOT NULL,
        lat REAL NOT NULL,
        accuracy REAL NOT NULL,
        altitude REAL,
        speed REAL,
        recorded_at REAL NOT NULL,
        received_at INTEGER NOT NULL
    );
    CREATE INDEX idx_hike_fixes_user ON hike_fixes (user_id, seq);
    `,
];

/** Brings the database to the last version, each step all or nothing. */
export async function migrate(
    raw: RawDatabase,
    migrations: readonly string[] = MIGRATIONS,
): Promise<void> {
    const [row] = await raw.getAllAsync<{ user_version: number }>(
        "PRAGMA user_version",
        [],
    );
    for (let i = row?.user_version ?? 0; i < migrations.length; i++) {
        await inTransaction(raw, async () => {
            await raw.execAsync(migrations[i]);
            await raw.execAsync(`PRAGMA user_version = ${i + 1}`);
        });
    }
}
