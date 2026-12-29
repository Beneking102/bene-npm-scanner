export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export interface PackageInput {
  name: string;
  version: string;
  isDev: boolean;
}

/** A package as found in the uploaded file, with everything we know about its origin. */
export interface ManifestPackage extends PackageInput {
  /** Listed by the project itself. Undefined if the file does not tell. */
  direct?: boolean;
  /** The range from package.json, set only if it is not an exact version. */
  requested?: string;
  /** Where the package sits in the dependency tree, only for nested packages. */
  paths?: string[];
}

export type UncheckedReason = "local" | "remote" | "open-range" | "tag" | "invalid";

/** An entry we could not check. It is always reported, never dropped. */
export interface UncheckedEntry {
  name: string;
  spec: string;
  reason: UncheckedReason;
}

export type ManifestKind = "package.json" | "package-lock.json";

export interface Manifest {
  kind: ManifestKind;
  packages: ManifestPackage[];
  unchecked: UncheckedEntry[];
}

export interface Cvss {
  version: string;
  vector: string;
  /** Null for CVSS 4.0, whose score needs the official lookup tables. */
  score: number | null;
}

export interface VulnerabilityEntry {
  id: string;
  aliases: string[];
  summary: string;
  details: string;
  severity: Severity;
  malicious: boolean;
  cvss: Cvss | null;
  cweIds: string[];
  fixedIn: string | null;
  references: string[];
  publishedAt: string | null;
  /** The advisory applies, but its text could not be loaded. */
  incomplete: boolean;
}

export interface Upgrade {
  version: string;
  /** Leaves the current major version (or minor version below 1.0). */
  breaking: boolean;
  /** Known advisories that still apply to the suggested version. */
  remaining: number;
}

export interface PackageResult extends ManifestPackage {
  vulnerabilities: VulnerabilityEntry[];
  highestSeverity: Severity | null;
  upgrade: Upgrade | null;
}

export type SeverityCounts = Record<Lowercase<Severity>, number>;

export interface ScanReport {
  scannedAt: string;
  kind: ManifestKind;
  totalPackages: number;
  affectedCount: number;
  counts: SeverityCounts;
  packages: PackageResult[];
  unchecked: UncheckedEntry[];
  incompleteCount: number;
}
