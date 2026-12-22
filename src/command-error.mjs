// A command or query of the review refused, by its message and a `code`:
// BAD_INPUT (what was sent is wrong), CONFLICT (what is on file stops it, or
// changed since the page read it) or UNAVAILABLE (the plan can't be read).
// The REST routes answer it with STATUS_OF[code]; the GraphQL API passes the
// code on as the error's extensions.code. A refusal is known by its mark, not
// by its class: a skill and the viewer can each have a copy of a package loaded.
const REFUSAL = Symbol.for('review-viewer.refusal');
export class CommandError extends Error {
  // `reload`: only reloading the page can help (what it shows has changed since it was drawn), so the page offers that and not a retry
  constructor(code, message, { reload = false } = {}) {
    super(message);
    this.code = code;
    this.extensions = reload ? { code, reload: true } : { code }; // a GraphQL error made from this one takes them over
    this[REFUSAL] = true;
  }
}
// The refusal that `error` is, or was made from, or null.
export function refusalOf(error) {
  for (let e = error, n = 0; e && n < 10; e = e.originalError ?? e.cause, n += 1) if (e[REFUSAL]) return e;
  return null;
}
export const STATUS_OF = { BAD_INPUT: 400, CONFLICT: 409, UNAVAILABLE: 503 };
