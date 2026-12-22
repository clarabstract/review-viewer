// A fetch for a page in jsdom that goes to a real server (Node's fetch) and
// can fail the ways a network and a server do, for the tests of a live page:
//   offline        every new request fails at the network, as a browser's fetch does
//   refuse         a status (403, 404, 421 ...) every new request is answered with instead
//   stream().drop()     the newest event stream fails, as a dropped connection does
//   stream().silent     true: the newest event stream stays open but nothing more comes through
// Every request is in `calls`: { method, path, operation (a GraphQL operation's name),
// sse (asked for an event stream), headers, answered }; count(method, path, operation?) counts them.
export function faultyFetch(real = globalThis.fetch) {
  const f = { offline: false, refuse: 0, calls: [], streams: [] };
  f.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const method = opts.method || 'GET';
    const headers = new Headers(opts.headers || {});
    let operation = null;
    try { operation = JSON.parse(opts.body).operationName ?? null; } catch {}
    const sse = /event-stream/.test(headers.get('accept') || '');
    const call = { method, path: u.pathname, operation, sse, headers, answered: false };
    f.calls.push(call);
    if (f.offline) throw new TypeError('Failed to fetch');
    if (f.refuse) return new Response(JSON.stringify({ error: 'Refused' }), { status: f.refuse, statusText: 'Refused', headers: { 'content-type': 'application/json' } });
    const r = await real(url, opts);
    if (!sse || !r.body) {
      const text = await r.text(); // the page has all of it at once
      call.answered = true;
      return new Response(text, { status: r.status, statusText: r.statusText, headers: r.headers });
    }
    const s = { silent: false, dropped: false, drop: () => {} };
    const reader = r.body.getReader();
    const body = new ReadableStream({
      start(c) {
        s.drop = () => {
          s.dropped = true;
          c.error(new TypeError('network error'));
          reader.cancel().catch(() => {});
        };
      },
      async pull(c) {
        for (;;) {
          let x;
          try {
            x = await reader.read();
          } catch (e) {
            if (!s.dropped) c.error(e);
            return;
          }
          if (s.dropped) return;
          if (x.done) return c.close();
          if (!s.silent) return c.enqueue(x.value);
        }
      },
      cancel: () => reader.cancel().catch(() => {}),
    });
    f.streams.push(s);
    return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
  };
  f.count = (method, path, operation) => f.calls.filter((c) => c.method === method && c.path === path && (operation === undefined || c.operation === operation)).length;
  f.stream = () => f.streams.at(-1);
  return f;
}
