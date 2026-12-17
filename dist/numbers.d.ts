/** Growable Float64Array with a hard cap, so a huge input cannot allocate without bound. */
export declare class NumberBuffer {
    data: Float64Array<ArrayBuffer>;
    length: number;
    push(value: number): void;
    toArray(): Float64Array;
}
/** Shared per-file point budget. */
export declare class PointBudget {
    readonly max: number;
    used: number;
    constructor(max: number);
    /** Claim `count` points; throws before anything is allocated for them. */
    claim(count: number): void;
}
/**
 * Parse a header number. Only the first whitespace-delimited token is read, so
 * trailing text such as `4000.0 cm-1` is ignored; a decimal comma is accepted
 * when the token has no dot.
 */
export declare function parseHeaderNumber(raw: string): number;
