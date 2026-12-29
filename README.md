# bene-npm-scanner

Checks every package in your `package-lock.json` or `package.json` for known vulnerabilities and malware, including packages nested inside other packages. The data comes from [OSV.dev](https://osv.dev).

**Use it: [npm-scanner.benedikt-pkr.info](https://npm-scanner.benedikt-pkr.info)**

![CI](https://github.com/Beneking102/bene-npm-scanner/actions/workflows/ci.yml/badge.svg)
![License: BUSL-1.1](https://img.shields.io/badge/license-BUSL--1.1-blue)

## What it does

- Reads `package-lock.json` (version 1, 2 and 3), `npm-shrinkwrap.json` and `package.json`, up to 5000 packages per scan
- Finds nested packages, workspaces and aliases (`npm:real-name@1.0.0`)
- Shows severity, CVSS score, advisory text and sources for every finding
- Marks versions that contain malicious code
- Suggests a version to update to, and looks that version up as well before suggesting it
- Lists everything it could not check instead of leaving it out silently

The results for two real lock files were compared with `npm audit`: both report the same advisories.

## What it cannot tell you

- Only published vulnerabilities and reported malware are known. A clean result is not a guarantee.
- It does not know whether your code uses the affected part of a package.
- A `package.json` contains version ranges. The scanner checks the lowest version a range allows and marks the result as an estimate. Use the lock file for an exact answer.
- Packages from Git, local folders or web addresses cannot be looked up.

## Privacy

The scanner is a static website without a server of its own. Your browser reads the file and sends only the names and versions of the packages, directly to OSV.dev. Internal package names are part of that request, so remove them first if they are secret. There are no cookies, no analytics and no other external requests.

## Security

| Topic | Implementation |
|---|---|
| Content Security Policy | `default-src 'none'`, scripts, styles and fonts only from this website, connections only to `api.osv.dev` |
| Attack surface | Finished files only, no server code, no database, no accounts |
| Input | Strict checks of names and versions before anything is sent |
| Output | Advisory text is shown as text and never as HTML, links have to start with `https:` |
| Errors | If the database does not answer, the scan fails visibly and never reports a clean result |
| Dependencies | React, React DOM, semver and three fonts. `npm audit` runs with every change and every Monday |

Please report security problems to contact@benedikt-pkr.info.

## Run it yourself

Requires Node.js 22.18 or newer.

```bash
git clone https://github.com/Beneking102/bene-npm-scanner.git
cd bene-npm-scanner
npm install
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run build` | Writes the finished website to `dist` |
| `npm test` | Unit tests |
| `npm run lint`, `npm run type-check` | Code checks |

The folder `dist` runs on any static host. `public/_headers` sets the security headers on Cloudflare Pages and Netlify, other hosts need the same values in their own configuration.

For scripts, use `npm audit` or the [OSV.dev API](https://google.github.io/osv.dev/api/) directly.

## Project structure

| Path | Content |
|---|---|
| `src/lib/manifest.ts` | Reads the npm files |
| `src/lib/osv.ts`, `advisory.ts`, `cvss.ts` | OSV.dev client and evaluation of advisories |
| `src/lib/scan.ts` | The scan itself and the suggested versions |
| `src/pages/`, `src/components/` | Website |
| `scripts/prerender.ts` | Turns every page into finished HTML during the build |

## Data and license

Advisories come from the [GitHub Advisory Database](https://github.com/github/advisory-database) (CC BY 4.0) and [OpenSSF Malicious Packages](https://github.com/ossf/malicious-packages) (Apache 2.0), delivered by OSV.dev. This project is not affiliated with npm, GitHub or Google.

The source code is available under the [Business Source License 1.1](LICENSE) and changes to the MIT License on 1 January 2028. © Benedikt Pankratz
