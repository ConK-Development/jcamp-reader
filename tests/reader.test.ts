import { describe, expect, it } from "vitest";
import { JcampError, readJcamp } from "../src/index.js";
import { block, dif, dup, encodeXyData, link, sqz } from "./helpers/encode.js";

/** Decode one table's Y values from raw data lines (header has no X range). */
function ys(data: string[], extra: Partial<Parameters<typeof block>[0]> = {}): number[] {
  const blocks = readJcamp(block({ data, firstX: 0, lastX: 1, ...extra }));
  expect(blocks).toHaveLength(1);
  return Array.from(blocks[0]!.y);
}

function thrown(fn: () => unknown): JcampError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(JcampError);
    return e as JcampError;
  }
  throw new Error("expected a JcampError");
}

describe("compression forms alone", () => {
  it("reads AFFN separated by spaces and commas", () => {
    expect(ys(["1 10 20 30", "4 40,50, 60"])).toEqual([10, 20, 30, 40, 50, 60]);
  });

  it("splits glued signs: 100-5 is 100 then -5", () => {
    expect(ys(["1 100-5+7"])).toEqual([100, -5, 7]);
  });

  it("reads signed exponent numbers as one value", () => {
    expect(ys(["1 1.2E-3 4E+2 -2.5e-1 7.5e+1"])).toEqual([1.2e-3, 400, -0.25, 75]);
  });

  it("treats an unsigned E/e after a number as SQZ, not an exponent", () => {
    // "1.5E3" is 1.5 then SQZ E3 (53); an abscissa glued to SQZ stays an X.
    expect(ys(["1 1.5E3"])).toEqual([1.5, 53]);
    // The abscissa stays an X (not 1728.859e602); E602 is a Y value.
    expect(ys(["1728.859E602 5", "1730.1e3 6"])).toEqual([5602, 5, -53, 6]);
  });

  it("reads PAC", () => {
    expect(ys(["1+10+20-30+0"])).toEqual([10, 20, -30, 0]);
  });

  it("reads every SQZ digit with its sign, and multi-digit values", () => {
    expect(ys(["1 @ A B C D E F G H I a b c d e f g h i A12 b34"])).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, -2, -3, -4, -5, -6, -7, -8, -9, 112, -234,
    ]);
  });

  it("reads every DIF digit with its sign", () => {
    // Start at 100, then add differences.
    const got = ys(["1 A00 % J K L M N O P Q R j k l m n o p q r"]);
    const diffs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, -2, -3, -4, -5, -6, -7, -8, -9];
    const want = [100];
    for (const d of diffs) want.push(want[want.length - 1]! + d);
    expect(got.slice(0, want.length)).toEqual(want.slice(0, got.length));
    // The line ends on a DIF value, so there is no check line: all kept.
    expect(got).toEqual(want);
  });

  it("reads DIF with multi-digit differences", () => {
    expect(ys(["1 A00 J23 k5"])).toEqual([100, 223, 198]);
  });

  it("DUP after SQZ repeats the value", () => {
    expect(ys(["1 B5 U"])).toEqual([25, 25, 25]);
  });

  it("DUP after DIF repeats the difference", () => {
    // A0 =10, J = +1, DUP V (4): three more +1
    expect(ys(["1 A0 J V"])).toEqual([10, 11, 12, 13, 14]);
  });

  it("reads a multi-digit DUP count (S0 is 10)", () => {
    const got = ys(["1 B S0"]);
    expect(got).toEqual(Array(10).fill(2));
    expect(ys(["1 B s0"])).toEqual(Array(90).fill(2));
    expect(ys(["1 B T5"])).toEqual(Array(25).fill(2));
  });
});

describe("mixed forms on one line", () => {
  it("mixes AFFN, PAC, SQZ, DIF and DUP", () => {
    // 5, 7, then PAC -3, SQZ 40, DIF +2, DUP 3 (two more +2), AFFN 9, ?
    expect(ys(["1 5 7-3 D0 K U 9 ?"])).toEqual([5, 7, -3, 40, 42, 44, 46, 9, NaN]);
  });

  it("starts a DIF after an AFFN value", () => {
    expect(ys(["1 100 K L"])).toEqual([100, 102, 105]);
  });
});

describe("missing values, comments and numbers", () => {
  it("reads ? as NaN, not an error", () => {
    const got = ys(["1 5 ? 7"]);
    expect(got[0]).toBe(5);
    expect(got[1]).toBeNaN();
    expect(got[2]).toBe(7);
  });

  it("DUP after ? repeats the missing value", () => {
    const got = ys(["1 ? U"]);
    expect(got).toHaveLength(3);
    expect(got.every((v) => Number.isNaN(v))).toBe(true);
  });

  it("ignores $$ comments mid-line and on their own line", () => {
    expect(ys(["$$ a comment line", "1 10 20 $$ trailing 99 98", "3 30 $$ more"])).toEqual([
      10, 20, 30,
    ]);
  });

  it("applies YFACTOR to Y", () => {
    expect(ys(["1 10 20 30"], { yFactor: 0.5 })).toEqual([5, 10, 15]);
  });
});

