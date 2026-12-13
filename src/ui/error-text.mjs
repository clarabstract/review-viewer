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
