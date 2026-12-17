/**
 * Opt-in corpus test. Set JCAMP_CORPUS_DIR to a local directory of JCAMP-DX
 * files (for example the IUPAC test files, which have no licence and are never
 * committed here). Skipped when the variable is unset.
 *
 * Every file must either parse or throw a JcampError (never anything else),
 * and, where jcampconverter 10.0.2 reads plain X++(Y..Y) data, the results
 * must match. NTUPLES files are not compared (we skip NTUPLES by design).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { convert } from "jcampconverter";
import { describe, expect, it } from "vitest";
import { JcampError, readJcamp } from "../src/index.js";

const dir = process.env["JCAMP_CORPUS_DIR"];
const EXTENSIONS = /\.(jdx|dx|jcm|jcamp|jdf)$/i;

function listFiles(root: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(root).sort()) {
    const path = join(root, name);
    const stat = statSync(path);
    if (stat.isDirectory()) out.push(...listFiles(path));
    else if (EXTENSIONS.test(name)) out.push(path);
  }
  return out;
}

/** XY spectra with more than one point that jcampconverter 10.0.2 reads, or [] when it cannot. */
function theirSpectra(bytes: Buffer): { x: number[]; y: number[] }[] {
  try {
    return convert(bytes)
      .flatten.flatMap((entry) => entry.spectra)
      .filter((s) => s.isXYdata)
      .map((s) => ({ x: s.data.x as number[], y: s.data.y as number[] }));
  } catch {
    return [];
  }
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-300;
}

describe.skipIf(!dir)("corpus (JCAMP_CORPUS_DIR)", () => {
  const files = dir ? listFiles(dir) : [];

  it("finds files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(file, () => {
      const bytes = readFileSync(file);
      let ours;
      try {
        ours = readJcamp(bytes);
      } catch (e) {
        expect(e).toBeInstanceOf(JcampError);
        // We may only reject what jcampconverter 10.0.2 cannot read as an XY
        // spectrum. NTUPLES and PEAK TABLE-only files are skipped by design.
        const raw = bytes.toString("latin1");
        const plain = /##\s*(XYDATA|XYPOINTS)\s*=/i.test(raw) && !/##\s*NTUPLES/i.test(raw);
        if (plain) {
          const readable = theirSpectra(bytes).filter((s) => s.y.length > 1);
          if (readable.length > 0) {
            throw new Error(
              `we reject a file jcampconverter reads (${readable.length} spectra): ${(e as Error).message}`,
              { cause: e },
            );
          }
        }
        return;
      }
      if (/##\s*NTUPLES/i.test(bytes.toString("latin1"))) return;

      const theirs = theirSpectra(bytes);
      if (theirs.length === 0) return;
      // jcampconverter turns NMR x in Hz into ppm (using the observe frequency and vendor offsets); we return the
      // file's own units, so for those files only y is compared.
      const text = bytes.toString("latin1");
      const compareX = !(/##\.OBSERVE\s*FREQUENCY=/i.test(text) && /##XUNITS=\s*HZ/i.test(text));

      expect(ours).toHaveLength(theirs.length);
      ours.forEach((o, k) => {
        const t = theirs[k]!;
        expect(o.y).toHaveLength(t.y.length);
        for (let i = 0; i < t.y.length; i++) {
          if (!close(o.y[i]!, t.y[i]!) && !(Number.isNaN(o.y[i]) && Number.isNaN(t.y[i]))) {
            throw new Error(`block ${k} y[${i}]: ${o.y[i]} vs ${t.y[i]}`);
          }
          if (compareX && !close(o.x[i]!, t.x[i]!)) {
            throw new Error(`block ${k} x[${i}]: ${o.x[i]} vs ${t.x[i]}`);
          }
        }
      });
    });
  }
});
