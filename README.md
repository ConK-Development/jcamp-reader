# jcamp-reader

Small, dependency-free JCAMP-DX reader for spectra, for browsers and Node 22 or later. MIT licensed.

## What it reads

- `##XYDATA=(X++(Y..Y))` with AFFN, PAC, SQZ, DIF and DUP forms, mixed freely
- `##XYPOINTS=(XY..XY)`
- `##DATA TYPE=LINK` files (every child block, in order)

`##PEAK TABLE` and NTUPLES data are skipped.

## API

```ts
export interface JcampBlock {
  title: string;
  xUnits: string;
  yUnits: string;
  x: Float64Array;
  y: Float64Array;
}
export interface ReadOptions {
  maxPoints?: number;
  maxBytes?: number;
}
export class JcampError extends Error {
  code: "TOO_LARGE" | "NO_DATA" | "BAD_DATA";
}
export function readJcamp(
  input: ArrayBuffer | Uint8Array | string,
  options?: ReadOptions,
): JcampBlock[];
```

## Usage

```ts
import { readJcamp, JcampError } from "jcamp-reader";

try {
  const blocks = readJcamp(bytesOrText); // ArrayBuffer | Uint8Array | string
  for (const { title, xUnits, yUnits, x, y } of blocks) {
    // x and y are Float64Array of equal length
  }
} catch (e) {
  if (e instanceof JcampError)
    console.warn(e.code); // TOO_LARGE | NO_DATA | BAD_DATA
  else throw e;
}
```

`readJcamp` returns every data block in document order: one for a plain file, the children of a LINK file. It throws
`JcampError` on input it cannot make sense of; error messages never contain file content.

## Behaviour

- Input is decoded as UTF-8 (invalid bytes do not throw). Lines end with CRLF, LF or CR. A leading BOM is ignored.
- Labels are `##LABEL=value`, normalised to upper case without spaces, dashes, slashes or underscores
  (`##DATA TYPE`, `##DATATYPE` and `##X_UNITS` all match). Values may continue on following lines. `$$` starts a
  comment to the end of the line.
- Header numbers accept a decimal comma when there is no dot (`##FIRSTX=4000,5`). A header number that is not a
  number is a `BAD_DATA` error.
- A LINK file (`##DATA TYPE=LINK`) yields one block per child (`##TITLE=` ... `##END=`). Children do not inherit
  the LINK header's values. Nesting deeper than a LINK with child blocks is a `BAD_DATA` error.
- `##XYDATA=(X++(Y..Y))`: AFFN, PAC, SQZ, DIF and DUP, mixed freely on any line.
  - AFFN numbers are separated by spaces or commas, or by a sign (`100-5` is 100 then -5). A signed exponent
    (`1.2E-3`) is one number. An unsigned `E` or `e` after a number is the SQZ digit, so an abscissa can be glued to
    a Y value (`1728.859E602`).
  - SQZ: `@`=0, `A`-`I`=1..9, `a`-`i`=-1..-9 as the leading digit and sign.
  - DIF: `%`=0, `J`-`R`=1..9, `j`-`r`=-1..-9: previous value plus the difference.
  - DUP: `S`-`Z`=1..8 and `s`=9 start a count (more digits may follow, so `S0` is 10): the previous token, value or
    difference, is repeated until the count is reached.
  - `?` is a missing value and reads as `NaN`.
  - The first number on each line is its X (abscissa check), not a Y value.
  - When the previous line ended with a DIF value (including DIF then DUP), the first Y of the next line repeats it.
    It is checked against the running value and dropped; a mismatch is a `BAD_DATA` error. Integers must match
    exactly; otherwise the tolerance is the largest of 1e-9 relative, 1e-9 of the largest |Y| so far, and an
    absolute 1e-12. A lone wrong check on the final data line cannot be verified and is dropped.
