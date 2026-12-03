/**
 * Mocks the Go API for the E2E tests with Microcks (Docker), from the
 * backend's OpenAPI contract and the examples next to this file.
 *
 *   start   check the examples against the contract, then keep serving them
 *   check   same check, then stop (no emulator needed: made for the CI)
 *   stop    stop the mocks
 *
 * E2E_OPENAPI: URL or path of the contract, by default the backend's develop.
 */
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import contractTools from "./contract.js";

const { findProblems, listExamples, toStrictContract } = contractTools;

const IMAGE = "quay.io/microcks/microcks-uber:1.16.0";
const CONTAINER = "traily-e2e-microcks";
const PORT = 8585;
const MICROCKS_URL = `http://localhost:${PORT}`;
const CONTRACT =
    process.env.E2E_OPENAPI ||
    "https://raw.githubusercontent.com/Traily-org/backend/develop/internal/adapters/http/openapi.yaml";
const REQUEST_TIMEOUT_MS = 30_000;

function docker(...args) {
    return execFileSync("docker", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
    });
}

function stop() {
    docker("rm", "--force", CONTAINER);
}

async function request(url, options) {
    const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...options,
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${await response.text()}`);
    }
    return response;
}

async function readContract() {
    try {
        return toStrictContract(
            /^https?:/.test(CONTRACT)
                ? await (await request(CONTRACT)).text()
                : await readFile(CONTRACT, "utf8"),
        );
    } catch (error) {
        throw new Error(
            `Contrat illisible (${CONTRACT}) : ${error.cause?.message ?? error.message}`,
        );
    }
}

/** Calls `attempt` every second until it returns something. */
async function poll(what, seconds, attempt) {
    for (let i = 0; i < seconds; i++) {
        const result = await attempt();
        if (result) return result;
        await sleep(1000);
    }
    throw new Error(`${what} : pas de réponse après ${seconds} s`);
}

async function upload(name, source, isContract) {
    const body = new FormData();
    body.append("file", new Blob([source]), name);
    await request(
        `${MICROCKS_URL}/api/artifact/upload?mainArtifact=${isContract}`,
        { method: "POST", body },
    );
}

// `rest-valid`: Microcks also checks the requests against the contract.
function mockPath({ name, version }) {
    return `/rest-valid/${name.replaceAll(" ", "+")}/${version}`;
}

/** Replays every example on the mocks, as Microcks tests a real API. */
async function replayExamples({ name, version, examples }) {
    const response = await request(`${MICROCKS_URL}/api/tests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            serviceId: `${name}:${version}`,
            // Seen from inside the container.
            testEndpoint: `http://localhost:8080${mockPath({ name, version })}`,
            runnerType: "OPEN_API_SCHEMA",
            timeout: 5000,
            filteredOperations: [
                ...new Set(examples.map(({ operation }) => operation)),
            ],
        }),
    });
    const { id } = await response.json();
    return poll("Vérification des exemples", 30, async () => {
        const result = await (
            await request(`${MICROCKS_URL}/api/tests/${id}`)
        ).json();
        return result.inProgress ? null : result;
    });
}

/** Starts Microcks and returns what no longer matches the contract. */
async function start() {
    const contract = await readContract();
    const [examples, metadata] = await Promise.all(
        ["examples.yaml", "metadata.yaml"].map((file) =>
            readFile(new URL(file, import.meta.url), "utf8"),
        ),
    );
    const artifact = listExamples(examples);

    stop();
    docker(
        ...["run", "--detach", "--name", CONTAINER],
        ...["--publish", `127.0.0.1:${PORT}:8080`, IMAGE],
    );
    await poll("Démarrage de Microcks", 60, () =>
        fetch(`${MICROCKS_URL}/api/health`).then(
            (response) => response.ok,
            () => false,
        ),
    );
    await upload("openapi.yaml", contract.source, true);
    await upload("examples.yaml", examples, false);
    await upload("metadata.yaml", metadata, false);

    const sameApi =
        contract.name === artifact.name &&
        contract.version === artifact.version;
    const problems = findProblems(
        contract,
        artifact,
        sameApi ? await replayExamples(artifact) : null,
    );
    return { problems, apiUrl: `${MICROCKS_URL}${mockPath(contract)}` };
}

async function main(command) {
    if (command === "stop") return stop();
    if (command !== "start" && command !== "check") {
        throw new Error("Usage : node e2e/mocks/microcks.mjs start|check|stop");
    }
    let keep = false;
    try {
        const { problems, apiUrl } = await start();
        if (problems.length > 0) {
            throw new Error(
                [
                    "Les exemples ne respectent plus le contrat de l'API :",
                    ...problems.map((problem) => `  - ${problem}`),
                    "Mettre à jour e2e/mocks/ (voir doc/e2e-tests.md).",
                ].join("\n"),
            );
        }
        console.log("✔ Les exemples respectent le contrat de l'API.");
        if (command === "start") {
            keep = true;
            console.log(`API simulée : ${apiUrl}`);
        }
    } finally {
        if (!keep) stop();
    }
}

main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
