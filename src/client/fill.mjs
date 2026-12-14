// Copies filled on open. A fold drawn as a copy of an item's part
// (details[data-fill-from="<id>"], a ReviewDoc occurrence's body or cases)
// holds only a link to the item's own entry; the first time it is open, its
// body (the element after its summary) takes the content of the same part
// of the element with that id (`:scope > details > .<the body's class>`).
// Ids in the copy get a suffix, and previews inside it (data-peek) follow
// them, so no id appears twice on the page. Copies inside a copy fill in
// turn. Without script the link stays.
//
// Runs on any page: one without such folds has nothing for it to do.

let seq = 0;

export function fillCopy(d) {
  if (!d.open || d.hasAttribute('data-filled')) return;
  const doc = d.ownerDocument;
  const src = doc.getElementById(d.getAttribute('data-fill-from'));
  const to = [...d.children].find((c) => c.tagName !== 'SUMMARY');
  if (!src || !to || !to.classList.length) return;
  const from = [...src.querySelectorAll(':scope > details > *')].find((n) => n.classList.contains(to.classList[0]));
  if (!from) return;
  to.innerHTML = from.innerHTML;
  seq += 1;
  const renamed = {};
  for (const el of to.querySelectorAll('[id]')) {
    renamed[el.id] = `${el.id}-copy${seq}`;
    el.id = renamed[el.id];
  }
  for (const el of to.querySelectorAll('[data-peek]')) {
    const t = el.getAttribute('data-peek');
    if (renamed[t]) el.setAttribute('data-peek', renamed[t]);
  }
  d.setAttribute('data-filled', '1');
  for (const inner of to.querySelectorAll('details[data-fill-from][open]')) fillCopy(inner);
}

export function installFill(doc = document) {
  doc.addEventListener(
    'toggle',
    (e) => {
      if (e.target.matches && e.target.matches('details[data-fill-from]')) fillCopy(e.target);
    },
    true,
  );
  for (const d of doc.querySelectorAll('details[data-fill-from][open]')) fillCopy(d);
}

// Diagram keys (details.legend-key) and code drawn open: closed below
// 700px, as the page drew them wider.
export function installLegendKeys(win = window) {
  // diagram keys, and code drawn open (a finding's cited lines): folded on a narrow screen, as drawn on a wide one
  const keys = [...win.document.querySelectorAll('details.legend-key, details.doc-code')];
  if (!keys.length || !win.matchMedia) return;
  for (const k of keys) k.setAttribute('data-drawn', k.open ? 'open' : '');
  const wide = win.matchMedia('(min-width: 701px)');
  const fold = () => {
    for (const k of keys) k.open = wide.matches && k.getAttribute('data-drawn') === 'open';
  };
  fold();
  if (wide.addEventListener) wide.addEventListener('change', fold);
}
