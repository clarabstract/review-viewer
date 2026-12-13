// A command or query of the review refused, by its message and a `code`:
// BAD_INPUT (what was sent is wrong), CONFLICT (what is on file stops it, or
// changed since the page read it) or UNAVAILABLE (the plan can't be read).
// The REST routes answer it with STATUS_OF[code]; the GraphQL API passes the
// code on as the error's extensions.code.
export class CommandError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
export const STATUS_OF = { BAD_INPUT: 400, CONFLICT: 409, UNAVAILABLE: 503 };
