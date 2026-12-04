export type SqlValue = string | number | null;

/** The part of expo-sqlite the app uses, also built on node:sqlite in tests. */
export interface RawDatabase {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params: SqlValue[]): Promise<unknown>;
    getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
}

export interface SqlQueries {
    run(sql: string, params?: SqlValue[]): Promise<void>;
    all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

export interface SqlDatabase extends SqlQueries {
    /**
     * Runs `task` all or nothing. Use only the queries it is given: one sent
     * to the database itself waits for the end of the transaction.
     */
    transaction(task: (tx: SqlQueries) => Promise<void>): Promise<void>;
}

/** Runs `task` between BEGIN and COMMIT, undone if it fails. */
export async function inTransaction(
    raw: RawDatabase,
    task: () => Promise<void>,
): Promise<void> {
    await raw.execAsync("BEGIN IMMEDIATE");
    try {
        await task();
        await raw.execAsync("COMMIT");
    } catch (error) {
        // Already undone by SQLite itself for some errors: keep the first one.
        await raw.execAsync("ROLLBACK").catch(() => {});
        throw error;
    }
}

/**
 * Database whose operations run one after the other. There is a single
 * connection: without this, a query issued while a transaction waits would
 * end up inside it, and be undone with it.
 */
export function createSqlDatabase(raw: RawDatabase): SqlDatabase {
    let last: Promise<unknown> = Promise.resolve();

    function inTurn<T>(operation: () => Promise<T>): Promise<T> {
        const result = last.then(operation);
        last = result.catch(() => {});
        return result;
    }

    const queries: SqlQueries = {
        async run(sql, params = []) {
            await raw.runAsync(sql, params);
        },
        all: (sql, params = []) => raw.getAllAsync(sql, params),
    };

    return {
        run: (sql, params) => inTurn(() => queries.run(sql, params)),
        all: <T>(sql: string, params?: SqlValue[]) =>
            inTurn(() => queries.all<T>(sql, params)),
        transaction: (task) =>
            inTurn(() => inTransaction(raw, () => task(queries))),
    };
}
