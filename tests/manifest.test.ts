import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_PACKAGES, readManifest, readText } from "../src/lib/manifest.ts";
import type { Manifest } from "../src/lib/types.ts";

function read(json: unknown): Manifest {
  const result = readManifest(json);
  assert.ok(result.ok, result.ok ? "" : result.error);
  return result.data;
}
const names = (manifest: Manifest) => manifest.packages.map((pkg) => `${pkg.name}@${pkg.version}`).sort();
const lock = (packages: Record<string, unknown>) => ({ lockfileVersion: 3, packages });

describe("package-lock.json v2 and v3", () => {
  it("finds packages nested inside other packages", () => {
    const manifest = read(lock({
      "": { dependencies: { mkdirp: "^0.5.0" } },
      "node_modules/mkdirp": { version: "0.5.0" },
      "node_modules/mkdirp/node_modules/minimist": { version: "1.2.0" },
      "node_modules/a/node_modules/@scope/b/node_modules/c": { version: "1.0.0" },
    }));
    assert.deepEqual(names(manifest), ["c@1.0.0", "minimist@1.2.0", "mkdirp@0.5.0"]);
    assert.deepEqual(manifest.packages.find((pkg) => pkg.name === "minimist")?.paths, ["mkdirp › minimist"]);
    assert.deepEqual(manifest.packages.find((pkg) => pkg.name === "c")?.paths, ["a › @scope/b › c"]);
  });

  it("reads packages installed inside a workspace and skips the workspace itself", () => {
    const manifest = read(lock({
      "": { workspaces: ["packages/*"] },
      "packages/web": { version: "1.0.0", dependencies: { left: "1" } },
      "node_modules/web": { resolved: "packages/web", link: true },
      "packages/web/node_modules/left": { version: "1.3.0" },
    }));
    assert.deepEqual(names(manifest), ["left@1.3.0"]);
    assert.equal(manifest.packages[0]?.direct, true);
  });

  it("uses the real name of an alias", () => {
    const manifest = read(lock({ "node_modules/old-lodash": { name: "lodash", version: "4.17.15" } }));
    assert.deepEqual(names(manifest), ["lodash@4.17.15"]);
  });

  it("tells direct from transitive packages", () => {
    const manifest = read(lock({
      "": { dependencies: { a: "1" }, devDependencies: { b: "1" } },
      "node_modules/a": { version: "1.0.0" },
      "node_modules/b": { version: "1.0.0", dev: true },
      "node_modules/c": { version: "1.0.0" },
    }));
    assert.deepEqual(manifest.packages.map((pkg) => [pkg.name, pkg.direct, pkg.isDev]), [
      ["a", true, false], ["b", true, true], ["c", false, false],
    ]);
  });

  it("treats a package as production if one of its copies is", () => {
    const manifest = read(lock({
      "node_modules/x/node_modules/shared": { version: "1.0.0", dev: true },
      "node_modules/shared": { version: "1.0.0" },
    }));
    assert.equal(manifest.packages.length, 1);
    assert.equal(manifest.packages[0]?.isDev, false);
  });

  it("reports entries without a usable version", () => {
    const manifest = read(lock({ "node_modules/a": { version: "1.0.0" }, "node_modules/b": { resolved: "https://x.test/b.tgz" } }));
    assert.deepEqual(manifest.unchecked, [{ name: "b", spec: "https://x.test/b.tgz", reason: "invalid" }]);
  });

  it("refuses too many packages instead of cutting the list", () => {
    const packages = Object.fromEntries(Array.from({ length: MAX_PACKAGES + 1 }, (_, i) => [`node_modules/p${i}`, { version: "1.0.0" }]));
    const result = readManifest(lock(packages));
    assert.equal(result.ok, false);
    assert.equal(readManifest(lock(Object.fromEntries(Object.entries(packages).slice(1)))).ok, true);
  });
});