describe("header numbers and labels", () => {
  it("accepts a decimal comma in header numbers", () => {
    const [b] = readJcamp(
      block({
        data: ["1 1 2 3"],
        firstX: "4000,5",
        lastX: "4002,5",
        yFactor: "0,5",
      }),
    );
    expect(Array.from(b!.x)).toEqual([4000.5, 4001.5, 4002.5]);
    expect(Array.from(b!.y)).toEqual([0.5, 1, 1.5]);
  });

  it("rejects non-numeric header numbers with a JcampError", () => {
    const e = thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: "0x10", lastX: "5" })));
    expect(e.code).toBe("BAD_DATA");
  });

  it("normalises labels (case, spaces, dashes, underscores, slashes)", () => {
    const text = [
      "##title=Label test",
      "##X_UNITS=1/CM",
      "##Y UNITS=ABSORBANCE",
      "##Y-FACTOR=2",
      "##First X=10",
      "##last/x=12",
      "##XYDATA=(X++(Y..Y))",
      "10 1 2 3",
      "##END=",
    ].join("\n");
    const [b] = readJcamp(text);
    expect(b).toMatchObject({
      title: "Label test",
      xUnits: "1/CM",
      yUnits: "ABSORBANCE",
    });
    expect(Array.from(b!.x)).toEqual([10, 11, 12]);
    expect(Array.from(b!.y)).toEqual([2, 4, 6]);
  });

  it("continues text values on following lines and strips comments", () => {
    const text = [
      "##TITLE=First line $$ hidden",
      "second line",
      "##XYDATA=(X++(Y..Y))",
      "1 1",
      "##END=",
    ].join("\n");
    expect(readJcamp(text)[0]!.title).toBe("First line\nsecond line");
  });

  it("stores labels such as __proto__ without prototype pollution", () => {
    const text = [
      "##TITLE=Pollution test",
      "##FIRSTX=1",
      "##LASTX=2",
      "##__proto__=polluted",
      "##PROTO=x",
      "##CONSTRUCTOR=y",
      "##$__proto__=z",
      "##toString=q",
      "##XYDATA=(X++(Y..Y))",
      "1 1 2",
      "##END=",
    ].join("\n");
    const blocks = readJcamp(text);
    expect(blocks).toHaveLength(1);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(Object.keys(blocks[0]!).sort()).toEqual(["title", "x", "xUnits", "y", "yUnits"].sort());
  });
});

describe("X axis", () => {
  it("spaces x evenly from FIRSTX to LASTX, ascending", () => {
    const [b] = readJcamp(block({ data: ["1 1 2 3 4 5"], firstX: 400, lastX: 800, xFactor: 2 }));
    // XFACTOR is not applied to FIRSTX/LASTX
    expect(Array.from(b!.x)).toEqual([400, 500, 600, 700, 800]);
  });

  it("handles descending x", () => {
    const [b] = readJcamp(block({ data: ["1 1 2 3"], firstX: 4000, lastX: 3998 }));
    expect(Array.from(b!.x)).toEqual([4000, 3999, 3998]);
  });

  it("uses the line abscissae times XFACTOR without FIRSTX/LASTX", () => {
    const [b] = readJcamp(block({ data: ["10 1 2 3", "13 4 5 6"], xFactor: 2 }));
    expect(Array.from(b!.x)).toEqual([20, 22, 24, 26, 28, 30]);
  });

  it("uses the line abscissae after a DIF check line", () => {
    const data = encodeXyData([10, 12, 14, 16, 18, 20, 22], {
      style: "dif",
      perLine: 3,
      x0: 100,
      dx: 1,
    });
    const [b] = readJcamp(block({ data }));
    expect(Array.from(b!.x)).toEqual([100, 101, 102, 103, 104, 105, 106]);
  });

  it("reads when NPOINTS matches the decoded count", () => {
    const [b] = readJcamp(block({ data: ["1 1 2 3 4"], firstX: 0, lastX: 3, npoints: 4 }));
    expect(b!.y).toHaveLength(4);
    expect(Array.from(b!.x)).toEqual([0, 1, 2, 3]);
  });

  it("reads a single point", () => {
    const [b] = readJcamp(block({ data: ["5 7"], firstX: 5, lastX: 5 }));
    expect(Array.from(b!.x)).toEqual([5]);
    expect(Array.from(b!.y)).toEqual([7]);
  });
});

