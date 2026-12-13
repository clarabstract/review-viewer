// Talking to a running review server's GraphQL API from a test: `s` is what
// startServer resolves with ({ port, token }).
//   query(s, doc, vars)  POSTs the operation; resolves with { status, data, errors, headers }
export const gqlUrl = (s) => `http://127.0.0.1:${s.port}/graphql`;

export async function query(s, doc, variables = undefined, { headers = {} } = {}) {
  const r = await fetch(gqlUrl(s), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Review-Token': s.token, ...headers },
    body: JSON.stringify({ query: doc, ...(variables ? { variables } : {}) }),
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, headers: r.headers, data: body?.data ?? null, errors: body?.errors ?? null, body };
}
