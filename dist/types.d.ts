export interface JcampBlock {
    title: string;
    xUnits: string;
    yUnits: string;
    x: Float64Array;
    y: Float64Array;
}
export interface ReadOptions {
    /** Maximum decoded points per file. Default 2,000,000. */
    maxPoints?: number;
    /** Maximum input size in bytes (characters for string input). Default 16 MiB. */
    maxBytes?: number;
}
