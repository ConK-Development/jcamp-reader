# jcamp-reader

Small, dependency-free JCAMP-DX reader for spectra, for browsers and Node 22 or later. MIT licensed.

Status: scaffold. The reader is not implemented yet.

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

## Limits

Defaults: 16 MiB input, 2,000,000 points per file. Errors never contain file contents.

## Install

Install from a git tag (`dist/` is committed):

```sh
npm install github:ConK-Development/jcamp-reader#v1.0.0
```

## Licence

MIT. See LICENSE and NOTICE.md for provenance and the test-data policy.
