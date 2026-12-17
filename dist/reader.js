import { JcampError } from "./errors.js";
import { parseHeaderNumber, PointBudget } from "./numbers.js";
import { decodeXyData } from "./xydata.js";
import { decodeXyPoints } from "./xypoints.js";
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_MAX_POINTS = 2_000_000;
const MAX_DEPTH = 2;
const normalise = (label) => label.toUpperCase().replace(/[\s\-/_]/g, "");
const stripComment = (s) => {
    const cut = s.indexOf("$$");
    return cut >= 0 ? s.slice(0, cut) : s;
};
function toText(input, maxBytes) {
    if (typeof input === "string") {
        if (input.length > maxBytes)
            throw new JcampError("TOO_LARGE", "Input is too large.");
        return input;
    }
    let bytes;
    if (ArrayBuffer.isView(input)) {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    else if (Object.prototype.toString.call(input) === "[object ArrayBuffer]") {
        bytes = new Uint8Array(input);
    }
    else {
        throw new JcampError("BAD_DATA", "Unsupported input type.");
    }
    if (bytes.byteLength > maxBytes)
        throw new JcampError("TOO_LARGE", "Input is too large.");
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}
/**
 * Find the LDRs. Inside a data table a comment LDR (`##=`) is blanked out, so
 * it does not end the table. Elsewhere it is its own ignored record, so its
 * continuation lines are dropped. Leading whitespace before `##` is allowed.
 */
function scanRecords(lines) {
    const records = [];
    let current;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trimStart();
        if (trimmed.startsWith("##")) {
            const eq = trimmed.indexOf("=");
            const label = normalise(trimmed.slice(2, eq < 0 ? undefined : eq));
            if (label === "" && eq >= 0 && current && TABLE_LABELS.has(current.label)) {
                lines[i] = "";
                continue;
            }
            if (current)
                current.end = i;
            current = {
                label,
                value: eq < 0 ? "" : trimmed.slice(eq + 1),
                start: i + 1,
                end: lines.length,
            };
            records.push(current);
        }
    }
    return records;
}
function textValue(rec, lines) {
    const parts = [stripComment(rec.value).trim()];
    for (let i = rec.start; i < rec.end; i++) {
        parts.push(stripComment(lines[i]).trim());
    }
    return parts.join("\n").trim();
}
const TABLE_LABELS = new Set(["XYDATA", "XYPOINTS", "PEAKTABLE", "PEAKASSIGNMENTS", "DATATABLE"]);
/** A needed header: undefined when absent or empty, throws when unusable. */
function header(block, name) {
    const v = block.labels.get(name);
    if (v === undefined || v.trim() === "")
        return undefined;
    return parseHeaderNumber(v);
}
/** An optional header that may be ignored: undefined when absent or unusable. */
function optionalHeader(block, name) {
    try {
        return header(block, name);
    }
    catch {
        return undefined;
    }
}
function checkCount(expected, count) {
    if (expected !== undefined && expected !== count) {
        throw new JcampError("BAD_DATA", `NPOINTS is ${expected} but the table holds ${count} points.`);
    }
}
function buildX(n, firstX, lastX, xFactor, deltaX, lineX, lineIndex) {
    const x = new Float64Array(n);
    if (firstX !== undefined && lastX !== undefined) {
        if (n === 1)
            x[0] = firstX;
        else {
            const step = (lastX - firstX) / (n - 1);
            for (let i = 0; i < n; i++)
                x[i] = firstX + i * step;
        }
        return x;
    }
    // No FIRSTX/LASTX: use the line abscissae, interpolating inside each line.
    const idx = [];
    const val = [];
    for (let k = 0; k < lineX.length; k++) {
        const at = lineIndex[k];
        if (at < 0 || at >= n)
            continue;
        if (idx.length > 0 && at <= idx[idx.length - 1])
            continue;
        idx.push(at);
        val.push(lineX[k] * xFactor);
    }
    if (idx.length === 0)
        throw new JcampError("BAD_DATA", "No abscissa values.");
    // One anchor cannot give a step: DELTAX (real units) or nothing.
    let step = xFactor;
    if (idx.length === 1 && n > 1) {
        const dx = deltaX();
        if (dx === undefined) {
            throw new JcampError("BAD_DATA", "Cannot determine the abscissa spacing.");
        }
        if (!Number.isFinite(dx) || dx === 0)
            throw new JcampError("BAD_DATA", "Invalid DELTAX.");
        step = dx;
    }
    let seg = 0;
    for (let i = 0; i < n; i++) {
        while (seg + 1 < idx.length && i >= idx[seg + 1])
            seg++;
        if (seg + 1 < idx.length) {
            step =
                (val[seg + 1] - val[seg]) /
                    (idx[seg + 1] - idx[seg]);
        }
        x[i] = val[seg] + (i - idx[seg]) * step;
    }
    return x;
}
function finishBlock(block, lines, budget, out) {
    const title = block.labels.get("TITLE") ?? "";
    const xUnits = block.labels.get("XUNITS") ?? "";
    const yUnits = block.labels.get("YUNITS") ?? "";
    for (const table of block.tables) {
        const dataLines = lines.slice(table.rec.start, table.rec.end);
        const yFactor = header(block, "YFACTOR") ?? 1;
        if (table.kind === "xydata") {
            const decoded = decodeXyData(dataLines, budget);
            const n = decoded.y.length;
            if (n === 0)
                continue;
            checkCount(table.npoints, n);
            const xFactor = header(block, "XFACTOR") ?? 1;
            const y = decoded.y;
            for (let i = 0; i < n; i++)
                y[i] = y[i] * yFactor;
            const x = buildX(n, header(block, "FIRSTX"), header(block, "LASTX"), xFactor, () => header(block, "DELTAX"), decoded.lineX, decoded.lineIndex);
            out.push({ title, xUnits, yUnits, x, y });
        }
        else {
            const { x, y } = decodeXyPoints(dataLines, budget);
            if (x.length === 0)
                continue;
            checkCount(table.npoints, x.length);
            const xFactor = header(block, "XFACTOR") ?? 1;
            for (let i = 0; i < x.length; i++) {
                x[i] = x[i] * xFactor;
                y[i] = y[i] * yFactor;
            }
            out.push({ title, xUnits, yUnits, x, y });
        }
    }
}
const newBlock = () => ({
    labels: new Map(),
    isLink: false,
    inNtuples: false,
    pendingNpoints: undefined,
    tables: [],
});
function validateOption(value, fallback) {
    if (value === undefined)
        return fallback;
    if (!Number.isFinite(value) || value < 0) {
        throw new RangeError("Invalid option value.");
    }
    return value;
}
export function readJcamp(input, options = {}) {
    const maxBytes = validateOption(options.maxBytes, DEFAULT_MAX_BYTES);
    const maxPoints = validateOption(options.maxPoints, DEFAULT_MAX_POINTS);
    let text = toText(input, maxBytes);
    if (text.charCodeAt(0) === 0xfeff)
        text = text.slice(1);
    const lines = text.split(/\r\n|\n|\r/);
    const records = scanRecords(lines);
    const budget = new PointBudget(maxPoints);
    const out = [];
    const stack = [];
    let ended = false;
    for (const rec of records) {
        if (rec.label === "")
            continue; // comment record (##=)
        let top = stack[stack.length - 1];
        // After the outermost block ended only a new ##TITLE starts something;
        // any other stray record (or a repeated ##END) is ignored. A data table
        // there would be dropped silently, so it is an error instead.
        if (!top && ended && rec.label !== "TITLE") {
            if (rec.label === "XYDATA" || rec.label === "XYPOINTS") {
                throw new JcampError("BAD_DATA", "Data table after the block end without a ##TITLE.");
            }
            continue;
        }
        if (rec.label === "END") {
            if (top?.inNtuples && normalise(stripComment(rec.value)) === "NTUPLES") {
                top.inNtuples = false;
                continue;
            }
            if (!top)
                throw new JcampError("BAD_DATA", "Unexpected block end.");
            stack.pop();
            finishBlock(top, lines, budget, out);
            if (stack.length === 0)
                ended = true;
            continue;
        }
        if (rec.label === "TITLE" && (!top || top.isLink)) {
            if (stack.length >= MAX_DEPTH) {
                throw new JcampError("BAD_DATA", "Blocks are nested too deeply.");
            }
            top = newBlock();
            stack.push(top);
        }
        else if (!top) {
            top = newBlock();
            stack.push(top);
        }
        if (rec.label === "NTUPLES") {
            top.inNtuples = true;
        }
        else if (rec.label === "ENDNTUPLES") {
            top.inNtuples = false;
            continue;
        }
        if (TABLE_LABELS.has(rec.label)) {
            if (top.inNtuples)
                continue;
            // An NPOINTS before a table belongs to that table (a PEAK TABLE's is not checked).
            const npoints = top.pendingNpoints;
            top.pendingNpoints = undefined;
            const spec = stripComment(rec.value).replace(/\s+/g, "").toUpperCase();
            if (rec.label === "XYDATA") {
                if (!/^\(X\+\+\([A-Z]\.\.[A-Z]\)\)$/.test(spec)) {
                    throw new JcampError("BAD_DATA", "Unsupported XYDATA layout.");
                }
                top.tables.push({ kind: "xydata", rec, npoints });
            }
            else if (rec.label === "XYPOINTS") {
                if (spec !== "(XY..XY)") {
                    throw new JcampError("BAD_DATA", "Unsupported XYPOINTS layout.");
                }
                top.tables.push({ kind: "xypoints", rec, npoints });
            }
            continue;
        }
        // Labels inside an NTUPLES section describe its pages, not the block.
        if (top.inNtuples)
            continue;
        const value = textValue(rec, lines);
        top.labels.set(rec.label, value);
        if (rec.label === "NPOINTS")
            top.pendingNpoints = optionalHeader(top, "NPOINTS");
        if (rec.label === "DATATYPE" && value.toUpperCase().includes("LINK")) {
            top.isLink = true;
        }
    }
    if (stack.length > 0) {
        const open = stack[0];
        const truncated = new JcampError("BAD_DATA", "Input ends before the block end (truncated).");
        // A missing final ##END= is accepted only for a single block whose data is
        // complete: every table has a usable ##NPOINTS that its decoded count
        // equals (checked in finishBlock), and the last data line is known to be
        // whole: the text ends with a line break or another record follows it.
        const last = open.tables[open.tables.length - 1];
        const lineComplete = last !== undefined && (/[\r\n]$/.test(text) || last.rec !== records[records.length - 1]);
        if (stack.length !== 1 ||
            !last ||
            !lineComplete ||
            open.tables.some((t) => t.npoints === undefined)) {
            throw truncated;
        }
        try {
            finishBlock(open, lines, budget, out);
        }
        catch (e) {
            if (e instanceof JcampError && e.code === "BAD_DATA")
                throw truncated;
            throw e;
        }
    }
    if (out.length === 0)
        throw new JcampError("NO_DATA", "No spectrum data found.");
    return out;
}
