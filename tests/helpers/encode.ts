/** Test-only JCAMP-DX encoder for invented data. */

export type Style = "affn" | "pac" | "sqz" | "dif";

const SQZ_POS = "@ABCDEFGHI";
const SQZ_NEG = "@abcdefghi";
const DIF_POS = "%JKLMNOPQR";
const DIF_NEG = "%jklmnopqr";

function compressed(value: number, pos: string, neg: string): string {
  const s = String(Math.abs(value));
  const lead = Number(s[0]);
  return (value < 0 ? neg : pos)[lead] + s.slice(1);
}

export const sqz = (v: number): string => compressed(v, SQZ_POS, SQZ_NEG);
export const dif = (v: number): string => compressed(v, DIF_POS, DIF_NEG);

export function dup(count: number): string {
  const s = String(count);
  const lead = Number(s[0]);
  return (lead === 9 ? "s" : "STUVWXYZ"[lead - 1]!) + s.slice(1);
}

const pac = (v: number): string => (v < 0 ? "-" : "+") + String(Math.abs(v));

export interface EncodeOptions {
  style: Style | ((index: number) => Style);
  perLine: number;
  /** X of the first point, in real units. */
  x0: number;
  dx: number;
  xFactor?: number;
  dupRuns?: boolean;
}

/** Encode integer Y values as XYDATA lines (X++(Y..Y)). */
export function encodeXyData(ys: readonly number[], opts: EncodeOptions): string[] {
  const xf = opts.xFactor ?? 1;
  const styleAt = (i: number): Style => {
    const s = typeof opts.style === "function" ? opts.style(i) : opts.style;
    return s === "dif" && i === 0 ? "sqz" : s;
  };
  const xLabel = (i: number): string => String((opts.x0 + i * opts.dx) / xf);
  const lines: string[] = [];
  let i = 0;
  let lastWasDif = false;
  while (i < ys.length) {
    let line = lastWasDif ? `${xLabel(i - 1)} ${sqz(ys[i - 1]!)}` : xLabel(i);
    const lineStart = i;
    while (i < ys.length && i - lineStart < opts.perLine) {
      const style = styleAt(i);
      const value = style === "dif" ? ys[i]! - ys[i - 1]! : ys[i]!;
      let j = i + 1;
      if (opts.dupRuns && (style === "sqz" || style === "dif")) {
        while (
          j < ys.length &&
          j - lineStart < opts.perLine &&
          styleAt(j) === style &&
          (style === "dif" ? ys[j]! - ys[j - 1]! : ys[j]!) === value
        ) {
          j++;
        }
      }
      if (style === "affn") line += ` ${value}`;
      else if (style === "pac") line += pac(value);
      else if (style === "sqz") line += sqz(value);
      else line += dif(value);
      if (j - i > 1) line += dup(j - i);
      lastWasDif = style === "dif";
      i = j;
    }
    lines.push(line);
  }
  if (lastWasDif) {
    lines.push(`${xLabel(ys.length - 1)} ${sqz(ys[ys.length - 1]!)}`);
  }
  return lines;
}

export interface BlockOptions {
  title?: string;
  xUnits?: string;
  yUnits?: string;
  firstX?: number | string;
  lastX?: number | string;
  npoints?: number;
  xFactor?: number | string;
  yFactor?: number | string;
  extra?: string[];
  data: string[];
  table?: string;
}

/** A complete plain JCAMP-DX block (header, table, ##END=). */
export function block(o: BlockOptions): string {
  const out = [
    `##TITLE=${o.title ?? "Invented spectrum"}`,
    "##JCAMP-DX=4.24",
    "##DATA TYPE=INFRARED SPECTRUM",
    `##XUNITS=${o.xUnits ?? "1/CM"}`,
    `##YUNITS=${o.yUnits ?? "ABSORBANCE"}`,
  ];
  if (o.xFactor !== undefined) out.push(`##XFACTOR=${o.xFactor}`);
  if (o.yFactor !== undefined) out.push(`##YFACTOR=${o.yFactor}`);
  if (o.firstX !== undefined) out.push(`##FIRSTX=${o.firstX}`);
  if (o.lastX !== undefined) out.push(`##LASTX=${o.lastX}`);
  if (o.npoints !== undefined) out.push(`##NPOINTS=${o.npoints}`);
  out.push(...(o.extra ?? []));
  out.push(`##${o.table ?? "XYDATA=(X++(Y..Y))"}`, ...o.data, "##END=");
  return out.join("\n") + "\n";
}

/** LINK wrapper around child blocks. */
export function link(children: string[], title = "Invented link file"): string {
  return (
    [
      `##TITLE=${title}`,
      "##JCAMP-DX=4.24",
      "##DATA TYPE=LINK",
      `##BLOCKS=${children.length}`,
      ...children,
      "##END=",
    ].join("\n") + "\n"
  );
}
