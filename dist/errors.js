/**
 * Thrown for input the reader cannot make sense of. Messages are fixed text
 * (plus counts and line numbers); they never contain file content.
 */
export class JcampError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "JcampError";
        this.code = code;
    }
}
