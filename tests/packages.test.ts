import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { installCommands } from "../src/lib/packages.ts";
import type { PackageResult } from "../src/lib/types.ts";

const result = (name: string, extra: Partial<PackageResult> = {}): PackageResult => ({
  name, version: "1.0.0", isDev: false, vulnerabilities: [], highestSeverity: null, upgrade: null, ...extra,
});
const upgrade = { version: "1.0.1", breaking: false, remaining: 0 };

describe("install commands", () => {
  it("cover only packages the project lists itself, split by type", () => {
    assert.deepEqual(
      installCommands([
        result("a", { direct: true, upgrade }), result("@s/b", { direct: true, upgrade }), result("c", { direct: true, isDev: true, upgrade }),
        result("nested", { direct: false, upgrade }), result("unknown", { upgrade }), result("no-fix", { direct: true }),
      ]),
      ["npm install a@1.0.1 @s/b@1.0.1", "npm install --save-dev c@1.0.1"],
    );
  });
});