describe("DIF Y-check", () => {
  const expected = [10, 12, 14, 16, 18, 20, 22, 24];

  it("drops the repeated first Y after a DIF line end", () => {
    const data = encodeXyData(expected, { style: "dif", perLine: 3, x0: 0, dx: 1 });
    // sanity: the encoder emitted check values
    expect(data.length).toBeGreaterThan(3);
    expect(ys(data)).toEqual(expected);
  });

  it("drops it when the line ends with DIF then DUP", () => {
    const data = encodeXyData(expected, {
      style: "dif",
      perLine: 4,
      x0: 0,
      dx: 1,
      dupRuns: true,
    });
    expect(data.some((l) => /[S-Zs]\d*$/.test(l))).toBe(true);
    expect(ys(data)).toEqual(expected);
  });

  it("does not drop after a non-DIF line end", () => {
    const data = encodeXyData(expected, { style: "sqz", perLine: 3, x0: 0, dx: 1 });
    expect(ys(data)).toEqual(expected);
  });

  it("handles a final check line", () => {
    const data = ["0 " + sqz(100) + dif(5) + dif(-3), "2 " + sqz(102)];
    expect(ys(data)).toEqual([100, 105, 102]);
  });

  it("throws BAD_DATA when the check value differs from the previous last Y", () => {
    const e = thrown(() =>
      readJcamp(block({ data: ["0 " + sqz(100) + dif(5), "1 " + sqz(999) + dif(2)] })),
    );
    expect(e.code).toBe("BAD_DATA");
    expect(e.message).not.toMatch(/999/);
  });

  it("drops a wrong check on the final lone check line", () => {
    expect(ys(["0 " + sqz(100) + dif(5), "1 " + sqz(0)])).toEqual([100, 105]);
    expect(ys(["0 " + sqz(100) + dif(5), "1 " + sqz(999), "", "$$ end"])).toEqual([100, 105]);
  });

  it("still throws on a wrong check in the middle of the table", () => {
    const data = ["0 " + sqz(100) + dif(5), "1 " + sqz(999) + dif(2), "2 " + sqz(107)];
    expect(thrown(() => readJcamp(block({ data }))).code).toBe("BAD_DATA");
  });

  it("still throws on a wrong check followed by more values on the last line", () => {
    const data = ["0 " + sqz(100) + dif(5), "1 " + sqz(999) + dif(2)];
    expect(thrown(() => readJcamp(block({ data }))).code).toBe("BAD_DATA");
  });

  it("accepts a decimal DIF running value near zero against a check of 0", () => {
    // -0.3 + 0.1 + 0.1 + 0.1 is about 2.7e-17 in floating point, not exactly 0.
    const got = ys(["1 -0.3 %.1 %.1 %.1", "5 0 A"]);
    [-0.3, -0.2, -0.1, 0, 1].forEach((v, i) => expect(got[i]).toBeCloseTo(v, 12));
    expect(got).toHaveLength(5);
  });

  it("still throws on a genuine mismatch near zero", () => {
    const e = thrown(() => ys(["1 -0.3 %.1 %.1 %.1", "5 0.001 A"]));
    expect(e.code).toBe("BAD_DATA");
  });

  it("accepts a matching check value", () => {
    expect(ys(["0 " + sqz(100) + dif(5), "1 " + sqz(105) + dif(2)])).toEqual([100, 105, 107]);
  });

  it("does not apply a DIF-form check token to the running value", () => {
    expect(ys(["0 " + sqz(100) + dif(5), "1 " + dif(2) + dif(4)])).toEqual([100, 105, 109]);
  });

  it("keeps DUP helper output consistent", () => {
    expect(dup(10)).toBe("S0");
    expect(dup(9)).toBe("s");
    expect(dup(3)).toBe("U");
    expect(dif(-12)).toBe("j2");
  });
});

describe("XYPOINTS, PEAK TABLE and NTUPLES", () => {
  it("reads XYPOINTS pairs times XFACTOR and YFACTOR", () => {
    const text = block({
      data: ["1,10 2,20; 3 30", "4 , 40"],
      table: "XYPOINTS=(XY..XY)",
      xFactor: 2,
      yFactor: 0.5,
    });
    const [b] = readJcamp(text);
    expect(Array.from(b!.x)).toEqual([2, 4, 6, 8]);
    expect(Array.from(b!.y)).toEqual([5, 10, 15, 20]);
  });

  it("rejects an odd XYPOINTS value count", () => {
    const e = thrown(() => readJcamp(block({ data: ["1 2 3"], table: "XYPOINTS=(XY..XY)" })));
    expect(e.code).toBe("BAD_DATA");
  });

  it("skips PEAK TABLE (no block) and reports NO_DATA when nothing else", () => {
    const text = block({
      data: ["100,5 200,6"],
      table: "PEAK TABLE=(XY..XY)",
    });
    expect(thrown(() => readJcamp(text)).code).toBe("NO_DATA");
  });

  const ntuples = (endLine: string): string =>
    [
      "##TITLE=NT",
      "##DATA TYPE=NMR SPECTRUM",
      "##NTUPLES=NMR SPECTRUM",
      "##PAGE=N=1",
      "##DATA TABLE=(X++(R..R)), XYDATA",
      "1 1 2 3",
      "##XYDATA=(X++(Y..Y))",
      "1 9 9 9",
      endLine,
      "##FIRSTX=1",
      "##LASTX=3",
      "##XYDATA=(X++(Y..Y))",
      "1 7 8 9",
      "##END=",
    ].join("\n");

  it("skips NTUPLES data and keeps other blocks (##END NTUPLES=...)", () => {
    const plain = block({ data: ["1 4 5"], firstX: 1, lastX: 2, title: "Plain" });
    const blocks = readJcamp(link([ntuples("##END NTUPLES=NMR SPECTRUM"), plain]));
    // The NTUPLES table is skipped; the plain table after its end is read.
    expect(blocks.map((b) => Array.from(b.y))).toEqual([
      [7, 8, 9],
      [4, 5],
    ]);
  });

  it("still accepts the old ##END=NTUPLES form", () => {
    const plain = block({ data: ["1 4 5"], firstX: 1, lastX: 2, title: "Plain" });
    const blocks = readJcamp(link([ntuples("##END=NTUPLES"), plain]));
    expect(blocks.map((b) => Array.from(b.y))).toEqual([
      [7, 8, 9],
      [4, 5],
    ]);
  });
});

