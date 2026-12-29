import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { OsvRecord } from "../src/lib/advisory.ts";
import { isBreaking, scan as scanManifest } from "../src/lib/scan.ts";
import type { ManifestPackage } from "../src/lib/types.ts";

type Query = { package: { name: string }; version: string; page_token?: string };
interface FakeDatabase {
  /** Advisory ids per "name@version", one list per result page. */
  hits: Record<string, string[][]>;
  records: Record<string, OsvRecord>;
  batchSizes?: number[];
}

function fakeOsv(database: FakeDatabase): void {
  mock.method(globalThis, "fetch", async (url: string, init?: { body?: string }) => {
    if (url.endsWith("/querybatch")) {
      const { queries } = JSON.parse(init?.body ?? "") as { queries: Query[] };
      database.batchSizes?.push(queries.length);
      return Response.json({
        results: queries.map((query) => {
          const pages = database.hits[`${query.package.name}@${query.version}`] ?? [];
          const page = Number(query.page_token ?? 0);
          return {
            ...(pages[page] ? { vulns: pages[page].map((id) => ({ id, modified: Math.random().toString() })) } : {}),
            ...(page + 1 < pages.length ? { next_page_token: String(page + 1) } : {}),
          };
        }),
      });
    }
    const record = database.records[decodeURIComponent(url.split("/").at(-1)!)];
    return record ? Response.json(record) : new Response("", { status: 404 });
  });
}

const advisory = (id: string, name: string, events: Array<Record<string, string>>, severity = "HIGH"): OsvRecord => ({
  id,
  summary: id,
  affected: [{ package: { name, ecosystem: "npm" }, ranges: [{ type: "SEMVER", events }] }],
  database_specific: { severity },
});
const pkg = (name: string, version = "1.0.0") => ({ name, version, isDev: false });

const scan = (packages: ManifestPackage[], signal?: AbortSignal) =>
  scanManifest({ kind: "package.json", packages, unchecked: [] }, signal);

afterEach(() => mock.restoreAll());

describe("scan", () => {
  it("keeps a finding whose details cannot be loaded", async () => {
    fakeOsv({ hits: { "a@1.0.0": [["GHSA-gone"]] }, records: {} });
    const report = await scan([pkg("a")]);
    assert.equal(report.affectedCount, 1);
    assert.equal(report.incompleteCount, 1);
    assert.equal(report.packages[0]?.vulnerabilities[0]?.id, "GHSA-gone");
  });

  it("fails loudly if the database does not answer", async () => {
    mock.method(globalThis, "fetch", async () => new Response("", { status: 400 }));
    await assert.rejects(scan([pkg("a")]), /status 400/);
  });

  it("fails loudly if the answer is too short", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ results: [] }));
    await assert.rejects(scan([pkg("a")]), /incomplete answer/);
  });

  it("tries again after a server error", async () => {
    let calls = 0;
    mock.method(globalThis, "fetch", async () =>
      ++calls === 1 ? new Response("", { status: 503 }) : Response.json({ results: [{}] }));
    assert.equal((await scan([pkg("a")])).affectedCount, 0);
    assert.equal(calls, 2);
  });

  it("follows further result pages", async () => {
    fakeOsv({ hits: { "a@1.0.0": [["X-1"], ["X-2"], ["X-3"]] }, records: {} });
    const report = await scan([pkg("b"), pkg("a")]);
    assert.deepEqual(report.packages.map((entry) => entry.vulnerabilities.length), [0, 3]);
  });

  it("splits large projects and keeps results with the right package", async () => {
    const batchSizes: number[] = [];
    fakeOsv({ hits: { "p2345@1.0.0": [["X-1"]] }, records: {}, batchSizes });
    const report = await scan(Array.from({ length: 2500 }, (_, i) => pkg(`p${i}`)));
    assert.deepEqual(batchSizes.sort((a, b) => a - b), [500, 1000, 1000]);
    assert.deepEqual(report.packages.filter((entry) => entry.vulnerabilities.length > 0).map((entry) => entry.name), ["p2345"]);
  });

  it("stops when it is cancelled", async () => {
    const controller = new AbortController();
    let calls = 0;
    mock.method(globalThis, "fetch", async (_url: string, init: { signal: AbortSignal }) => {
      calls++;
      controller.abort();
      init.signal.throwIfAborted();
    });
    await assert.rejects(scan([pkg("a")], controller.signal), { name: "AbortError" });
    assert.equal(calls, 1);
  });

  it("ignores withdrawn advisories", async () => {
    fakeOsv({ hits: { "a@1.0.0": [["X-1"]] }, records: { "X-1": { id: "X-1", withdrawn: "2026-01-01T00:00:00Z" } } });
    assert.equal((await scan([pkg("a")])).affectedCount, 0);
  });

  it("counts findings per severity", async () => {
    fakeOsv({
      hits: { "a@1.0.0": [["X-1", "X-2", "X-3"]] },
      records: {
        "X-1": advisory("X-1", "a", [{ introduced: "0" }], "MODERATE"),
        "X-2": advisory("X-2", "a", [{ introduced: "0" }], "CRITICAL"),
        "X-3": { id: "X-3" },
      },
    });
    const report = await scan([pkg("a")]);
    assert.deepEqual(report.counts, { critical: 1, high: 0, medium: 1, low: 0, unknown: 1 });
    assert.equal(report.packages[0]?.highestSeverity, "CRITICAL");
  });
});

describe("suggested version", () => {
  it("is raised until it has no known advisories itself", async () => {
    fakeOsv({
      hits: { "a@1.0.0": [["X-1"]], "a@1.1.0": [["X-2"]] },
      records: {
        "X-1": advisory("X-1", "a", [{ introduced: "0" }, { fixed: "1.1.0" }]),
        "X-2": advisory("X-2", "a", [{ introduced: "1.1.0" }, { fixed: "2.0.1" }]),
      },
    });
    const report = await scan([pkg("a")]);
    assert.deepEqual(report.packages[0]?.upgrade, { version: "2.0.1", breaking: true, remaining: 0 });
  });

  it("says how many advisories remain if there is no complete fix", async () => {
    fakeOsv({
      hits: { "a@1.0.0": [["X-1", "X-2"]], "a@1.0.5": [["X-2"]] },
      records: {
        "X-1": advisory("X-1", "a", [{ introduced: "0" }, { fixed: "1.0.5" }]),
        "X-2": advisory("X-2", "a", [{ introduced: "0" }]),
      },
    });
    const report = await scan([pkg("a")]);
    assert.deepEqual(report.packages[0]?.upgrade, { version: "1.0.5", breaking: false, remaining: 1 });
  });

  it("knows which steps can break a project", () => {
    assert.deepEqual(
      [["1.0.0", "1.9.0"], ["1.0.0", "2.0.0"], ["0.1.0", "0.1.9"], ["0.1.0", "0.2.0"]].map(([a, b]) => isBreaking(a!, b!)),
      [false, true, false, true],
    );
  });
});
