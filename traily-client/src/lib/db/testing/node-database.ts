import { migrate } from "../migrations";
import {
    createSqlDatabase,
    type RawDatabase,
    type SqlDatabase,
    type SqlValue,
} from "../sql-database";

/** The part of node:sqlite used here: the project has no Node types. */
interface NodeSqlite {
    DatabaseSync: new (path: string) => {
        exec(sql: string): void;
        prepare(sql: string): {
            run(...params: SqlValue[]): unknown;
            all(...params: SqlValue[]): unknown[];
        };
    };
}

/** In-memory SQLite for the tests, behind expo-sqlite's interface. */
export function createNodeRawDatabase(): RawDatabase {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require("node:sqlite") as NodeSqlite;
    const db = new DatabaseSync(":memory:");
    return {
        async execAsync(sql) {
            db.exec(sql);
        },
        async runAsync(sql, params) {
            db.prepare(sql).run(...params);
        },
        async getAllAsync<T>(sql: string, params: SqlValue[]) {
            return db.prepare(sql).all(...params) as T[];
        },
    };
}

/** The app's database as it is on a phone, empty. */
export async function createTestDatabase(): Promise<SqlDatabase> {
    const raw = createNodeRawDatabase();
    await migrate(raw);
    return createSqlDatabase(raw);
}
