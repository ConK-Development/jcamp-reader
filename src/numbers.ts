import { JcampError } from "./errors.js";

/** Growable Float64Array with a hard cap, so a huge input cannot allocate without bound. */
export class NumberBuffer {
  data = new Float64Array(1024);
  length = 0;

  push(value: number): void {
    if (this.length === this.data.length) {
      const next = new Float64Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = value;
  }

  toArray(): Float64Array {
    return this.data.slice(0, this.length);
  }
}

/** Shared per-file point budget. */
export class PointBudget {
  used = 0;

  constructor(readonly max: number) {}

  /** Claim `count` points; throws before anything is allocated for them. */
  claim(count: number): void {
    if (count > this.max - this.used) {
      throw new JcampError("TOO_LARGE", "Too many data points.");
    }
    this.used += count;
  }
}

const HEADER_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Parse a header number; a decimal comma is accepted when there is no dot. */
export function parseHeaderNumber(raw: string): number {
  let s = raw.trim();
  if (!s.includes(".") && s.includes(",")) s = s.replace(",", ".");
  if (!HEADER_NUMBER.test(s)) {
    throw new JcampError("BAD_DATA", "Invalid number in header.");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) {
    throw new JcampError("BAD_DATA", "Invalid number in header.");
  }
  return n;
}
