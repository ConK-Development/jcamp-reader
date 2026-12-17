import { JcampError } from "./errors.js";
import { NumberBuffer, PointBudget } from "./numbers.js";
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/** Decode `##XYPOINTS=(XY..XY)`: pairs separated by spaces, commas or semicolons. */
export function decodeXyPoints(lines, budget) {
    const x = new NumberBuffer();
    const y = new NumberBuffer();
    let pending;
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const cut = line.indexOf("$$");
        const text = cut >= 0 ? line.slice(0, cut) : line;
        for (const token of text.split(/[\s,;]+/)) {
            if (token === "")
                continue;
            let value;
            if (token === "?")
                value = NaN;
            else if (NUMBER.test(token))
                value = Number(token);
            else
                throw new JcampError("BAD_DATA", `Invalid number on line ${li + 1}.`);
            if (pending === undefined) {
                pending = value;
            }
            else {
                budget.claim(1);
                x.push(pending);
                y.push(value);
                pending = undefined;
            }
        }
    }
    if (pending !== undefined) {
        throw new JcampError("BAD_DATA", "Odd number of values in point table.");
    }
    return { x: x.toArray(), y: y.toArray() };
}
