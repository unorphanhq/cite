// What can go wrong, and how to say it.

type LookupCode = "not-found" | "busy" | "offline";

export class LookupError extends Error {
  code: LookupCode;
  constructor(code: LookupCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Why a lookup failed, or undefined for any other error. */
export const codeOf = (error: unknown) => (error instanceof LookupError ? error.code : undefined);
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
