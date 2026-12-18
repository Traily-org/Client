import type { SqlDatabase, SqlValue } from "@/lib/db";

import type { SyncAction, SyncStore } from "./types";

interface SyncActionRow {
    id: string;
    user_id: string;
    kind: string;
    payload: string;
    progress: string | null;
    depends_on: string | null;
    status: SyncAction["status"];
    attempts: number;
    next_attempt_at: number;
    last_error: string | null;
    created_at: number;
}

function parseJson(text: string | null): unknown {
    if (text === null) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function toAction(row: SyncActionRow): SyncAction {
    return {
        id: row.id,
        userId: row.user_id,
        kind: row.kind,
        payload: parseJson(row.payload),
        progress: parseJson(row.progress),
        dependsOn: row.depends_on,
        status: row.status,
        attempts: row.attempts,
        nextAttemptAt: row.next_attempt_at,
        lastError: row.last_error,
        createdAt: row.created_at,
    };
}

/** Actions kept on the phone until they are sent. */
export function createSqlSyncStore(db: SqlDatabase): SyncStore {
    return {
        add: (action) =>
            db.run(
                `INSERT INTO sync_actions (id, user_id, kind, payload, progress,
                    depends_on, status, attempts, next_attempt_at, last_error,
                    created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING`,
                [
                    action.id,
                    action.userId,
                    action.kind,
                    JSON.stringify(action.payload ?? null),
                    JSON.stringify(action.progress ?? null),
                    action.dependsOn,
                    action.status,
                    action.attempts,
                    Math.round(action.nextAttemptAt),
                    action.lastError,
                    action.createdAt,
                ],
            ),
        async list(userId) {
            const rows = await db.all<SyncActionRow>(
                "SELECT * FROM sync_actions WHERE user_id = ? ORDER BY seq",
                [userId],
            );
            return rows.map(toAction);
        },
        async update(id, patch) {
            const changes: [column: string, value: SqlValue][] = [];
            if (patch.progress !== undefined) {
                changes.push(["progress", JSON.stringify(patch.progress)]);
            }
            if (patch.status !== undefined) {
                changes.push(["status", patch.status]);
            }
            if (patch.attempts !== undefined) {
                changes.push(["attempts", patch.attempts]);
            }
            if (patch.nextAttemptAt !== undefined) {
                changes.push([
                    "next_attempt_at",
                    Math.round(patch.nextAttemptAt),
                ]);
            }
            if (patch.lastError !== undefined) {
                changes.push(["last_error", patch.lastError]);
            }
            if (changes.length === 0) return;
            const columns = changes.map(([column]) => `${column} = ?`);
            await db.run(
                `UPDATE sync_actions SET ${columns.join(", ")} WHERE id = ?`,
                [...changes.map(([, value]) => value), id],
            );
        },
        remove: (id) => db.run("DELETE FROM sync_actions WHERE id = ?", [id]),
    };
}
