import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(js|d\.ts)$/.test(f))
    .sort();
}

it("committed dist/ matches a fresh build (run `npm run build` and commit)", () => {
  const out = mkdtempSync(join(tmpdir(), "jcamp-reader-dist-"));
  try {
    const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
    const run = spawnSync(process.execPath, [tsc, "-p", "tsconfig.build.json", "--outDir", out], {
      cwd: root,
      encoding: "utf8",
    });
    expect(run.status, run.stdout + run.stderr).toBe(0);

    const fresh = files(out);
    expect(fresh.length).toBeGreaterThan(0);
    expect(files(join(root, "dist"))).toEqual(fresh);
    for (const f of fresh) {
      expect(readFileSync(join(root, "dist", f), "utf8"), f).toBe(
        readFileSync(join(out, f), "utf8"),
      );
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 60_000);
