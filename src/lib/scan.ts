import semver from "semver";
import { findFix, highestSeverity, mergeAliases, toEntry, toIncompleteEntry } from "./advisory.ts";
import { findAdvisories, loadRecords } from "./osv.ts";
import type { Manifest, PackageResult, ScanReport, SeverityCounts, Upgrade } from "./types.ts";

const UPGRADE_ROUNDS = 4;

const newest = (versions: string[]) => (versions.length > 0 ? semver.rsort([...versions])[0]! : null);

export function isBreaking(from: string, to: string): boolean {
  const step = semver.diff(from, to);
  return semver.major(from) !== semver.major(to) || (semver.major(from) === 0 && step !== "patch" && step !== null);
}

/**
 * The version that fixes everything found so far can have advisories of its own.
 * So every suggestion is checked again and raised until it is clean or no fix is left.
 */
async function suggestUpgrades(packages: PackageResult[], signal?: AbortSignal): Promise<void> {
  let open = packages.flatMap((pkg) => {
    const target = newest(pkg.vulnerabilities.flatMap((entry) => entry.fixedIn ?? []));
    return target ? [{ pkg, target }] : [];
  });

  for (let round = 0; round < UPGRADE_ROUNDS && open.length > 0; round++) {
    const refs = await findAdvisories(open.map(({ pkg, target }) => ({ name: pkg.name, version: target })), signal);
    const records = await loadRecords(refs.flat(), signal);
    open = open.flatMap(({ pkg, target }, index) => {
      const remaining = refs[index]!.filter(({ id }) => !records.get(id)?.withdrawn);
      pkg.upgrade = {
        version: target,
        breaking: isBreaking(pkg.version, target),
        remaining: remaining.length,
      } satisfies Upgrade;
      const next = newest(
        remaining.flatMap(({ id }) => {
          const record = records.get(id);
          return (record && findFix(record, pkg.name, target)) ?? [];
        }),
      );
      return next ? [{ pkg, target: next }] : [];
    });
  }
}

export async function scan({ kind, packages, unchecked }: Manifest, signal?: AbortSignal): Promise<ScanReport> {
  const refs = await findAdvisories(packages, signal);
  const records = await loadRecords(refs.flat(), signal);

  const results = packages.map((pkg, index): PackageResult => {
    const entries = refs[index]!.flatMap(({ id }) => {
      const record = records.get(id);
      if (record?.withdrawn) return [];
      return [record ? toEntry(record, pkg.name, pkg.version) : toIncompleteEntry(id)];
    });
    const vulnerabilities = mergeAliases(entries);
    return { ...pkg, vulnerabilities, highestSeverity: highestSeverity(vulnerabilities), upgrade: null };
  });

  const affected = results.filter((pkg) => pkg.vulnerabilities.length > 0);
  // The findings are complete at this point. A failed suggestion must not discard them.
  await suggestUpgrades(affected, signal).catch(() => signal?.throwIfAborted());

  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  const entries = affected.flatMap((pkg) => pkg.vulnerabilities);
  for (const entry of entries) counts[entry.severity.toLowerCase() as keyof SeverityCounts]++;

  return {
    scannedAt: new Date().toISOString(),
    kind,
    totalPackages: packages.length,
    affectedCount: affected.length,
    counts,
    packages: results,
    unchecked,
    incompleteCount: entries.filter((entry) => entry.incomplete).length,
  };
}
