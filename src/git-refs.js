// The review server's git refs: any commit named on the page (a hash, a
// version tag, HEAD~2) shows its message, author and date on hover, focus or
// tap. Plain JavaScript, no modules. What looks like a ref is looked up at
// GET /api/commits; one the folder's repository doesn't have stays plain
// text. Text that arrives later (replies, the changes view) is looked at too.
(function () {
  if (!window.REVIEW_SERVER || window.REVIEW_SERVER.error) return;
  var token = new URLSearchParams(location.search).get('token') || '';

  // not inside a longer word, a path, a colour or a UUID; a range's ".." may come before
  var BEFORE = '(?<![\\w/@#-]|(?<!\\.)\\.)';
  var AFTER = '(?![\\w/-])';
  var SOME = '(?:ORIG_)?HEAD(?:[~^]\\d*)+|ORIG_HEAD|v\\d+(?:\\.\\d+)+|[0-9a-f]{7,40}';
  var ANYWHERE = new RegExp(BEFORE + '(?:' + SOME + ')' + AFTER, 'g');
  // HEAD alone is a ref where commits are compared; in prose it is as likely HTTP's
  var COMPARED = new RegExp(BEFORE + '(?:' + SOME + '|HEAD)' + AFTER, 'g');
  var SKIP = 'script, style, textarea, input, select, svg, [contenteditable], .toc-nav, .git-ref, .git-ref-pop';
  var BATCH = 40; // the server's own limit is 50

  function refsIn(text, re) {
    return (text.match(re) || []).filter(function (r) { return !/^[0-9]+$/.test(r); }); // a bare number is a number
  }

  // ---- Looking refs up ----
  var known = {}; // ref -> commit, or null when there is none; absent: not asked
  function lookUp(refs, done) {
    var ask = refs.filter(function (r, i) { return !Object.prototype.hasOwnProperty.call(known, r) && refs.indexOf(r) === i; });
    if (!ask.length) return done();
    var batches = [];
    for (var i = 0; i < ask.length; i += BATCH) batches.push(ask.slice(i, i + BATCH));
    Promise.all(batches.map(function (b) {
      return fetch('/api/commits?refs=' + encodeURIComponent(b.join(',')), { headers: { 'X-Review-Token': token } })
        .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
        .then(function (a) { b.forEach(function (ref) { known[ref] = (a.commits && a.commits[ref]) || null; }); })
        .catch(function () {}); // stays plain; asked again when the text next turns up
    })).then(done);
  }

  // ---- Marking them ----
  function reFor(node) { return node.parentElement.closest('.chg-strip') ? COMPARED : ANYWHERE; }
  function textNodes(root) {
    var out = [];
    if (root.nodeType === 3) { if (root.parentElement) out.push(root); } else if (root.nodeType === 1) {
      var w = document.createTreeWalker(root, 4);
      while (w.nextNode()) out.push(w.currentNode);
    }
    return out.filter(function (n) { return n.data.length > 4 || n.data === 'HEAD'; }).filter(function (n) {
      return n.isConnected && refsIn(n.data, reFor(n)).length && !n.parentElement.closest(SKIP);
    });
  }
  function wrap(node) {
    var re = reFor(node);
    var text = node.data;
    var bits = document.createDocumentFragment();
    var last = 0;
    var any = false;
    // in a link or a button, that is what is focused and tapped
    var inControl = node.parentElement.closest('a, button, summary, label');
    text.replace(re, function (ref, at) {
      if (!known[ref]) return ref;
      any = true;
      bits.appendChild(document.createTextNode(text.slice(last, at)));
      var s = document.createElement('span');
      s.className = 'git-ref';
      s.setAttribute('data-git-ref', ref);
      if (!inControl) s.tabIndex = 0;
      s.textContent = ref;
      bits.appendChild(s);
      last = at + ref.length;
      return ref;
    });
    if (!any) return;
    bits.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(bits, node);
  }
  // an option can hold no markup: its commits go in its tooltip, and the list's
  function options() {
    var all = [].slice.call(document.querySelectorAll('#chg-source option'));
    var refs = [];
    all.forEach(function (o) { refs = refs.concat(refsIn(o.textContent, COMPARED)); });
    if (!refs.length) return;
    lookUp(refs, function () {
      all.forEach(function (o) {
        var lines = refsIn(o.textContent, COMPARED).filter(function (r) { return known[r]; }).map(function (r) {
          var c = known[r];
          return r + ': ' + c.subject + '\n' + c.author + ', ' + when(c.date);
        });
        if (lines.length && o.title !== lines.join('\n')) o.title = lines.join('\n');
      });
      var sel = document.getElementById('chg-source');
      var chosen = sel && sel.selectedOptions[0];
      var tip = chosen && chosen.value ? chosen.title : all.filter(function (o) { return o.value && o.title; }).map(function (o) { return o.title; }).join('\n\n');
      if (sel && sel.title !== tip) sel.title = tip;
    });
  }
  function look(roots) {
    var nodes = [];
    roots.forEach(function (r) { nodes = nodes.concat(textNodes(r)); });
    if (!nodes.length) return;
    var refs = [];
    nodes.forEach(function (n) { refs = refs.concat(refsIn(n.data, reFor(n))); });
    lookUp(refs, function () {
      // the page may have changed while it was looked up, and two looks can overlap
      nodes.forEach(function (n) { if (n.isConnected && !n.parentElement.closest(SKIP)) wrap(n); });
    });
  }

  // ---- Showing one ----
  function when(iso) {
    var d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  var pop = document.createElement('div');
  pop.className = 'git-ref-pop';
  pop.id = 'git-ref-pop';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  var shownFor = null;
  var openTimer = 0;
  var hideTimer = 0;
  var pressed = null; // what was showing when the pointer went down: focus opens it mid-tap, before the click
  function line(cls, text) {
    var n = document.createElement('div');
    n.className = cls;
    n.textContent = text;
    pop.appendChild(n);
  }
  function show(t) {
    var c = known[t.getAttribute('data-git-ref')];
    if (!c) return;
    clearTimeout(openTimer);
    clearTimeout(hideTimer);
    if (shownFor && shownFor !== t) shownFor.removeAttribute('aria-describedby');
    shownFor = t;
    t.setAttribute('aria-describedby', 'git-ref-pop');
    pop.textContent = '';
    line('git-ref-subject', c.subject);
    line('git-ref-by', c.author + ' · ' + when(c.date) + ' · ' + c.sha.slice(0, 10));
    if (c.body) line('git-ref-body', c.body);
    // a modal dialog covers everything outside it
    (t.closest('dialog') || document.body).appendChild(pop);
    pop.hidden = false;
    var r = t.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var vh = window.innerHeight;
    var below = vh - r.bottom - 12;
    var above = r.top - 12;
    pop.style.maxHeight = '';
    pop.style.left = '0px';
    pop.style.top = '0px';
    var up = pop.offsetHeight > below && above > below;
    pop.style.maxHeight = Math.max(80, up ? above : below) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, vw - pop.offsetWidth - 8)) + 'px';
    pop.style.top = (up ? Math.max(8, r.top - pop.offsetHeight - 4) : r.bottom + 4) + 'px';
  }
  function hide() {
    clearTimeout(openTimer);
    clearTimeout(hideTimer);
    if (!shownFor) return;
    shownFor.removeAttribute('aria-describedby');
    shownFor = null;
    pop.hidden = true;
  }
  function hideSoon() { clearTimeout(openTimer); clearTimeout(hideTimer); hideTimer = setTimeout(hide, 200); }
  function refOf(n) { return n && n.closest ? n.closest('.git-ref') : null; }

  document.addEventListener('pointerover', function (e) {
    if (e.pointerType !== 'mouse') return;
    if (pop.contains(e.target)) return clearTimeout(hideTimer);
    var t = refOf(e.target);
    if (!t) return;
    clearTimeout(hideTimer);
    clearTimeout(openTimer);
    if (t !== shownFor) openTimer = setTimeout(function () { if (t.isConnected) show(t); }, 150);
  });
  document.addEventListener('pointerout', function (e) {
    if (e.pointerType !== 'mouse') return;
    var from = refOf(e.target) || (pop.contains(e.target) ? pop : null);
    if (from && !from.contains(e.relatedTarget)) hideSoon();
  });
  document.addEventListener('pointerdown', function (e) {
    pressed = shownFor;
    if (!refOf(e.target) && !pop.contains(e.target)) hide();
  }, true);
  document.addEventListener('focusin', function (e) { var t = refOf(e.target); if (t) show(t); });
  document.addEventListener('focusout', function (e) { if (refOf(e.target) && !pop.contains(e.relatedTarget)) hideSoon(); });
  document.addEventListener('click', function (e) {
    var t = refOf(e.target);
    if (!t || t.closest('a, button, summary, label')) return;
    if (pressed === t) hide(); else show(t);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !shownFor) return;
    e.stopPropagation(); // closes this, not what it is in
    e.preventDefault();
    hide();
  }, true);
  window.addEventListener('scroll', function (e) { if (shownFor && !pop.contains(e.target)) hide(); }, { passive: true, capture: true });
  window.addEventListener('resize', hide);

  var style = document.createElement('style');
  style.textContent = [
    '.git-ref { text-decoration: underline dotted; text-underline-offset: 0.2em; cursor: help; }',
    '.git-ref-pop { position: fixed; z-index: 1001; box-sizing: border-box; width: max-content; max-width: min(34rem, calc(100vw - 16px)); overflow: auto; padding: 0.5rem 0.75rem; text-align: left;',
    '  font: 0.85rem/1.4 var(--sans, system-ui, sans-serif); background: var(--surface, Canvas); color: var(--fg, CanvasText); border: 1px solid var(--rule, GrayText); border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.25); overflow-wrap: anywhere; }',
    '.git-ref-pop[hidden] { display: none; }',
    '.git-ref-subject { font-weight: 600; }',
    '.git-ref-by { color: var(--muted, GrayText); }',
    '.git-ref-body { margin-top: 0.4rem; white-space: pre-wrap; }',
    '@media print { .git-ref { text-decoration: none; } .git-ref-pop { display: none; } }',
  ].join('\n');
  document.head.appendChild(style);

  var waiting = [];
  var timer = 0;
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'characterData') waiting.push(m.target);
      else [].forEach.call(m.addedNodes, function (n) { if (n !== pop) waiting.push(n); });
    });
    if (waiting.length && !timer) {
      timer = setTimeout(function () {
        timer = 0;
        var roots = waiting.filter(function (n) { return n.isConnected; });
        waiting = [];
        look(roots);
        if (roots.some(function (n) { return n.nodeName === 'OPTION' || (n.querySelector && n.querySelector('option')); })) options();
      }, 100);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  look([document.body]);
  options();
})();
