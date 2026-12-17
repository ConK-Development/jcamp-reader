import { JcampError } from "./errors.js";
import { NumberBuffer, PointBudget } from "./numbers.js";
const bad = (message) => new JcampError("BAD_DATA", message);
const isDigit = (c) => c >= 48 && c <= 57;
const isSeparator = (c) => c === 32 || c === 9 || c === 44 || c === 59;
/**
 * Exact for integers, otherwise within a tolerance of the largest of: 1e-9 of
 * the two values, 1e-9 of the largest |Y| seen so far, and an absolute 1e-12
 * (a decimal DIF sum that should be 0 ends near 1e-16). NaN matches NaN.
 */
function sameValue(a, b, maxAbs) {
    if (Number.isNaN(a) || Number.isNaN(b))
        return Number.isNaN(a) && Number.isNaN(b);
    if (a === b)
        return true;
    if (Number.isInteger(a) && Number.isInteger(b))
        return false;
    const tol = Math.max(1e-9 * Math.max(Math.abs(a), Math.abs(b)), 1e-9 * maxAbs, 1e-12);
    return Math.abs(a - b) <= tol;
}
/**
 * Decode `##XYDATA=(X++(Y..Y))` lines: AFFN, PAC, SQZ, DIF and DUP mixed
 * freely. Points are counted against the budget while decoding.
 */
export function decodeXyData(lines, budget) {
    const y = new NumberBuffer();
    const lineX = [];
    const lineIndex = [];
    let prevValue = 0;
    let lastDiff = 0;
    let lastTok = null;
    let maxAbs = 0;
    const push = (v) => {
        y.push(v);
        if (Math.abs(v) > maxAbs)
            maxAbs = Math.abs(v);
    };
    let lastContent = -1;
    for (let li = lines.length - 1; li >= 0; li--) {
        const l = lines[li];
        const c = l.indexOf("$$");
        if ((c >= 0 ? l.slice(0, c) : l).trim() !== "") {
            lastContent = li;
            break;
        }
    }
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const cut = line.indexOf("$$");
        const text = cut >= 0 ? line.slice(0, cut) : line;
        const n = text.length;
        let i = 0;
        let first = true;
        let dropNext = false;
        while (i < n) {
            const c = text.charCodeAt(i);
            if (isSeparator(c) || c === 13 || c === 10) {
                i++;
                continue;
            }
            let kind;
            let value;
            if (c === 63) {
                // "?" missing value
                kind = "abs";
                value = NaN;
                i++;
            }
            else if (c === 43 || c === 45 || isDigit(c) || c === 46) {
                // AFFN / PAC number
                const start = i;
                if (c === 43 || c === 45)
                    i++;
                let digits = 0;
                let dot = false;
                while (i < n) {
                    const d = text.charCodeAt(i);
                    if (isDigit(d)) {
                        digits++;
                        i++;
                    }
                    else if (d === 46 && !dot) {
                        dot = true;
                        i++;
                    }
                    else
                        break;
                }
                if (digits === 0)
                    throw bad(`Invalid number on line ${li + 1}.`);
                const e = text.charCodeAt(i);
                if (e === 69 || e === 101) {
                    // An exponent needs an explicit sign. Otherwise E/e is an SQZ
                    // digit, as in an abscissa glued to a Y value ("1728.859E602").
                    const s = text.charCodeAt(i + 1);
                    if ((s === 43 || s === 45) && isDigit(text.charCodeAt(i + 2))) {
                        i += 2;
                        while (i < n && isDigit(text.charCodeAt(i)))
                            i++;
                    }
                }
                kind = "abs";
                value = Number(text.slice(start, i));
            }
            else {
                // Compressed form: leading letter carries sign and first digit.
                let lead;
                let negative = false;
                if (c === 64) {
                    kind = "abs";
                    lead = 0;
                }
                else if (c >= 65 && c <= 73) {
                    kind = "abs";
                    lead = c - 64;
                }
                else if (c >= 97 && c <= 105) {
                    kind = "abs";
                    lead = c - 96;
                    negative = true;
                }
                else if (c === 37) {
                    kind = "dif";
                    lead = 0;
                }
                else if (c >= 74 && c <= 82) {
                    kind = "dif";
                    lead = c - 73;
                }
                else if (c >= 106 && c <= 114) {
                    kind = "dif";
                    lead = c - 105;
                    negative = true;
                }
                else if (c >= 83 && c <= 90) {
                    kind = "dup";
                    lead = c - 82;
                }
                else if (c === 115) {
                    kind = "dup";
                    lead = 9;
                }
                else {
                    throw bad(`Unexpected character on line ${li + 1}.`);
                }
                i++;
                let v = lead;
                const rest = i;
                let dotted = false;
                while (i < n) {
                    const d = text.charCodeAt(i);
                    if (isDigit(d)) {
                        if (!dotted)
                            v = v * 10 + (d - 48);
                        i++;
                    }
                    else if (d === 46 && kind !== "dup" && !dotted) {
                        dotted = true;
                        i++;
                    }
                    else
                        break;
                }
                if (dotted)
                    v = Number(`${lead}${text.slice(rest, i)}`);
                value = negative ? -v : v;
            }
            if (first) {
                if (kind !== "abs")
                    throw bad(`Bad abscissa on line ${li + 1}.`);
                first = false;
                dropNext = lastTok === "dif";
                lineX.push(value);
                lineIndex.push(y.length - (dropNext ? 1 : 0));
                continue;
            }
            if (kind === "dup") {
                if (lastTok === null || !Number.isInteger(value) || value < 1) {
                    throw bad(`Bad repeat count on line ${li + 1}.`);
                }
                const extra = value - 1;
                budget.claim(extra);
                if (lastTok === "dif") {
                    for (let k = 0; k < extra; k++) {
                        prevValue += lastDiff;
                        push(prevValue);
                    }
                }
                else {
                    for (let k = 0; k < extra; k++)
                        push(prevValue);
                }
                continue;
            }
            if (dropNext) {
                // DIF Y-check: repeats the previous line's last Y. It must agree with
                // the running value; a DIF-form token is not applied to it.
                dropNext = false;
                if (kind === "abs") {
                    // A lone check on the last data line cannot be verified against
                    // later data, and real writers get it wrong: drop it unchecked.
                    const lone = li === lastContent && text.slice(i).trim() === "";
                    if (!lone && !sameValue(value, prevValue, maxAbs)) {
                        throw bad(`Y-check mismatch on line ${li + 1}.`);
                    }
                    lastTok = "abs";
                }
                continue;
            }
            if (kind === "dif") {
                if (lastTok === null)
                    throw bad(`Difference without a value on line ${li + 1}.`);
                lastDiff = value;
                prevValue += value;
                lastTok = "dif";
            }
            else {
                prevValue = value;
                lastTok = "abs";
            }
            budget.claim(1);
            push(prevValue);
        }
    }
    return { y: y.toArray(), lineX, lineIndex };
}