describe("package-lock.json v1", () => {
  it("walks the whole tree, however deep", () => {
    let tree: Record<string, unknown> = { deepest: { version: "9.9.9" } };
    for (let i = 0; i < 200; i++) tree = { [`p${i}`]: { version: "1.0.0", dependencies: tree } };
    const manifest = read({ lockfileVersion: 1, dependencies: tree });
    assert.equal(manifest.packages.length, 201);
    assert.ok(names(manifest).includes("deepest@9.9.9"));
  });

  it("resolves aliases and reports git sources", () => {
    const manifest = read({
      lockfileVersion: 1,
      dependencies: { foo: { version: "npm:minimist@1.2.0" }, bar: { version: "git+ssh://git@github.com/x/bar.git#abc" } },
    });
    assert.deepEqual(names(manifest), ["minimist@1.2.0"]);
    assert.equal(manifest.unchecked[0]?.reason, "remote");
  });
});

describe("package.json", () => {
  it("uses the lowest version of a range and says so", () => {
    const manifest = read({ dependencies: { a: "^4.17.15", b: ">=1.2 <2", c: "1.x", d: "~2.3.4 || ^3.0.0", e: "1.2.3", f: "v1.0.0" } });
    assert.deepEqual(manifest.packages.map((pkg) => [pkg.name, pkg.version, pkg.requested]), [
      ["a", "4.17.15", "^4.17.15"], ["b", "1.2.0", ">=1.2 <2"], ["c", "1.0.0", "1.x"],
      ["d", "2.3.4", "~2.3.4 || ^3.0.0"], ["e", "1.2.3", undefined], ["f", "1.0.0", undefined],
    ]);
  });

  it("reports everything it cannot check", () => {
    const manifest = read({
      dependencies: {
        any: "*", empty: "", upper: "<2.0.0", tag: "latest", workspace: "workspace:*", file: "file:../x", folder: "./x",
        git: "git+https://github.com/a/b.git", short: "a/b#main", tarball: "https://a.test/b.tgz", number: 5, alias: "npm:lodash",
      },
    });
    assert.equal(manifest.packages.length, 0);
    assert.deepEqual(Object.fromEntries(manifest.unchecked.map((entry) => [entry.name, entry.reason])), {
      any: "open-range", empty: "open-range", upper: "open-range", tag: "tag", workspace: "local", file: "local", folder: "local",
      git: "remote", short: "remote", tarball: "remote", number: "invalid", alias: "open-range",
    });
  });

  it("resolves aliases, scoped ones too", () => {
    const manifest = read({ dependencies: { foo: "npm:minimist@1.2.0", bar: "npm:@babel/core@^7.1.0" } });
    assert.deepEqual(names(manifest), ["@babel/core@7.1.0", "minimist@1.2.0"]);
  });

  it("reads all four dependency fields", () => {
    const manifest = read({
      dependencies: { a: "1.0.0" }, devDependencies: { b: "1.0.0", a: "1.0.0" }, peerDependencies: { c: "1.0.0" }, optionalDependencies: { d: "1.0.0" },
    });
    assert.deepEqual(manifest.packages.map((pkg) => [pkg.name, pkg.isDev]).sort(), [["a", false], ["b", true], ["c", false], ["d", false]]);
  });

  it("rejects input that is no npm file", () => {
    for (const input of [null, [], "text", 5, {}, { dependencies: {} }, { dependencies: [] }, { lockfileVersion: 1 }]) {
      assert.equal(readManifest(input).ok, false, JSON.stringify(input));
    }
  });

  it("is not confused by names from the object prototype", () => {
    const manifest = read(JSON.parse('{"dependencies":{"__proto__":"1.0.0","constructor":"1.0.0"}}'));
    assert.deepEqual(names(manifest), ["__proto__@1.0.0", "constructor@1.0.0"]);
  });
});

describe("reading pasted text", () => {
  it("explains which lock files are not supported", () => {
    for (const [text, name] of [["# yarn lockfile v1\n", "yarn.lock"], ["__metadata:\n  version: 8\n", "yarn.lock"], ["lockfileVersion: '9.0'\n", "pnpm-lock.yaml"]]) {
      const read = readText(text!);
      assert.match(read.ok ? "" : read.error, new RegExp(name!));
    }
  });

  it("accepts a byte order mark and surrounding space", () => {
    assert.equal(readText('\uFEFF\n{"dependencies":{"a":"1.0.0"}}\n').ok, true);
  });
});
