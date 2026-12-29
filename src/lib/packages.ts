import type { PackageResult } from "./types.ts";

export const packageKey = ({ name, version }: { name: string; version: string }) => `${name}@${version}`;

/** npm commands for packages the project lists itself. Nested ones follow their parents. */
export function installCommands(packages: PackageResult[]): string[] {
  const listed = packages.filter((pkg) => pkg.direct && pkg.upgrade);
  const command = (group: PackageResult[], flag: string) =>
    group.length > 0 ? [`npm install ${flag}${group.map((pkg) => `${pkg.name}@${pkg.upgrade!.version}`).join(" ")}`] : [];
  return [
    ...command(listed.filter((pkg) => !pkg.isDev), ""),
    ...command(listed.filter((pkg) => pkg.isDev), "--save-dev "),
  ];
}
