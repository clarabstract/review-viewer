// What a failed request says beside the control that sent it: the server's
// own words when it refused the command (a GraphQL error), the expired page's
// or the unreachable server's wording when the request never got an answer
// (the same wording the connection banner uses).
import { CombinedGraphQLErrors, ServerError, ServerParseError } from '@apollo/client/errors';
import { EXPIRED, UNREACHABLE } from './words.mjs';

export function errorText(error) {
  if (CombinedGraphQLErrors.is(error)) return error.errors.map((e) => e.message).join('\n') || 'Not saved';
  if (ServerError.is(error) || ServerParseError.is(error)) {
    const status = error.statusCode;
    if (status === 403 || status === 421) return EXPIRED;
    let said = '';
    try { said = JSON.parse(error.bodyText).error || ''; } catch {}
    return said || `HTTP ${status}`;
  }
  return UNREACHABLE; // no answer at all: the network
}

// What a failed save says beside its control: `lead` ("Not saved") once, the
// reason without the server's own lead or closing full stop (it may say "Not
// saved: ..." itself), then `after`. "Not saved: the findings have changed... now. What you entered is kept."
export const reasonText = (error) => String(typeof error === 'string' ? error : errorText(error)).replace(/^\s*Not (saved|sent|asked|recorded)\s*:\s*/i, '').replace(/[.\s]+$/, '');
export function failText(lead, error, after = '') {
  return `${lead}: ${reasonText(error)}.${after ? ` ${after}` : ''}`;
}

// Whether only reloading the page can help: the server refused it because
// what the page shows has changed since it was drawn, so sending it again
// would be refused again.
export const needsReload = (error) => CombinedGraphQLErrors.is(error) && error.errors.some((e) => e.extensions?.reload === true);
