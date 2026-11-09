// Shared error type of the model providers (gemini.ts, anthropic.ts), in its own file so provider.ts can import both
// providers without an import cycle.

export type ModelErrorKind = "nokey" | "limit" | "down";

/** HTTP or stream error from any provider; `limit` covers 429 and overload (the handler decides daily or busy) */
export class ModelError extends Error {
  constructor(readonly kind: ModelErrorKind, readonly status: number, message: string) {
    super(message);
  }
}

export interface Piece {
  text: string;
  blocked: boolean;
}
