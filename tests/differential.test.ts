/**
 * Differential test against jcampconverter 10.0.2 (MIT, devDependency only).
 *
 * How 10.0.2 builds x for X++(Y..Y): x = FIRSTX + i * DELTAX with
 * DELTAX = (LASTX - FIRSTX) / (NPOINTS - 1) (the line abscissae are only used
 * for log messages), y = decoded value * YFACTOR, XFACTOR is not applied to
 * FIRSTX/LASTX. We use the decoded count instead of NPOINTS, so the two agree
 * exactly when NPOINTS is right, which these invented spectra always have. A
 * wrong NPOINTS, or a missing FIRSTX/LASTX, differs by design and is covered
 * in reader.test.ts instead.
 */
import { convert } from "jcampconverter";
import { describe, expect, it } from "vitest";
import { readJcamp } from "../src/index.js";
import { block, encodeXyData, link, type Style } from "./helpers/encode.js";

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Spectrum {
  text: string;
  title: string;
}

const STYLES: (Style | "mixed")[] = ["affn", "pac", "sqz", "dif", "mixed"];

function generate(rand: () => number, index: number): Spectrum {
  const int = (lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)]!;

  const n = int(2, 120);
  // Random walk with plateaus (so DUP runs occur) and the odd jump.
  const ys: number[] = [int(-500, 5000)];
  while (ys.length < n) {
    const prev = ys[ys.length - 1]!;
    const r = rand();
    if (r < 0.3) ys.push(prev);
    else if (r < 0.9) ys.push(prev + int(-40, 40));
    else ys.push(int(-3000, 30000));
  }

  const style = pick(STYLES);
  const styleSeed = int(0, 1_000_000);
  const mixedStyle = (i: number): Style =>
    (["affn", "pac", "sqz", "dif"] as const)[(styleSeed + i * 7 + (i >> 2)) % 4]!;

  const ascending = rand() < 0.5;
  const dx = pick([1, 2, 0.5, 1.9285, 3.857]);
  const x0 = int(400, 4000);
  const xFactor = pick([undefined, 1, 2, 0.5]);
  const yFactor = pick([undefined, 1, 0.5, 0.001, 2, 1e-4]);
  const signedDx = ascending ? dx : -dx;

  const data = encodeXyData(ys, {
    style: style === "mixed" ? mixedStyle : style,
    perLine: int(1, 14),
    x0,
    dx: signedDx,
    xFactor: xFactor ?? 1,
    dupRuns: rand() < 0.7,
  });
  if (rand() < 0.3) {
    for (let i = 0; i < data.length; i += 2) data[i] += " $$ note 12 34";
  }

  const lastX = x0 + (n - 1) * signedDx;
  const title = `Invented ${index}`;
  const text = block({
    title,
    xUnits: pick(["1/CM", "NANOMETERS"]),
    yUnits: pick(["ABSORBANCE", "TRANSMITTANCE"]),
    firstX: x0,
    lastX,
    npoints: n,
    xFactor,
    yFactor,
    data,
  });
  return { text, title };
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-300;
}

function jcampconverterBlocks(text: string): { x: number[]; y: number[] }[] {
  return convert(text).flatten.flatMap((entry) =>
    entry.spectra.map((s) => ({
      x: s.data.x as number[],
      y: s.data.y as number[],
    })),
  );
}

function expectSame(text: string): void {
  const ours = readJcamp(text);
  const theirs = jcampconverterBlocks(text);
  expect(ours).toHaveLength(theirs.length);
  ours.forEach((o, k) => {
    const t = theirs[k]!;
    expect(o.x).toHaveLength(t.x.length);
    expect(o.y).toHaveLength(t.y.length);
    for (let i = 0; i < o.x.length; i++) {
      if (!close(o.x[i]!, t.x[i]!)) {
        throw new Error(`x[${i}] differs: ${o.x[i]} vs ${t.x[i]}`);
      }
      if (!close(o.y[i]!, t.y[i]!)) {
        throw new Error(`y[${i}] differs: ${o.y[i]} vs ${t.y[i]}`);
      }
    }
  });
}

describe("differential vs jcampconverter 10.0.2", () => {
  it("matches on 400 generated spectra", () => {
    const rand = mulberry32(20261217);
    for (let i = 0; i < 400; i++) {
      const { text } = generate(rand, i);
      try {
        expectSame(text);
      } catch (e) {
        throw new Error(`case ${i} failed: ${(e as Error).message}\n${text}`, { cause: e });
      }
    }
  });

  it("matches on LINK files with two blocks", () => {
    const rand = mulberry32(42);
    for (let i = 0; i < 40; i++) {
      const a = generate(rand, i * 2);
      const b = generate(rand, i * 2 + 1);
      const text = link([a.text, b.text]);
      expectSame(text);
      expect(readJcamp(text).map((x) => x.title)).toEqual([a.title, b.title]);
    }
  });
});
