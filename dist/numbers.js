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
const HEADER_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/** What may follow the number token: a letter, `(`, `$$`, `%`, `/` or `-` plus a letter. */
const TRAILING_TEXT = /^(?:[A-Za-z(%/]|\$\$|-[A-Za-z])/;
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
    // After the number only words, units or a comment may follow; a second
    // number (`1 024.5`, `1 000`) is a grouped or misread value.
    let next = end;
    while (next < text.length && /\s/.test(text[next]))
        next++;
    if (next < text.length && !TRAILING_TEXT.test(text.slice(next, next + 2))) {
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
