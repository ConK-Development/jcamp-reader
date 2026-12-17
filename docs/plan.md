# jcamp-reader: plan

Owner approved 2026-12-17: our own JCAMP-DX reader as a public MIT repo in ConK-Development, installed by apps
from a git tag (`github:ConK-Development/jcamp-reader#v1.1.0`), CI on GitHub-hosted runners (never the org's
self-hosted runners: public repo). First consumer: ConK-Development/drug-checking-app
(`src/lib/scan-files/spectrum.ts`, which today uses jcampconverter 10.0.2).

Why: jcampconverter 11 and later are CC-BY-NC-SA-4.0 (non-commercial, Zakodium Sarl); 10.0.2 is the last MIT
release and gets no fixes; no other permissive, maintained, browser-ready JS reader exists.

## Licence rules

- Our code is MIT (LICENSE, copyright ConK-Development).
- Write from the spec behaviour below. Never copy code from jcampconverter 11+ or from any GPL/LGPL/AGPL/CeCILL
  source (readJDX, JSpecView, nirs4all). The MIT Python `jcamp` (https://github.com/nzhagen/jcamp, Nathan Hagen)
  may be read as a reference; if code is closely adapted, keep its MIT notice in a comment.
- jcampconverter 10.0.2 (MIT) may be a devDependency for the differential test only; it must never be a runtime
  dependency.
- Committed test files are invented by us (built in tests). The IUPAC JCAMP-DX test files have no licence: never
  commit them. An opt-in local corpus test reads a directory from `JCAMP_CORPUS_DIR` and skips when it is unset.
  NOTICE.md says this.

## Package shape

- `"type": "module"`, `"exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`,
  `"types"`, `"files": ["dist"]`, `"sideEffects": false`, `"license": "MIT"`, `"repository"` the GitHub URL,
  `"engines": { "node": ">=22" }`, zero runtime dependencies, no install/prepare/postinstall scripts.
- `dist/` (tsc output: .js + .d.ts) is COMMITTED, because apps install from a git tag and npm would otherwise need a
  build step. A test checks `dist/` matches a fresh build (CI fails if someone forgets to rebuild).
- `.npmrc` with `ignore-scripts=true`. No browser- or Node-only APIs in src beyond TextDecoder.
- Dev tooling: typescript, vitest, eslint (flat config, typescript-eslint), prettier; pinned exact versions.
- CI `.github/workflows/ci.yml`: on pull_request and push to main, `runs-on: ubuntu-latest`, Node 26 (and 22),
  `npm ci`, lint, typecheck, test, dist check. `permissions: contents: read`. Cancel outdated PR runs. Actions pinned
  by full SHA. Dependabot (npm + github-actions, weekly, minor/patch grouped, majors separate).
- README: what it reads, the API, limits, licence notes, how apps install it by tag.

## API

```ts
export interface JcampBlock { title: string; xUnits: string; yUnits: string; x: Float64Array; y: Float64Array; }
export interface ReadOptions { maxPoints?: number; maxBytes?: number; }
export class JcampError extends Error { code: "TOO_LARGE" | "NO_DATA" | "BAD_DATA"; }
export function readJcamp(input: ArrayBuffer | Uint8Array | string, options?: ReadOptions): JcampBlock[];
```
Returns every data block in document order (one for a plain file; the children of a LINK file). Throws JcampError
on input it cannot make sense of. Never puts file contents in an error message.

## Behaviour

1. Text: UTF-8 (fatal: false). Lines split on CRLF/LF/CR.
2. LDRs: `##LABEL=value`. Normalise labels (upper case; drop spaces, dashes, slashes, underscores) so
   `##DATA TYPE`, `##DATATYPE`, `##X_UNITS` match. Text values may continue on lines until the next `##`.
   `$$` starts a comment to end of line, on its own line or after data. Labels may be indented (whitespace before
   `##`). A `##=` comment record is ignored: outside a data table it is its own record, so its continuation lines
   are dropped; inside a data table only the `##=` line is skipped and the table continues. Store labels in a Map
   (no prototype pollution).
3. Header numbers accept a decimal comma when there is no dot.
4. Blocks: one block, or `##DATA TYPE=LINK` with child blocks each `##TITLE=` ... `##END=`. Children do not inherit
   the LINK header's values. Max nesting depth 2; deeper throws. Records after the outermost `##END=` are ignored,
   except that a new `##TITLE=` starts another block; an XYDATA/XYPOINTS table there without a new TITLE throws
   `BAD_DATA`. `##END NTUPLES=` closes an NTUPLES section and does not end the block.
5. `##XYDATA=(X++(Y..Y))` lines, forms mixed freely on any line:
   - AFFN: numbers separated by spaces, commas or a sign (`100-5` is 100 then -5); `1.2E-3` is one number.
   - PAC: `+`/`-` start a new value.
   - SQZ: `@`=0, `A`-`I`=1..9, `a`-`i`=-1..-9 as the leading digit and sign.
   - DIF: `%`=0, `J`-`R`=1..9, `j`-`r`=-1..-9: previous value + difference.
   - DUP: `S`-`Z`=1..8, `s`=9 as the leading digit of a count (more digits may follow: `S0`=10): repeat the
     previous token (value, or difference for DIF) count-1 more times.
   - `?` is a missing value: NaN, not an error.
   - The first number on each line is its X (abscissa check), not a Y.
   - DIF Y-check: when the previous line's last value was a DIF value (including "DIF then DUP"), the first Y of the
     next line repeats it. It is verified against the running value and dropped; a mismatch throws `BAD_DATA`.
     Integers must match exactly; otherwise the tolerance is the largest of 1e-9 of the two values, 1e-9 of the
     largest |Y| so far in the table, and an absolute 1e-12. A lone wrong check on the final data line cannot be
     verified, so it is dropped without a check.
6. X for `(X++(Y..Y))`: evenly spaced from FIRSTX to LASTX over the decoded Y count (FIRSTX/LASTX are already in
   real units; XFACTOR is not applied to them). Without FIRSTX/LASTX: the line X values times XFACTOR. NPOINTS is per table: the
   NPOINTS before each XY table must equal that table's decoded count, else `BAD_DATA` (1.1.0; fail closed); PEAK TABLE
   consumes the NPOINTS before it and NTUPLES labels are ignored.
   Header numbers read the first token (`4000.0 cm-1` is 4000); if the next token begins with a number
   (`1 024.5`, `1 000cm`) it throws, except a reciprocal unit, `1/` followed by a letter (such as `1/CM`, or `+1/CM`); other non-numeric trailing text (`µm`, `+/- 0.1`) is ignored; an unusable header
   throws only when needed. If a table has only one line abscissa and several
   points, use `##DELTAX=` (real units) as the step; without it, or with a zero or non-finite DELTAX, throw
   `BAD_DATA`.
7. Y: decoded values times YFACTOR (default 1).
8. `##XYPOINTS=(XY..XY)`: pairs times XFACTOR and YFACTOR. `##PEAK TABLE` and NTUPLES: skipped (no block); NTUPLES tables are not read in 1.x, so a file holding its spectrum
   only there gives `NO_DATA`. A missing final `##END=` is accepted only when every data table's decoded count equals
   the NPOINTS before it and the text ends with a line break after the last data line or another record follows (1.1.0).
9. Limits: maxBytes default 16 MiB, maxPoints default 2,000,000 per file (counted while decoding, so a huge DUP
   count throws before allocating), DUP count bounded by remaining points. No regex with nested quantifiers.

## Steps (implementer)

Dispatch 1, scaffold (no node_modules yet): package.json with exact devDependency pins, lockfile with
`npm install --package-lock-only`, tsconfig.json + tsconfig.build.json, vitest config, eslint and prettier config,
.npmrc, .gitignore, CI workflow, dependabot.yml, README skeleton, NOTICE.md, and the `src/index.ts` API stubs that
throw "not implemented". Commit.

The main session then runs `npm ci` in the primary checkout (on this branch).

Dispatch 2, the reader, test first (node_modules copied with `cp -cR` from the primary checkout; never install in a
worktree):
1. Failing unit tests for every behaviour rule and limit above, with invented data; then the reader.
2. Differential test: generate many invented spectra (absorbance, transmittance, YFACTOR/XFACTOR variants,
   ascending and descending x, each compression form, mixed forms, LINK with two blocks) as JCAMP text, run both our
   reader and jcampconverter 10.0.2 `convert()`, and require equal x and y within 1e-9 relative. Any difference:
   stop and report the case; do not bend the test.
3. Opt-in corpus test (`JCAMP_CORPUS_DIR`): every file parses or throws JcampError, never anything else, and, where
   jcampconverter reads it, the results match.
4. Build `dist/`, the dist-matches-build test, README complete.

Then review, the main session runs the local IUPAC corpus once (downloaded to the scratchpad, not committed), PR,
owner OK, merge, tag v1.0.0.

## Then: drug-checking-app switch (its own branch and plan file)

`"jcamp-reader": "github:ConK-Development/jcamp-reader#v1.1.0"`; spectrum.ts uses `readJcamp`; jcampconverter
removed; CLAUDE.md Tools and docs updated; all existing scan-file tests and e2e pass unchanged.