describe("LINK files", () => {
  it("returns each child in order without header leakage", () => {
    const a = block({
      title: "A",
      xUnits: "1/CM",
      yUnits: "ABSORBANCE",
      yFactor: 10,
      firstX: 1,
      lastX: 3,
      data: ["1 1 2 3"],
    });
    const b = block({
      title: "B",
      xUnits: "NANOMETERS",
      yUnits: "TRANSMITTANCE",
      firstX: 500,
      lastX: 502,
      data: ["500 4 5 6"],
    });
    const text = link([a, b], "Link title").replace(
      "##BLOCKS=2",
      "##BLOCKS=2\n##YFACTOR=1000\n##XUNITS=LEAK\n##FIRSTX=77",
    );
    const blocks = readJcamp(text);
    expect(blocks.map((x) => x.title)).toEqual(["A", "B"]);
    expect(Array.from(blocks[0]!.y)).toEqual([10, 20, 30]);
    // B has no YFACTOR of its own: the LINK header's 1000 must not leak in
    expect(Array.from(blocks[1]!.y)).toEqual([4, 5, 6]);
    expect(blocks[1]!.xUnits).toBe("NANOMETERS");
    expect(Array.from(blocks[1]!.x)).toEqual([500, 501, 502]);
  });

  it("allows a LINK with child blocks (depth 2) but nothing deeper", () => {
    const inner = block({ data: ["1 1 2"], firstX: 1, lastX: 2, title: "inner" });
    expect(readJcamp(link([inner], "outer"))).toHaveLength(1);
    const deep = link([link([inner], "mid")], "outer");
    const e = thrown(() => readJcamp(deep));
    expect(e.code).toBe("BAD_DATA");
  });
});

