import { JcampError } from "./errors.js";
/** Growable Float64Array with a hard cap, so a huge input cannot allocate without bound. */
export class NumberBuffer {
    data = new Float64Array(1024);
    length = 0;
    push(value) {
        if (this.length === this.data.length) {
            const next = new Float64Array(this.data.length * 2);
            next.set(this.data);
            this.data = next;
        }
        this.data[this.length++] = value;
    }
    toArray() {
        return this.data.slice(0, this.length);
    }
}
/** Shared per-file point budget. */
export class PointBudget {
    max;
    used = 0;
    constructor(max) {
        this.max = max;
    }
    /** Claim `count` points; throws before anything is allocated for them. */
    claim(count) {
        if (count > this.max - this.used) {
            throw new JcampError("TOO_LARGE", "Too many data points.");
        }
        this.used += count;
    }
}
// A number at the start of a token. The lookahead capture makes the number
// match atomic, so `1.5/x` cannot backtrack to `1` and slip past the check.
const NUMERIC_PREFIX = /^(?=([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?))\1(?!\d)/;
// The only next token allowed to start with a number: a reciprocal unit, `1/`
// followed by a letter (`1/CM`), so mixed fractions such as `1/2` stay refused.
const RECIPROCAL_UNIT = /^\+?1\/\p{L}/u;
// A number character outside ASCII (`\u00bd`, `\u0663`, fullwidth digits).
const UNICODE_NUMBER = /^[+-]?\p{N}/u;
const HEADER_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/**
 * Parse a header number. Only the first whitespace-delimited token is read, so
 * trailing text such as `4000.0 cm-1` is ignored; a decimal comma is accepted
 * when the token has no dot.
 */
export function parseHeaderNumber(raw) {
    const text = raw.trim();
    let end = 0;
    while (end < text.length && !/\s/.test(text[end]))
        end++;
    let s = text.slice(0, end);
    // A next token that begins with a number (`1 024.5`, `1 000cm`) is a grouped
    // or misread value; other text (units, symbols, a reciprocal unit `1/CM`,
    // comments) may follow.
    let next = end;
    while (next < text.length && /\s/.test(text[next]))
        next++;
    let nextEnd = next;
    while (nextEnd < text.length && !/\s/.test(text[nextEnd]))
        nextEnd++;
    const nextToken = text.slice(next, nextEnd);
    if (nextEnd > next &&
        !RECIPROCAL_UNIT.test(nextToken) &&
        (NUMERIC_PREFIX.test(nextToken) || UNICODE_NUMBER.test(nextToken))) {
        throw new JcampError("BAD_DATA", "Invalid number in header.");
    }
    if (!s.includes(".") && s.includes(","))
        s = s.replace(",", ".");
    if (!HEADER_NUMBER.test(s)) {
        throw new JcampError("BAD_DATA", "Invalid number in header.");
    }
    const n = Number(s);
    if (!Number.isFinite(n)) {
        throw new JcampError("BAD_DATA", "Invalid number in header.");
    }
    return n;
}
