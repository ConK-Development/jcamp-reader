export type JcampErrorCode = "TOO_LARGE" | "NO_DATA" | "BAD_DATA";
/**
 * Thrown for input the reader cannot make sense of. Messages are fixed text
 * (plus counts and line numbers); they never contain file content.
 */
export declare class JcampError extends Error {
    code: JcampErrorCode;
    constructor(code: JcampErrorCode, message: string);
}
