// Compares the mocked answers (examples.yaml) with the backend's OpenAPI
// contract. Pure functions: microcks.mjs does the I/O. CommonJS, so that Jest
// loads it without any configuration.
const YAML = require("yaml");

/** Refuses unknown fields in every object schema found under `node`. */
function closeObjects(node) {
    if (node === null || typeof node !== "object") return;
    if ([node.type].flat().includes("object") && node.properties) {
        node.additionalProperties ??= false;
    }
    for (const [key, child] of Object.entries(node)) {
        // Closed, each part of an allOf would refuse the fields of the others.
        if (key !== "allOf") closeObjects(child);
    }
}

/**
 * The contract with unknown fields refused in every object schema: as
 * published, it accepts an example that still has a field the API dropped.
 */
function toStrictContract(source) {
    const contract = YAML.parse(source);
    closeObjects(contract);
    return {
        name: contract.info.title,
        version: contract.info.version,
        // Microcks does not read YAML aliases.
        source: YAML.stringify(contract, { aliasDuplicateObjects: false }),
    };
}

/** The API an `APIExamples` file is written for, and its examples. */
function listExamples(source) {
    const { metadata, operations } = YAML.parse(source);
    return {
        name: metadata.name,
        version: metadata.version,
        examples: Object.entries(operations).flatMap(([operation, examples]) =>
            Object.keys(examples).map((example) => ({ operation, example })),
        ),
    };
}

/**
 * What no longer matches the contract, one line each. `testResult` is the
 * Microcks test that replayed the examples; it only lists the routes the
 * contract knows, and succeeds without replaying the others.
 */
function findProblems(contract, artifact, testResult) {
    const actual = `${contract.name} ${contract.version}`;
    const expected = `${artifact.name} ${artifact.version}`;
    if (actual !== expected) {
        return [
            `le contrat est « ${actual} », les exemples visent « ${expected} »`,
        ];
    }
    return artifact.examples.flatMap(({ operation, example }) => {
        const step = (testResult.testCaseResults ?? [])
            .find((result) => result.operationName === operation)
            ?.testStepResults?.find((result) => result.requestName === example);
        if (step?.success) return [];
        const reason = step
            ? (step.message ?? "").trim() || "refusé par Microcks"
            : "absent du contrat";
        return [`${operation} (${example}) : ${reason}`];
    });
}

module.exports = { findProblems, listExamples, toStrictContract };
