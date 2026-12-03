/** @jest-environment node */
/* global describe, expect, it */
const YAML = require("yaml");
const { findProblems, listExamples, toStrictContract } = require("./contract");

const API = { name: "Traily API", version: "1.0.0" };
const ARTIFACT = {
    ...API,
    examples: [{ operation: "GET /users/me", example: "me" }],
};
const result = (step) => ({
    testCaseResults: [
        {
            operationName: "GET /users/me",
            testStepResults: [{ requestName: "me", ...step }],
        },
    ],
});

describe("toStrictContract", () => {
    it("refuses unknown fields, except where the contract allows them", () => {
        const strict = toStrictContract(
            YAML.stringify({
                info: { title: "Traily API", version: "1.0.0" },
                components: {
                    schemas: {
                        User: { type: "object", properties: { id: {} } },
                        Open: {
                            type: "object",
                            properties: { id: {} },
                            additionalProperties: true,
                        },
                        Role: { type: "string" },
                    },
                },
            }),
        );
        const { schemas } = YAML.parse(strict.source).components;
        expect(strict).toMatchObject(API);
        expect(schemas.User.additionalProperties).toBe(false);
        expect(schemas.Open.additionalProperties).toBe(true);
        expect(schemas.Role).toEqual({ type: "string" });
    });

    it("also closes nested, nullable and inline objects, not allOf parts", () => {
        const object = () => ({ type: "object", properties: { id: {} } });
        const strict = toStrictContract(
            YAML.stringify({
                info: { title: "Traily API", version: "1.0.0" },
                paths: { "/users/me": { get: { schema: object() } } },
                components: {
                    schemas: {
                        Nested: { properties: { error: object() } },
                        Nullable: { ...object(), type: ["object", "null"] },
                        Merged: { allOf: [object(), object()] },
                    },
                },
            }),
        );
        const { paths, components } = YAML.parse(strict.source);
        const { Nested, Nullable, Merged } = components.schemas;
        const closed = { additionalProperties: false };
        expect(paths["/users/me"].get.schema).toMatchObject(closed);
        expect(Nested.properties.error).toMatchObject(closed);
        expect(Nullable).toMatchObject(closed);
        // Each part would refuse the fields of the others.
        expect(Merged).toEqual({ allOf: [object(), object()] });
    });
});

describe("listExamples", () => {
    it("lists every example with its operation", () => {
        expect(
            listExamples(
                YAML.stringify({
                    metadata: API,
                    operations: { "GET /users/me": { me: {} } },
                }),
            ),
        ).toEqual(ARTIFACT);
    });
});

describe("findProblems", () => {
    it("finds nothing when every example was replayed and matches", () => {
        expect(findProblems(API, ARTIFACT, result({ success: true }))).toEqual(
            [],
        );
    });

    it("names the route and the field that changed", () => {
        const step = {
            success: false,
            message: "required property 'locale' not found\n",
        };
        expect(findProblems(API, ARTIFACT, result(step))).toEqual([
            "GET /users/me (me) : required property 'locale' not found",
        ]);
    });

    it("reports a route that left the contract", () => {
        expect(findProblems(API, ARTIFACT, { testCaseResults: [] })).toEqual([
            "GET /users/me (me) : absent du contrat",
        ]);
    });

    it("reports another version of the API", () => {
        const contract = { ...API, version: "2.0.0" };
        expect(findProblems(contract, ARTIFACT, null)).toEqual([
            "le contrat est « Traily API 2.0.0 », les exemples visent « Traily API 1.0.0 »",
        ]);
    });
});
