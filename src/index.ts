export interface JcampBlock {
  title: string;
  xUnits: string;
  yUnits: string;
  x: Float64Array;
  y: Float64Array;
}

export interface ReadOptions {
  /** Maximum decoded points per file. Default 2,000,000. */
  maxPoints?: number;
  /** Maximum input size in bytes. Default 16 MiB. */
  maxBytes?: number;
}

export type JcampErrorCode = "TOO_LARGE" | "NO_DATA" | "BAD_DATA";

export class JcampError extends Error {
  code: JcampErrorCode;

  constructor(code: JcampErrorCode, message: string) {
    super(message);
    this.name = "JcampError";
    this.code = code;
  }
}

export function readJcamp(
  _input: ArrayBuffer | Uint8Array | string,
  _options?: ReadOptions,
): JcampBlock[] {
  throw new Error("not implemented");
}
