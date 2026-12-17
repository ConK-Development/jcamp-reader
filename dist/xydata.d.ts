import { PointBudget } from "./numbers.js";
export interface XyTable {
    /** Decoded Y values, not yet scaled. */
    y: Float64Array;
    /** First number of each data line (the abscissa check), not yet scaled. */
    lineX: number[];
    /** Index of the point each lineX labels. */
    lineIndex: number[];
}
/**
 * Decode `##XYDATA=(X++(Y..Y))` lines: AFFN, PAC, SQZ, DIF and DUP mixed
 * freely. Points are counted against the budget while decoding.
 */
export declare function decodeXyData(lines: readonly string[], budget: PointBudget): XyTable;
