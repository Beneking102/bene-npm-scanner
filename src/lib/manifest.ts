// Reads package.json and package-lock.json.

import semver from "semver";
import type { Manifest, ManifestPackage, UncheckedEntry, UncheckedReason } from "./types.ts";

export const MAX_PACKAGES = 5000;
const MAX_PATHS = 3;

const NAME = /^(?:@[a-z0-9_~-][a-z0-9_.~-]*\/)?[a-z0-9_~-][a-z0-9_.~-]*$/i;
const LOCAL_SPEC = /^(?:workspace|file|link|portal|patch|catalog):/i;
const REMOTE_SPEC = /^(?:git|git\+[a-z]+|github|gitlab|bitbucket|gist|https?|ssh):|^[\w.-]+\/[\w.-]+(?:#.*)?$/i;
const DEPENDENCY_FIELDS = ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies"] as const;

type Json = Record<string, unknown>;
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPackageName = (value: string) =>
  value.length <= 214 && NAME.test(value);

const cleanVersion = (value: unknown): string | null =>
  typeof value === "string" && value.length <= 256 ? semver.valid(value, { loose: true }) : null;

/** Collects packages once per name and version and keeps track of everything it had to leave out. */
class Collector {
  private readonly packages = new Map<string, ManifestPackage>();
  private readonly unchecked = new Map<string, UncheckedEntry>();

  add(pkg: Omit<ManifestPackage, "paths"> & { path?: string }): void {
    const { path, ...rest } = pkg;
    const key = `${pkg.name}@${pkg.version}`;
    const known = this.packages.get(key);
    if (!known) {
      this.packages.set(key, { ...rest, ...(path ? { paths: [path] } : {}) });
      return;
    }
    // Needed in production once means needed in production.
    known.isDev &&= pkg.isDev;
    known.direct ||= pkg.direct;
    if (path && !known.paths?.includes(path) && (known.paths?.length ?? 0) < MAX_PATHS) {
      (known.paths ??= []).push(path);
    }
  }

  skip(name: string, spec: unknown, reason: UncheckedReason): void {
    const text = (typeof spec === "string" ? spec : "").slice(0, 200);
    this.unchecked.set(`${name}@${text}`, { name: name.slice(0, 214), spec: text, reason });
  }

  finish(kind: Manifest["kind"], emptyMessage: string): Result<Manifest> {
    const packages = [...this.packages.values()];
    const unchecked = [...this.unchecked.values()];
    if (packages.length === 0 && unchecked.length === 0) return { ok: false, error: emptyMessage };
    if (packages.length > MAX_PACKAGES) {
      return { ok: false, error: `This file lists ${packages.length} packages. The limit is ${MAX_PACKAGES} per scan.` };
    }
    return { ok: true, data: { kind, packages, unchecked } };
  }
}

/** Turns a dependency range into the lowest version it allows, because package.json has nothing more exact. */
function resolveSpec(
  name: string,
  spec: string,
): { name: string; version: string; requested?: string } | { reason: UncheckedReason } {
  const text = spec.trim();

  if (text.toLowerCase().startsWith("npm:")) {
    const target = text.slice(4);
    const at = target.lastIndexOf("@");
    return at > 0 ? resolveSpec(target.slice(0, at), target.slice(at + 1)) : { reason: "open-range" };
  }
  if (LOCAL_SPEC.test(text) || /^(?:\.|~?\/)/.test(text)) return { reason: "local" };
  if (REMOTE_SPEC.test(text)) return { reason: "remote" };
  if (text.length > 256 || !isPackageName(name)) return { reason: "invalid" };

  const exact = cleanVersion(text);
  if (exact) return { name, version: exact };
  if (semver.validRange(text) === null) return { reason: "tag" };

  const lowest = semver.minVersion(text)?.version;
  // "*", "" and "<2" start at 0.0.0, which says nothing about the installed version.
  if (!lowest || lowest.startsWith("0.0.0")) return { reason: "open-range" };
  return { name, version: lowest, requested: text };
}

function readPackageJson(json: Json): Result<Manifest> {
  const collector = new Collector();
  for (const field of DEPENDENCY_FIELDS) {
    const group = json[field];
    if (!isObject(group)) continue;
    for (const [name, spec] of Object.entries(group)) {
      if (typeof spec !== "string") {
        collector.skip(name, spec, "invalid");
        continue;
      }
      const resolved = resolveSpec(name, spec);
      if ("reason" in resolved) collector.skip(name, spec, resolved.reason);
      else collector.add({ ...resolved, isDev: field === "devDependencies", direct: true });
    }
  }
  return collector.finish("package.json", "No dependencies found in this file.");
}

/** lockfileVersion 2 and 3: a flat map from install path to package. */
function readLockPackages(packages: Json): Result<Manifest> {
  const collector = new Collector();
  const folder = "node_modules/";

  // The project itself and its workspaces have no node_modules in their path.
  const wanted = new Map<string, Set<string>>();
  for (const [path, entry] of Object.entries(packages)) {
    if (path.includes(folder) || !isObject(entry)) continue;
    const names = DEPENDENCY_FIELDS.flatMap((field) => {
      const group = entry[field];
      return isObject(group) ? Object.keys(group) : [];
    });
    wanted.set(path, new Set(names));
  }
  const wantedAnywhere = new Set([...wanted.values()].flatMap((names) => [...names]));

  for (const [path, entry] of Object.entries(packages)) {
    const at = path.lastIndexOf(folder);
    if (at === -1) continue;
    const installedAs = path.slice(at + folder.length);
    if (!isObject(entry)) {
      collector.skip(installedAs, "", "invalid");
      continue;
    }
    if (entry.link === true) continue; // points to a workspace that is read on its own

    // An alias keeps its real name in "name".
    const name = typeof entry.name === "string" ? entry.name : installedAs;
    const version = cleanVersion(entry.version);
    if (!version || !isPackageName(name)) {
      collector.skip(name, entry.version ?? entry.resolved, "invalid");
      continue;
    }

    const parent = path.slice(0, at).replace(/\/$/, "");
    const direct = parent === "" ? wantedAnywhere.has(installedAs) : (wanted.get(parent)?.has(installedAs) ?? false);
    const trail = path.split(folder).map((part) => part.replace(/\/$/, "")).filter(Boolean);
    collector.add({
      name,
      version,
      isDev: entry.dev === true,
      direct,
      ...(trail.length > 1 ? { path: trail.join(" › ") } : {}),
    });
  }
  return collector.finish("package-lock.json", "No packages found in this lock file.");
}

/** lockfileVersion 1: dependencies nested in dependencies. */
function readLockTree(root: Json): Result<Manifest> {
  const collector = new Collector();
  const open: Array<{ group: Json; trail: string[] }> = [{ group: root, trail: [] }];

  for (let next = open.pop(); next; next = open.pop()) {
    for (const [installedAs, entry] of Object.entries(next.group)) {
      if (!isObject(entry)) {
        collector.skip(installedAs, "", "invalid");
        continue;
      }
      const trail = [...next.trail, installedAs];
      const resolved = typeof entry.version === "string" ? resolveSpec(installedAs, entry.version) : { reason: "invalid" as const };
      if ("reason" in resolved) collector.skip(installedAs, entry.version, resolved.reason);
      else {
        collector.add({
          name: resolved.name,
          version: resolved.version,
          isDev: entry.dev === true,
          ...(trail.length > 1 ? { path: trail.join(" › ") } : {}),
        });
      }
      if (isObject(entry.dependencies)) open.push({ group: entry.dependencies, trail });
    }
  }
  return collector.finish("package-lock.json", "No packages found in this lock file.");
}

export function readManifest(json: unknown): Result<Manifest> {
  if (!isObject(json)) return { ok: false, error: "This is not a package.json or package-lock.json." };
  if (isObject(json.packages)) return readLockPackages(json.packages);
  if (typeof json.lockfileVersion === "number" || json.requires === true) {
    return isObject(json.dependencies)
      ? readLockTree(json.dependencies)
      : { ok: false, error: "This lock file contains no packages." };
  }
  return readPackageJson(json);
}

const OTHER_LOCK_FILES: Array<[RegExp, string]> = [
  [/^# yarn lockfile|^__metadata:/m, "yarn.lock"],
  [/^lockfileVersion:/m, "pnpm-lock.yaml"],
];

export function readText(text: string): Result<Manifest> {
  const content = text.replace(/^\uFEFF/, "").trim();
  const other = OTHER_LOCK_FILES.find(([pattern]) => pattern.test(content.slice(0, 2000)));
  if (other) {
    return { ok: false, error: `This looks like ${other[1]}. Only package-lock.json and package.json from npm are supported.` };
  }
  try {
    return readManifest(JSON.parse(content));
  } catch {
    return { ok: false, error: "This is not valid JSON. Please use the complete package-lock.json or package.json." };
  }
}
