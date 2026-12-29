import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { findFix, mergeAliases, toEntry, toIncompleteEntry, type OsvRecord } from "../src/lib/advisory.ts";
import { scoreV3, severityFromScore } from "../src/lib/cvss.ts";

// Real records from OSV.dev, shortened.
const records = JSON.parse(readFileSync(new URL("./fixtures/osv.json", import.meta.url), "utf8")) as Record<string, OsvRecord>;
const record = (id: string) => records[id]!;

describe("CVSS v3 base score", () => {
  // Values from the examples of the specification and from the NVD.
  const cases: Array<[string, number]> = [
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", 10],
    ["CVSS:3.1/AV:N/AC:L/PR:H/UI:N/S:U/C:H/I:H/A:H", 7.2],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:L", 5.3],
    ["CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:L/I:L/A:L", 5.6],
    ["CVSS:3.0/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N", 6.1],
    ["CVSS:3.1/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", 7.8],
    ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N", 0],
  ];
  for (const [vector, score] of cases) it(`${vector} is ${score}`, () => assert.equal(scoreV3(vector), score));

  it("does not guess for other or broken vectors", () => {
    for (const vector of ["", "9.8", "CVSS:4.0/AV:N/AC:L", "CVSS:3.1/AV:N", "CVSS:3.1/AV:X/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"]) {
      assert.equal(scoreV3(vector), null);
    }
    assert.equal(severityFromScore(null), "UNKNOWN");
  });
});

describe("fixed version", () => {
  it("comes from the release line that is installed", () => {
    assert.equal(findFix(record("GHSA-vh95-rmgr-6w4m"), "minimist", "1.2.0"), "1.2.3");
    assert.equal(findFix(record("GHSA-vh95-rmgr-6w4m"), "minimist", "0.1.0"), "0.2.1");
    assert.equal(findFix(record("GHSA-2464-fhr4-w9xw"), "next", "14.2.5"), "15.5.28");
    assert.equal(findFix(record("GHSA-2464-fhr4-w9xw"), "next", "16.1.6"), "16.4.1");
  });

  it("comes from the installed package, not from another one in the same advisory", () => {
    assert.equal(findFix(record("GHSA-35jh-r3h4-6jhm"), "lodash", "4.17.20"), "4.17.21");
    assert.equal(findFix(record("GHSA-35jh-r3h4-6jhm"), "lodash.template", "4.5.0"), null);
  });

  it("is empty outside the affected range", () => {
    assert.equal(findFix(record("GHSA-vh95-rmgr-6w4m"), "minimist", "1.2.8"), null);
    assert.equal(findFix(record("GHSA-vh95-rmgr-6w4m"), "minimist", "0.9.0"), null);
  });
});

describe("severity", () => {
  it("knows that GitHub says MODERATE for MEDIUM", () => {
    const entry = toEntry(record("GHSA-29mw-wpgm-hmr9"), "lodash", "4.17.20");
    assert.equal(entry.severity, "MEDIUM");
    assert.equal(entry.cvss?.score, 5.3);
  });

  it("keeps the named level if there is only a CVSS 4.0 vector", () => {
    const entry = toEntry(record("GHSA-2464-fhr4-w9xw"), "next", "14.2.5");
    assert.equal(entry.severity, "CRITICAL");
    assert.deepEqual([entry.cvss?.version, entry.cvss?.score], ["4.0", null]);
  });

  it("treats malicious code as critical, whatever the record says", () => {
    const parser = toEntry(record("GHSA-pjwm-rvh2-c87w"), "ua-parser-js", "0.7.29");
    const chalk = toEntry(record("MAL-2025-46969"), "chalk", "5.6.1");
    for (const entry of [parser, chalk]) assert.deepEqual([entry.malicious, entry.severity], [true, "CRITICAL"]);
  });
});

describe("report entries", () => {
  it("drops links that are not https", () => {
    const entry = toEntry({ id: "GHSA-x", references: [
      { url: "javascript:alert(1)" }, { url: "http://a.test" }, { url: "not a url" }, {}, { url: "https://a.test/" },
    ] }, "a", "1.0.0");
    assert.deepEqual(entry.references, ["https://a.test/"]);
  });

  it("lists an incident once and keeps the malware flag", () => {
    const merged = mergeAliases([
      toIncompleteEntry("MAL-1"),
      { ...toIncompleteEntry("GHSA-1"), severity: "LOW", aliases: ["MAL-1"] },
      { ...toIncompleteEntry("GHSA-2"), severity: "HIGH" },
    ]);
    assert.deepEqual(merged.map((entry) => [entry.id, entry.severity, entry.malicious]), [
      ["GHSA-1", "CRITICAL", true], ["GHSA-2", "HIGH", false],
    ]);
  });
});