- x for `(X++(Y..Y))` is evenly spaced from FIRSTX to LASTX over the decoded point count. FIRSTX and LASTX are in
  real units, so XFACTOR is not applied to them. Without FIRSTX/LASTX the line abscissae times XFACTOR are used; with
  only one abscissa and several points, `##DELTAX=` gives the step, otherwise (or if DELTAX is 0 or not finite) it is
  a `BAD_DATA` error. If `##NPOINTS` is present and the decoded point count of the table differs, that is a
  `BAD_DATA` error. Each table is checked against the `##NPOINTS` that precedes it (it is not applied to later tables
  or to PEAK TABLE and NTUPLES sections). A decimal-comma data line is caught this way only when `##NPOINTS` is
  present.
- y is the decoded value times YFACTOR (default 1).
- `##XYPOINTS=(XY..XY)`: pairs times XFACTOR and YFACTOR.
- `##PEAK TABLE` data is skipped (no block). NTUPLES tables are not read in 1.x: a file that holds its spectrum only
  in NTUPLES gives a `NO_DATA` error. A file with no spectrum at all is a `NO_DATA` error.
- Header numbers (FIRSTX, LASTX, XFACTOR, YFACTOR, DELTAX, NPOINTS) read the first token, so `4000.0 cm-1` is 4000. An
  unusable value is a `BAD_DATA` error only when that header is needed; an unusable DELTAX or NPOINTS that is not
  needed is ignored.
- A block without `##END=` (a truncated file) is a `BAD_DATA` error, except that a single outermost block whose every data
  table has a decoded count that equals the `##NPOINTS` before it is accepted as complete, provided the text ends with a line break
  or another record follows the table (otherwise the last data line may be cut). A header number whose first token is
  followed by a token that begins with a number (`1 024.5`, `1 000`, `1 000cm`) is a `BAD_DATA` error when needed;
  other trailing text is ignored (`µm`, `+/- 0.1`), and the only exemption is a reciprocal unit, `1/` followed by a letter, such as `1/CM`.
- Labels may be indented. A `##=` comment record is ignored (inside a data table it does not end the table; elsewhere
  its continuation lines are dropped). `##END NTUPLES=` closes an NTUPLES section, not the block.
- Records after the outermost `##END=` are ignored; a new `##TITLE=` starts another block. A data table there without
  a `##TITLE=` is a `BAD_DATA` error.

## Limits

| Option      | Default   | Meaning                                                                         |
| ----------- | --------- | ------------------------------------------------------------------------------- |
| `maxBytes`  | 16 MiB    | Input size. For string input it counts characters. Over the limit: `TOO_LARGE`. |
| `maxPoints` | 2,000,000 | Decoded points per file, counted while decoding. Over the limit: `TOO_LARGE`.   |

A huge DUP count (for example `S999999999999`) throws `TOO_LARGE` before any memory is allocated for it. Labels are
kept in a `Map`, so label names such as `__proto__` cannot pollute prototypes. There are no runtime dependencies and
no browser- or Node-only APIs besides `TextDecoder`.

## Tests

`npm test` runs the unit tests, a differential test against jcampconverter 10.0.2 (MIT, a dev dependency only,
never shipped) over generated spectra, and a check that the committed `dist/` matches a fresh `npm run build`.
Run `npm run build` and commit `dist/` after changing `src/`.

An optional corpus test reads every `.jdx`, `.dx`, `.jcm`, `.jcamp` or `.jdf` file under a directory:

```sh
JCAMP_CORPUS_DIR=/path/to/files npm test
```

It is skipped when the variable is unset. All committed test data is invented and built inside the tests; third-party
test files (such as the IUPAC set, which carries no licence) are never committed.

## Install

Install from a git tag (`dist/` is committed). Release tags (`v*`) are protected: they cannot be moved or
deleted. For a dependency that cannot change under you, pin the tag's commit instead of the tag name:

```sh
# by tag
npm install github:ConK-Development/jcamp-reader#v1.1.0
# pinned to the tag's commit
npm install github:ConK-Development/jcamp-reader#<commit sha>
```

## Licence

MIT. The reader is written from the JCAMP-DX behaviour described above; no code is taken from
jcampconverter 11 or later (CC-BY-NC-SA-4.0) or from any GPL, LGPL, AGPL or CeCILL source. See LICENSE and NOTICE.md
for provenance and the test-data policy.