describe("limits", () => {
  const spectrum = block({ data: ["1 1 2 3 4 5 6 7 8 9 10"], firstX: 1, lastX: 10 });

  it("rejects input over maxBytes (string, Uint8Array, ArrayBuffer)", () => {
    expect(thrown(() => readJcamp(spectrum, { maxBytes: 20 })).code).toBe("TOO_LARGE");
    const bytes = new TextEncoder().encode(spectrum);
    expect(thrown(() => readJcamp(bytes, { maxBytes: 20 })).code).toBe("TOO_LARGE");
    expect(thrown(() => readJcamp(bytes.buffer as ArrayBuffer, { maxBytes: 20 })).code).toBe(
      "TOO_LARGE",
    );
    expect(readJcamp(bytes, { maxBytes: bytes.byteLength })).toHaveLength(1);
  });

  it("rejects more decoded points than maxPoints", () => {
    expect(thrown(() => readJcamp(spectrum, { maxPoints: 9 })).code).toBe("TOO_LARGE");
    expect(readJcamp(spectrum, { maxPoints: 10 })[0]!.y).toHaveLength(10);
  });

  it("counts points per file across blocks", () => {
    const text = link([spectrum, spectrum]);
    expect(thrown(() => readJcamp(text, { maxPoints: 15 })).code).toBe("TOO_LARGE");
    expect(readJcamp(text, { maxPoints: 20 })).toHaveLength(2);
  });

  it("throws on a huge DUP count before allocating", () => {
    // 10^15 repeats would exhaust memory if allocated.
    const text = block({ data: ["1 B S999999999999999"] });
    const started = Date.now();
    expect(thrown(() => readJcamp(text)).code).toBe("TOO_LARGE");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("bounds a DUP count by the remaining points", () => {
    const text = block({ data: ["1 B C D s"], firstX: 1, lastX: 11 });
    expect(thrown(() => readJcamp(text, { maxPoints: 10 })).code).toBe("TOO_LARGE");
    expect(readJcamp(text, { maxPoints: 11 })[0]!.y).toHaveLength(11);
  });

  it("defaults to 16 MiB and 2,000,000 points", () => {
    expect(thrown(() => readJcamp("#".repeat(16 * 1024 * 1024 + 1))).code).toBe("TOO_LARGE");
    // "B" plus a DUP count of N is N points in total.
    const at = (n: number): string => block({ data: [`1 B${dup(n)}`], firstX: 1, lastX: 2 });
    expect(thrown(() => readJcamp(at(2_000_001))).code).toBe("TOO_LARGE");
    expect(readJcamp(at(2_000_000))[0]!.y).toHaveLength(2_000_000);
  });
});

describe("bad input", () => {
  const SECRET = "ZXQSECRETCONTENT";

  it("throws JcampError for garbage without file content in the message", () => {
    const inputs = [
      "",
      SECRET,
      `${SECRET}\n##${SECRET}`,
      new Uint8Array([0, 255, 254, 1, 2, 3, 35, 35, 61]),
      `##TITLE=${SECRET}\n##XYDATA=(X++(Y..Y))\n1 ${SECRET}\n##END=`,
      `##TITLE=${SECRET}\n##XYDATA=(X++(Y..Y))\n1 !\n##END=`,
      `##TITLE=${SECRET}\n##XYDATA=${SECRET}\n1 1\n##END=`,
      `##TITLE=${SECRET}\n##XYPOINTS=(${SECRET})\n1 1\n##END=`,
      `##TITLE=${SECRET}\n##FIRSTX=${SECRET}\n##LASTX=1\n##XYDATA=(X++(Y..Y))\n1 1 2\n##END=`,
      `##TITLE=${SECRET}\n##XYDATA=(X++(Y..Y))\n1 S3\n##END=`,
      `##END=${SECRET}`,
    ];
    for (const input of inputs) {
      const e = thrown(() => readJcamp(input));
      expect(e.message).not.toContain(SECRET);
      expect(["NO_DATA", "BAD_DATA", "TOO_LARGE"]).toContain(e.code);
    }
  });

  it("throws on truncated input (no ##END)", () => {
    const full = block({ data: ["1 1 2 3 4 5"], firstX: 1, lastX: 5 });
    for (const cut of [10, 60, full.indexOf("##XYDATA") + 10, full.length - 8]) {
      const e = thrown(() => readJcamp(full.slice(0, cut)));
      expect(e).toBeInstanceOf(JcampError);
    }
  });

  it("throws NO_DATA for a header-only file", () => {
    const text = "##TITLE=x\n##JCAMP-DX=4.24\n##END=\n";
    expect(thrown(() => readJcamp(text)).code).toBe("NO_DATA");
  });

  it("rejects unsupported input types", () => {
    // @ts-expect-error deliberately wrong type
    expect(thrown(() => readJcamp(42)).code).toBe("BAD_DATA");
  });
});

describe("input forms", () => {
  const data = ["1 1 2 3"];
  const base = block({ data, firstX: 1, lastX: 3, title: "Caf\u00e9" });

  it("reads string, Uint8Array and ArrayBuffer alike", () => {
    const bytes = new TextEncoder().encode(base);
    for (const input of [base, bytes, bytes.buffer as ArrayBuffer]) {
      const [b] = readJcamp(input);
      expect(b!.title).toBe("Caf\u00e9");
      expect(Array.from(b!.y)).toEqual([1, 2, 3]);
    }
  });

  it("handles CRLF, CR and a BOM", () => {
    for (const eol of ["\r\n", "\r"]) {
      expect(readJcamp(base.replace(/\n/g, eol))[0]!.y).toHaveLength(3);
    }
    expect(readJcamp("\uFEFF" + base)[0]!.y).toHaveLength(3);
  });

  it("does not throw on invalid UTF-8", () => {
    const bytes = new TextEncoder().encode(base);
    const broken = new Uint8Array(bytes.length + 1);
    broken.set(bytes);
    broken[bytes.length] = 0xff;
    expect(readJcamp(broken)).toHaveLength(1);
  });

  it("reads a Uint8Array view with an offset", () => {
    const bytes = new TextEncoder().encode(base);
    const padded = new Uint8Array(bytes.length + 10);
    padded.set(bytes, 5);
    expect(readJcamp(padded.subarray(5, 5 + bytes.length))).toHaveLength(1);
  });
});

describe("number syntax and ReDoS", () => {
  const long = "1".repeat(200_000);

  it("rejects a long digit run with a bad tail in a header quickly", () => {
    const text = block({ data: ["1 1 2"], firstX: `${long}x`, lastX: 5 });
    const started = performance.now();
    expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("rejects a long digit run with a bad tail in XYPOINTS quickly", () => {
    const text = block({ data: [`1 ${long}x`], table: "XYPOINTS=(XY..XY)" });
    const started = performance.now();
    expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("keeps the same accepted header numbers", () => {
    for (const ok of ["1", "1.", "1.5", ".5", "-1.5e+3", "1e5", "+.5E-2"]) {
      const [b] = readJcamp(block({ data: ["1 1 2"], firstX: ok, lastX: 5 }));
      expect(b!.x[0]).toBe(Number(ok));
    }
  });

  it("keeps the same rejected header numbers", () => {
    for (const bad of ["x", "1..2", "."]) {
      expect(thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: bad, lastX: 5 }))).code).toBe(
        "BAD_DATA",
      );
    }
  });

  it("keeps the same accepted and rejected XYPOINTS numbers", () => {
    const ok = ["1", "1.", "1.5", ".5", "-1.5e+3", "1e5", "+.5E-2"];
    const [b] = readJcamp(
      block({ data: [ok.map((t) => `${t} ${t}`).join(" ")], table: "XYPOINTS=(XY..XY)" }),
    );
    expect(Array.from(b!.y)).toEqual(ok.map(Number));
    for (const bad of ["x", "1..2", "."]) {
      const text = block({ data: [`1 ${bad}`], table: "XYPOINTS=(XY..XY)" });
      expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
    }
  });
});

describe("comment records and indented labels", () => {
  it("does not end a data table at a ## comment record", () => {
    const text = [
      "##TITLE=T",
      "##XYDATA=(X++(Y..Y))",
      "1 1 2 3",
      "##= a comment record",
      "4 4 5 6",
      "##END=",
    ].join("\n");
    const [b] = readJcamp(text);
    expect(Array.from(b!.y)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("drops the continuation lines of a ## comment outside a table", () => {
    const text = [
      "##TITLE=t",
      "##FIRSTX=1",
      "##LASTX=3",
      "##= c",
      "second line",
      "##XYDATA=(X++(Y..Y))",
      "1 1 2 3",
      "##END=",
    ].join("\n");
    expect(readJcamp(text)[0]!.title).toBe("t");
    const withDelta = [
      "##TITLE=t",
      "##DELTAX=1",
      "##= comment",
      "second comment line",
      "##XYDATA=(X++(Y..Y))",
      "5 1 2 3",
      "##END=",
    ].join("\n");
    expect(Array.from(readJcamp(withDelta)[0]!.x)).toEqual([5, 6, 7]);
  });

  it("reads LDRs with leading whitespace before ##", () => {
    const text = [
      "   ##TITLE=Indented",
      "\t##XUNITS=1/CM",
      "  ##FIRSTX=1",
      "  ##LASTX=3",
      "  ##XYDATA=(X++(Y..Y))",
      "1 1 2 3",
      "  ##END=",
    ].join("\n");
    const [b] = readJcamp(text);
    expect(b!.title).toBe("Indented");
    expect(b!.xUnits).toBe("1/CM");
    expect(Array.from(b!.x)).toEqual([1, 2, 3]);
    expect(Array.from(b!.y)).toEqual([1, 2, 3]);
  });
});

describe("content after the outermost block end", () => {
  const one = block({ data: ["1 1 2 3"], firstX: 1, lastX: 3, title: "One" });
  const two = block({ data: ["1 4 5"], firstX: 1, lastX: 2, title: "Two" });

  it("ignores comment records, blank and comment lines, and stray records", () => {
    const text = `${one}##= trailing note\n\n$$ comment\n##JCAMP-DX=4.24\n##MAXY=5\n\n`;
    const blocks = readJcamp(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.title).toBe("One");
  });

  it("throws BAD_DATA for a data table after the end without a new TITLE", () => {
    const e = thrown(() => readJcamp(`${one}##XYDATA=(X++(Y..Y))\n1 1 2\n##END=\n`));
    expect(e.code).toBe("BAD_DATA");
    const p = thrown(() => readJcamp(`${one}##XYPOINTS=(XY..XY)\n1 1\n`));
    expect(p.code).toBe("BAD_DATA");
  });

  it("returns every block of concatenated files", () => {
    const blocks = readJcamp(`${one}\n${two}`);
    expect(blocks.map((b) => b.title)).toEqual(["One", "Two"]);
  });

  it("still throws when a block is open at the end of input", () => {
    const e = thrown(() => readJcamp(`${one}##TITLE=Three\n##XYDATA=(X++(Y..Y))\n1 1 2\n`));
    expect(e.code).toBe("BAD_DATA");
  });
});

describe("x without FIRSTX/LASTX", () => {
  it("uses DELTAX (real units) from the single line anchor", () => {
    const [b] = readJcamp(block({ data: ["10 1 2 3 4"], xFactor: 2, extra: ["##DELTAX=0.5"] }));
    expect(Array.from(b!.x)).toEqual([20, 20.5, 21, 21.5]);
  });

  it("throws BAD_DATA for one anchor, several points and no DELTAX", () => {
    const e = thrown(() => readJcamp(block({ data: ["10 1 2 3 4"] })));
    expect(e.code).toBe("BAD_DATA");
    expect(e.message).not.toMatch(/10/);
  });

  it("throws BAD_DATA when the DELTAX needed for the step is 0 or not finite", () => {
    for (const d of ["0", "-0", "Infinity", "abc"]) {
      const e = thrown(() => readJcamp(block({ data: ["10 1 2 3 4"], extra: [`##DELTAX=${d}`] })));
      expect(e.code).toBe("BAD_DATA");
    }
  });

  it("ignores a zero DELTAX when it is not needed for the step", () => {
    const [b] = readJcamp(
      block({ data: ["10 1 2 3 4"], firstX: 1, lastX: 4, extra: ["##DELTAX=0"] }),
    );
    expect(Array.from(b!.x)).toEqual([1, 2, 3, 4]);
  });

  it("accepts a single point with one anchor", () => {
    const [b] = readJcamp(block({ data: ["10 7"] }));
    expect(Array.from(b!.x)).toEqual([10]);
  });
});

describe("NPOINTS check", () => {
  it("rejects decimal-comma data lines that decode to twice the points", () => {
    const data = ["4000 0,1 0,2 0,3", "3997 0,4 0,5 0,6 0,7"];
    const e = thrown(() => readJcamp(block({ data, firstX: 4000, lastX: 3994, npoints: 7 })));
    expect(e.code).toBe("BAD_DATA");
  });

  it("rejects a table with dropped lines", () => {
    const data = ["1 1 2 3", "4 4 5 6"];
    const e = thrown(() => readJcamp(block({ data, firstX: 1, lastX: 9, npoints: 9 })));
    expect(e.code).toBe("BAD_DATA");
  });

  it("rejects a mismatched XYPOINTS table", () => {
    const e = thrown(() =>
      readJcamp(block({ data: ["1 1 2 2"], table: "XYPOINTS=(XY..XY)", npoints: 3 })),
    );
    expect(e.code).toBe("BAD_DATA");
  });

  it("reads a correct NPOINTS for XYDATA and XYPOINTS", () => {
    expect(readJcamp(block({ data: ["1 1 2 3"], firstX: 1, lastX: 3, npoints: 3 }))).toHaveLength(
      1,
    );
    expect(
      readJcamp(block({ data: ["1 1 2 2"], table: "XYPOINTS=(XY..XY)", npoints: 2 })),
    ).toHaveLength(1);
  });
});

describe("missing final ##END", () => {
  const full = block({ data: ["1 1 2 3", "4 4 5"], firstX: 1, lastX: 5, npoints: 5 });
  const noEnd = full.replace("##END=\n", "");

  it("accepts a single block whose data is complete by NPOINTS", () => {
    const [b] = readJcamp(noEnd);
    expect(Array.from(b!.y)).toEqual([1, 2, 3, 4, 5]);
  });

  it("still throws truncated when the data is short of NPOINTS", () => {
    const cut = noEnd.replace("4 4 5\n", "");
    expect(thrown(() => readJcamp(cut)).code).toBe("BAD_DATA");
  });

  it("still throws truncated without NPOINTS", () => {
    const e = thrown(() => readJcamp(noEnd.replace("##NPOINTS=5\n", "")));
    expect(e.message).toContain("truncated");
  });

  it("still throws when a LINK child is open", () => {
    const child = block({ data: ["1 1 2 3"], firstX: 1, lastX: 3, npoints: 3 });
    const text = link([child.replace("##END=\n", "")]).replace("##END=\n", "");
    expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
  });
});

describe("header numbers with trailing text", () => {
  it("reads the leading number of FIRSTX, LASTX, factors and NPOINTS", () => {
    const [b] = readJcamp(
      block({
        data: ["1 1 2 3"],
        firstX: "4000.0 cm-1",
        lastX: "4002.0 cm-1",
        xFactor: "1.0 (cm-1)",
        yFactor: "2.0 AU",
        npoints: "3 points" as unknown as number,
      }),
    );
    expect(Array.from(b!.x)).toEqual([4000, 4001, 4002]);
    expect(Array.from(b!.y)).toEqual([2, 4, 6]);
  });

  it("requires the number to be the first token", () => {
    const e = thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: "from 1.0", lastX: "5" })));
    expect(e.code).toBe("BAD_DATA");
    expect(e.message).toContain("Invalid number in header");
  });

  it("ignores unusable optional headers that are not needed", () => {
    const [b] = readJcamp(
      block({
        data: ["1 1 2 3"],
        firstX: 1,
        lastX: 3,
        npoints: "n/a" as unknown as number,
        extra: ["##DELTAX=abc"],
      }),
    );
    expect(b!.y).toHaveLength(3);
  });

  it("throws on an unusable DELTAX when it is needed", () => {
    const text = block({ data: ["1 1 2 3"], extra: ["##DELTAX=abc"] });
    const e = thrown(() => readJcamp(text));
    expect(e.message).toContain("Invalid number in header");
  });

  it("parses a long header value with trailing text quickly", () => {
    const text = block({ data: ["1 1 2"], firstX: `1.5 ${"x ".repeat(100_000)}`, lastX: 5 });
    const started = performance.now();
    readJcamp(text);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("NPOINTS is checked per table (1.1.1)", () => {
  const head = [
    "##TITLE=T",
    "##DATA TYPE=INFRARED SPECTRUM",
    "##FIRSTX=1",
    "##LASTX=3",
    "##NPOINTS=3",
    "##XYDATA=(X++(Y..Y))",
    "1 1 2 3",
  ];

  it("ignores a later PEAK TABLE NPOINTS", () => {
    const text = [...head, "##NPOINTS=1", "##PEAK TABLE=(XY..XY)", "2,5", "##END=", ""].join("\n");
    expect(Array.from(readJcamp(text)[0]!.y)).toEqual([1, 2, 3]);
  });

  it("ignores NPOINTS inside an NTUPLES section", () => {
    const text = [
      ...head,
      "##NTUPLES=NMR SPECTRUM",
      "##PAGE=N=1",
      "##NPOINTS=5",
      "##DATA TABLE=(X++(R..R)), XYDATA",
      "1 1 2 3 4 5",
      "##END NTUPLES=NMR SPECTRUM",
      "##END=",
      "",
    ].join("\n");
    expect(Array.from(readJcamp(text)[0]!.y)).toEqual([1, 2, 3]);
  });

  it("applies the block NPOINTS only to the table it precedes", () => {
    const text = [...head, "##XYPOINTS=(XY..XY)", "1,5 2,6", "##END=", ""].join("\n");
    const blocks = readJcamp(text);
    expect(blocks.map((b) => b.y.length)).toEqual([3, 2]);
  });

  it("still rejects a mismatch on the table an NPOINTS precedes", () => {
    const text = head.join("\n").replace("NPOINTS=3", "NPOINTS=4") + "\n##END=\n";
    expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
  });

  it("skips an empty table before the count check", () => {
    const empty = [
      "##TITLE=E",
      "##DATA TYPE=INFRARED SPECTRUM",
      "##NPOINTS=3",
      "##XYDATA=(X++(Y..Y))",
      "##XYPOINTS=(XY..XY)",
      "1,5 2,6",
      "##END=",
      "",
    ].join("\n");
    const blocks = readJcamp(empty);
    expect(blocks).toHaveLength(1);
    expect(Array.from(blocks[0]!.y)).toEqual([5, 6]);
  });

  it("skips an empty placeholder table in a LINK", () => {
    const child = [
      "##TITLE=E",
      "##DATA TYPE=INFRARED SPECTRUM",
      "##NPOINTS=3",
      "##XYDATA=(X++(Y..Y))",
      "##END=",
      "",
    ].join("\n");
    const good = block({ data: ["1,5 2,6"], table: "XYPOINTS=(XY..XY)", npoints: 2 });
    const blocks = readJcamp(link([child, good]));
    expect(blocks).toHaveLength(1);
    expect(Array.from(blocks[0]!.y)).toEqual([5, 6]);
  });
});

describe("missing ##END needs a complete last line (1.1.1)", () => {
  const text = (tail: string): string =>
    [
      "##TITLE=T",
      "##DATA TYPE=INFRARED SPECTRUM",
      "##FIRSTX=1",
      "##LASTX=3",
      "##NPOINTS=3",
      "##XYDATA=(X++(Y..Y))",
      tail,
    ].join("\n");

  it("throws truncated when the last data line may be cut", () => {
    const e = thrown(() => readJcamp(text("1 10 20 30")));
    expect(e.message).toContain("truncated");
  });

  it("reads when the last data line ends with a line break", () => {
    expect(Array.from(readJcamp(text("1 10 20 30\n"))[0]!.y)).toEqual([10, 20, 30]);
  });
});

describe("header numbers reject a second numeric token (1.1.1)", () => {
  it("throws for a grouped number such as 1 024.5 when needed", () => {
    const e = thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: "1 024.5", lastX: 5 })));
    expect(e.message).toContain("Invalid number in header");
    expect(
      thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: 1, lastX: "1 000" }))).code,
    ).toBe("BAD_DATA");
  });

  it("still allows trailing text that is not a number", () => {
    const oks = [
      "4000 cm-1",
      "1.0 (cm-1)",
      "2 %",
      "3 /cm",
      "4 -ish",
      "5 $$ note",
      "4000.0 1/CM",
      "1.5 \u00b5m",
      "25 \u00b0C",
      "1.0 \u00c5",
      "1.0 [cm-1]",
      "1.0 'x'",
      "1.0 ;",
      "1.0 _x",
      "1.0 +/- 0.1",
      "1.0 1/CM and 2",
      "1 +1/CM",
      "1e5 1/s",
      "1.0 1/\u00b5m",
      "1.0 1/s",
    ];
    for (const ok of oks) {
      expect(readJcamp(block({ data: ["1 1 2"], firstX: ok, lastX: 9 }))).toHaveLength(1);
    }
    const x = readJcamp(block({ data: ["1 1 2"], firstX: "4000.0 1/CM", lastX: 4001 }))[0]!.x;
    expect(Array.from(x)).toEqual([4000, 4001]);
  });

  it("throws when the next token begins with a number", () => {
    const bads = [
      "1 024.5",
      "1 000",
      "1.0 -2",
      "1.0 +3",
      "1.0 .5",
      "1 1e3",
      "1 2,5",
      "1 000cm",
      "1 000cm-1",
      "1 000.0cm-1",
      "1 024.5x",
      "1 024.5;",
      "1 1,000.5",
      "1 2,5,6",
      "1 000/CM",
      "1 024.5/CM",
      "1 2/3",
      "1 1E3/CM",
      "1 1.5/CM",
      "1 11/CM",
      "1 1/2",
      "5 1/2 mm",
      "1 +1/2",
      "1 1/1000",
      "1 1/0.5",
      "1 1//CM",
      "1 +1/+1",
      "1 \u00bd",
      "1 \u0663",
      "1 \uff11\uff12",
      "1 +\u00bd",
    ];
    for (const bad of bads) {
      expect(thrown(() => readJcamp(block({ data: ["1 1 2"], firstX: bad, lastX: 9 }))).code).toBe(
        "BAD_DATA",
      );
    }
  });

  it("stays linear on a very long second numeric token", () => {
    for (const tail of ["/", "/CM", "x"]) {
      const text = block({
        data: ["1 1 2"],
        firstX: `1 ${"1".repeat(1_000_000)}${tail}`,
        lastX: 5,
      });
      const started = performance.now();
      expect(thrown(() => readJcamp(text)).code).toBe("BAD_DATA");
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });
});
