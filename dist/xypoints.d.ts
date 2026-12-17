import { PointBudget } from "./numbers.js";
/** Decode `##XYPOINTS=(XY..XY)`: pairs separated by spaces, commas or semicolons. */
export declare function decodeXyPoints(lines: readonly string[], budget: PointBudget): {
    x: Float64Array;
    y: Float64Array;
};
