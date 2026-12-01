export interface Tokens {
    accessToken: string;
    refreshToken: string;
}

export interface TokenStore {
    get(): Promise<Tokens | null>;
    set(tokens: Tokens): Promise<void>;
    clear(): Promise<void>;
}

/**
 * Token store shared by the API client and the session. Every read and write
 * goes through one queue, and each `set` or `clear` (sign in, sign out) starts
 * a new generation. A refresh started in an older generation can then never
 * write its tokens back after a sign out.
 */
export interface SessionTokenStore extends TokenStore {
    /** Current generation, to pass back to `setIfCurrent`. */
    generation(): number;
    /**
     * Stores refreshed tokens, unless a sign in or sign out happened since
     * `generation` was read. Resolves to whether they were stored.
     */
    setIfCurrent(generation: number, tokens: Tokens): Promise<boolean>;
    /** Same guard for a clear: never ends a session started since. */
    clearIfCurrent(generation: number): Promise<boolean>;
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
        setIfCurrent(expected, tokens) {
            // Checked when the write runs, so a sign out queued before it wins.
            return enqueue(async () => {
                if (expected !== generation) return false;
                await store.set(tokens);
                return true;
            });
        },
        clearIfCurrent(expected) {
            return enqueue(async () => {
                if (expected !== generation) return false;
                generation++;
                await store.clear();
                return true;
            });
        },
    };
}
