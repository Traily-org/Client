export interface Tokens {
    accessToken: string;
    refreshToken: string;
}

export interface TokenStore {
    get(): Promise<Tokens | null>;
    set(tokens: Tokens): Promise<void>;
    clear(): Promise<void>;
}

/** Token writes allowed inside `runIfCurrent`, without waiting on the queue. */
export interface TokenTransaction {
    /** Replaces the tokens of the same session (a refresh). */
    set(tokens: Tokens): Promise<void>;
    /** Ends the session: clears the tokens and starts a new generation. */
    clear(): Promise<void>;
}

/**
 * Token store shared by the API client and the session. Every read and write
 * goes through one queue, and each `set` or `clear` (sign in, sign out) starts
 * a new generation. Work started in an older generation (a refresh, a session
 * check) can then never apply its result to the session that replaced it.
 */
export interface SessionTokenStore extends TokenStore {
    /** Current generation, to pass back to `runIfCurrent`. */
    generation(): number;
    /**
     * Runs `task` in the queue, unless a sign in or sign out happened since
     * `generation` was read. Nothing else touches the tokens while it runs, so
     * the check and the task's writes (tokens, and whatever goes with them)
     * cannot race. Resolves to whether `task` ran.
     */
    runIfCurrent(
        generation: number,
        task: (tokens: TokenTransaction) => Promise<void> | void,
    ): Promise<boolean>;
}

export function createSessionTokenStore(store: TokenStore): SessionTokenStore {
    let generation = 0;
    let queue: Promise<unknown> = Promise.resolve();

    // Runs after every operation already queued, even a failed one.
    function enqueue<T>(task: () => Promise<T>): Promise<T> {
        const run = queue.then(task, task);
        queue = run.catch(() => {});
        return run;
    }

    const transaction: TokenTransaction = {
        set: (tokens) => store.set(tokens),
        async clear() {
            generation++;
            await store.clear();
        },
    };

    return {
        generation: () => generation,
        get: () => enqueue(() => store.get()),
        set(tokens) {
            generation++;
            return enqueue(() => store.set(tokens));
        },
        clear() {
            generation++;
            return enqueue(() => store.clear());
        },
        runIfCurrent(expected, task) {
            // Checked when the task runs, so a sign out queued before it wins.
            return enqueue(async () => {
                if (expected !== generation) return false;
                await task(transaction);
                return true;
            });
        },
    };
}
