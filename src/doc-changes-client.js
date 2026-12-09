// The "what changed" view for a page drawn from a ReviewDoc, in the browser.
// Plain JavaScript, no modules. The server puts its configuration in
// <script id="changes-data">: { mode, source, error, comparison } (see
// doc-diff.mjs for the comparison). With no comparison the page only gets the
// control that turns the view on. Each changed item gets a tag in its head;
// the tag opens what changed. Items that are gone are listed at the top.
(function () {
  var dataEl = document.getElementById('changes-data');
  if (!dataEl) return;
  var cfg;
  try { cfg = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var cmp = cfg.comparison;
  var root = document.documentElement;
  var params = new URLSearchParams(location.search);

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'cls') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k != null) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }
  var SYMBOL = { added: '+', changed: '~', removed: '−' };
  // breaking-change verdicts (doc-diff.mjs attachVerdicts), as the tag and the explanation say them
  var VERDICT = { major: 'breaking', check: 'check for callers' };
  var VERDICT_TEXT = { major: 'Breaks callers', check: 'May break callers', minor: 'Additive' };
  var EFFECT_TEXT = { major: 'Version effect: major (breaks callers).', check: 'Version effect: a person decides (some changes may break callers).', minor: 'Version effect: minor (additive only).', none: 'Version effect: none.' };

  var style = el('style');
  style.textContent = [
    ':root { --chg-add: #1d6b35; --chg-mod: #7a4d00; --chg-del: #a3261e; --chg-add-bg: #e3f3e7; --chg-del-bg: #fbe5e3; }',
    '@media (prefers-color-scheme: dark) { :root { --chg-add: #74d08f; --chg-mod: #f0c060; --chg-del: #ff8f85; --chg-add-bg: #17331f; --chg-del-bg: #3a1a18; } }',
    '.chg-ctl { border: 1px solid var(--rule); border-radius: 6px; padding: 0.4rem 0.5rem; margin: 0.6rem 0; font-size: 0.8rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }',
    '.chg-ctl label { font-weight: 600; }',
    '.chg-ctl select, .chg-ctl input, .chg-ctl button { font: inherit; color: var(--fg); background: var(--surface); border: 1px solid var(--rule); border-radius: 3px; padding: 0.2rem 0.35rem; max-width: 100%; }',
    '.chg-ctl select { flex: 1 1 8rem; min-width: 0; }',
    '.chg-ctl input { flex: 1 1 7rem; min-width: 0; font-family: var(--mono); }',
    '.chg-ctl button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg); }',
    '.chg-ctl .chg-note { flex-basis: 100%; color: var(--muted); margin: 0; }',
    '.chg-strip { margin: 0 0 1rem; padding: 0.6rem 0.9rem; border: 2px solid var(--fg); background: var(--surface); }',
    '.chg-strip h2 { font-size: 1.05rem; margin: 0 0 0.2rem; }',
    '.chg-strip ul { list-style: none; margin: 0; padding: 0; }',
    '.chg-strip li { margin: 0.25rem 0; overflow-wrap: anywhere; }',
    '.chg-strip .chg-meta { color: var(--muted); font-size: 0.78rem; line-height: 1.35; margin: 0.6rem 0 0; }',
    '.chg-strip .chg-problem { color: var(--chg-del); }',
    '.chg-mark { font-weight: 700; display: inline-block; min-width: 1.2em; }',
    '.chg-mark-added { color: var(--chg-add); } .chg-mark-changed { color: var(--chg-mod); } .chg-mark-removed { color: var(--chg-del); }',
    'button.chg-tag { position: relative; font: 600 0.72rem var(--sans, inherit); border-radius: 3px; padding: 0 0.3rem; margin-left: 0.4rem; cursor: pointer; background: var(--surface); border: 1px solid currentColor; }',
    'button.chg-tag-added { color: var(--chg-add); } button.chg-tag-changed { color: var(--chg-mod); border-style: dashed; }',
    'button.chg-tag-major { color: var(--chg-del); } button.chg-tag-check { color: var(--chg-mod); }',
    '.chg-strip .chg-effect { font-weight: 600; margin: 0.4rem 0 0; } .chg-strip .chg-effect-major { color: var(--chg-del); }',
    '.chg-why { color: var(--muted); font-size: 0.85em; }',
    '.chg { outline: 2px solid var(--chg-mod); outline-offset: 3px; } .chg-added { outline-color: var(--chg-add); }',
    '.chg-box { border-left: 3px solid var(--chg-mod); padding: 0.3rem 0.6rem; margin: 0.4rem 0; font-size: 0.88rem; }',
    '.chg-box dt { font-weight: 600; } .chg-box dd { margin: 0 0 0.4rem; overflow-wrap: anywhere; }',
    'ins.chg-ins { background: var(--chg-add-bg); color: var(--chg-add); text-decoration: none; }',
    'del.chg-del { background: var(--chg-del-bg); color: var(--chg-del); }',
    'html.chg-only main .doc-item:not(.chg), html.chg-only main .doc-section:not(.chg-has) { display: none; }',
    '@media (pointer: coarse), (max-width: 700px) {',
    '  .chg-ctl select, .chg-ctl input, .chg-ctl button { min-height: 44px; font-size: 16px; }',
    '  button.chg-tag::after { content: ""; position: absolute; inset: -0.7rem -0.35rem; }',
    '}',
  ].join('\n');
  document.head.appendChild(style);

  // ---- The control ------------------------------------------------------------

  function go(source, only) {
    var u = new URL(location.href);
    if (source) u.searchParams.set('changes', source); else u.searchParams.delete('changes');
    if (only) u.searchParams.set('only', '1'); else u.searchParams.delete('only');
    if (window.reviewPage && window.reviewPage.savePlace) window.reviewPage.savePlace();
    if (window.reviewPage && window.reviewPage.keepMenu) window.reviewPage.keepMenu(); // the phone menu comes back open
    location.assign(u.toString());
  }

  var onlyBtn = null;
  function setOnly(on) {
    root.classList.toggle('chg-only', on);
    if (onlyBtn) onlyBtn.setAttribute('aria-pressed', String(on));
    var u = new URL(location.href);
    if (on) u.searchParams.set('only', '1'); else u.searchParams.delete('only');
    try { history.replaceState(history.state, '', u.toString()); } catch (e) {}
  }

  function control() {
    var box = el('div', { cls: 'chg-ctl', role: 'group', 'aria-label': 'Changes' });
    var sel = el('select', { id: 'chg-source' });
    box.appendChild(el('label', { for: 'chg-source', text: 'What changed' }));
    box.appendChild(sel);
    sel.appendChild(el('option', { value: '', text: 'Off' }));
    var note = el('p', { cls: 'chg-note', 'aria-live': 'polite' });
    var custom = el('input', { type: 'text', id: 'chg-custom', placeholder: 'ref or a..b', 'aria-label': 'Compare with a commit or range', autocomplete: 'off', spellcheck: 'false' });
    var show = el('button', { type: 'button', text: 'Compare' });
    var submit = function () {
      var v = custom.value.trim();
      if (!v) { note.textContent = 'Type a commit, a branch, or a range such as HEAD~3..HEAD.'; return; }
      go(v.indexOf('git:') === 0 ? v : 'git:' + v, false);
    };
    show.addEventListener('click', submit);
    custom.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); } });
    sel.addEventListener('change', function () { go(sel.value, false); });
    fetch('/api/changes/sources', { headers: { 'X-Review-Token': params.get('token') || '' } }).then(function (r) { return r.json(); }).then(function (s) {
      (s.sources || []).forEach(function (src) {
        sel.appendChild(el('option', { value: src.id, text: src.label, title: src.detail || '' }));
      });
      if (cfg.source && !(s.sources || []).some(function (x) { return x.id === cfg.source; })) sel.appendChild(el('option', { value: cfg.source, text: cfg.source }));
      sel.value = cfg.source || '';
      if (s.custom) { box.appendChild(custom); box.appendChild(show); if (cfg.source && cfg.source.indexOf('git:') === 0) custom.value = cfg.source.slice(4); }
      if (!(s.sources || []).length) note.textContent = s.note || 'Nothing to compare with.';
      if (!(s.sources || []).length && !s.custom) sel.disabled = true;
      box.appendChild(note);
    }, function () { note.textContent = 'Could not list what to compare with.'; box.appendChild(note); });
    if (cmp) {
      onlyBtn = el('button', { type: 'button', 'aria-pressed': 'false', text: 'Changed only' });
      onlyBtn.addEventListener('click', function () { setOnly(!root.classList.contains('chg-only')); });
      box.appendChild(onlyBtn);
    }
    // in the sidebar above the contents, where the planner's page has it; the header when there's no sidebar
    var nav = document.querySelector('.toc-nav');
    var top = document.querySelector('.top');
    var view = document.querySelector('.view-ctl');
    var slot = document.querySelector('.chg-slot'); // the ReviewDoc sidebar keeps a place for it
    if (slot) slot.appendChild(box);
    else if (view) view.insertAdjacentElement('afterend', box);
    else if (nav) nav.insertBefore(box, nav.firstChild);
    else if (top) top.appendChild(box);
  }

  // ---- Marking the page ----------------------------------------------------------

  function words(list) {
    var p = el('span', { cls: 'chg-words' });
    (list || []).forEach(function (w, i) {
      if (i) p.appendChild(document.createTextNode(' '));
      p.appendChild(w[0] === '+' ? el('ins', { cls: 'chg-ins', text: w[1] }) : w[0] === '-' ? el('del', { cls: 'chg-del', text: w[1] }) : document.createTextNode(w[1]));
    });
    return p;
  }

  function changeBox(row) {
    var dl = el('dl');
    if (row.breaking) {
      dl.appendChild(el('dt', { text: 'For callers' }));
      dl.appendChild(el('dd', { text: VERDICT_TEXT[row.breaking.verdict] + ': ' + row.breaking.why }));
    }
    row.fields.forEach(function (f) {
      dl.appendChild(el('dt', { text: f.label }));
      dl.appendChild(el('dd', {}, [f.note ? f.note : words(f.words)]));
    });
    return el('div', { cls: 'chg-box', hidden: '' }, [dl]);
  }

  // opens every fold the node sits in, so a changed item isn't hidden
  function unfold(node) {
    for (var p = node.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
  }

  function mark(node, head, row) {
    node.classList.add('chg', 'chg-' + row.change);
    var section = node.closest('.doc-section');
    if (section) section.classList.add('chg-has');
    var t = el('button', { type: 'button', cls: 'chg-tag chg-tag-' + row.change, 'aria-expanded': 'false', title: row.change === 'added' ? 'New since the comparison' : 'What changed?' }, [SYMBOL[row.change] + ' ' + row.change]);
    head.appendChild(t);
    var verdictTag = null;
    if (row.breaking && row.breaking.verdict !== 'minor') {
      verdictTag = el('button', { type: 'button', cls: 'chg-tag chg-tag-' + row.breaking.verdict, 'aria-expanded': 'false', title: row.breaking.why }, [VERDICT[row.breaking.verdict]]);
      head.appendChild(verdictTag);
    }
    if (row.change !== 'changed') return;
    var box = changeBox(row);
    if (verdictTag) verdictTag.addEventListener('click', function () { t.click(); });
    head.insertAdjacentElement('afterend', box);
    t.addEventListener('click', function () {
      var open = box.hidden;
      box.hidden = !open;
      t.setAttribute('aria-expanded', String(open));
    });
  }

  function markAll() {
    (cmp.items || []).forEach(function (row) {
      var node = document.getElementById(row.dom);
      if (!node) return;
      var head = node.querySelector('[data-target-head]') || node.firstElementChild;
      if (head) mark(node, head, row);
      unfold(node);
    });
    (cmp.sections || []).forEach(function (row) {
      var node = document.getElementById(row.dom);
      var head = node && node.querySelector('h2');
      if (head) mark(node, head, row);
    });
  }

  function itemLink(row, gone) {
    var name = row.code ? el('code', { text: row.title }) : document.createTextNode(row.title);
    return gone ? name : el('a', { href: '#' + row.dom }, [name]);
  }

  function strip() {
    var box = el('section', { cls: 'chg-strip', id: 'changes', 'aria-label': 'What changed' });
    box.appendChild(el('h2', { text: 'What changed' }));
    if (cfg.error) {
      box.appendChild(el('p', { cls: 'chg-problem', text: cfg.error }));
    } else {
      var rows = (cmp.items || []).map(function (r) { return [r.change, itemLink(r, false)]; })
        .concat((cmp.gone || []).map(function (r) { return ['removed', r.breaking ? el('span', {}, [itemLink(r, true), ' ', el('span', { cls: 'chg-why', text: VERDICT_TEXT[r.breaking.verdict] + ': ' + r.breaking.why })]) : itemLink(r, true)]; }))
        .concat((cmp.verdictsElsewhere || []).filter(function (v) { return v.verdict !== 'minor'; }).map(function (v) { return ['changed', el('span', {}, [el('code', { text: v.ref }), ' ', el('span', { cls: 'chg-why', text: VERDICT_TEXT[v.verdict] + ': ' + v.why })])]; }))
        .concat((cmp.sections || []).map(function (r) { return [r.change, el('a', { href: '#' + r.dom }, [r.title + ' (section)'])]; }));
      if (!rows.length) box.appendChild(el('p', { text: 'Nothing on this page changed.' }));
      else box.appendChild(el('ul', {}, rows.map(function (r) {
        return el('li', {}, [el('span', { cls: 'chg-mark chg-mark-' + r[0], 'aria-label': r[0], text: SYMBOL[r[0]] }), ' ', r[1]]);
      })));
      var c = cmp.counts || {};
      var meta = (cmp.source ? cmp.source.label + ' (' + cmp.source.oldLabel + ' → ' + cmp.source.newLabel + '). ' : '') +
        [c.added + ' added', c.changed + ' changed', c.removed + ' removed'].join(', ') + '.';
      if (cmp.effect) box.appendChild(el('p', { cls: 'chg-effect chg-effect-' + cmp.effect, text: EFFECT_TEXT[cmp.effect] }));
      if (cmp.verdictsError) box.appendChild(el('p', { cls: 'chg-problem', text: 'The breaking-change check failed: ' + cmp.verdictsError }));
      box.appendChild(el('p', { cls: 'chg-meta', text: meta + (cmp.notice ? ' ' + cmp.notice : '') }));
    }
    var main = document.querySelector('main');
    if (main) main.insertBefore(box, main.firstChild);
  }

  if (cfg.mode === 'server') control();
  if (cmp || cfg.error) strip();
  if (cmp) {
    markAll();
    if (params.get('only') === '1') setOnly(true);
  }
})();
