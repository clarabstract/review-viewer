// The level pill and factor popup (attention ratings; see attention.mjs).
// Plain browser JavaScript, inlined after review-client.js. It finds rated
// targets by the page's markers alone (data-target, data-target-head) and
// keeps their data-attention in step with the rating the server sends in
// its state (`attention`). A correctable factor changed in the popup goes to
// POST /api/factors, which saves it and re-rates the item.
(function () {
  var rs = window.reviewServer;
  if (!rs || rs.error) return;

  var LABEL = { review: 'Review', maybe: 'Maybe', skip: 'Skip' };
  var FACTORS = [
    { key: 'decided', name: 'Already decided', values: ['yes', 'partly', 'no'] },
    { key: 'uncertainty', name: 'Agent uncertainty', values: ['high', 'medium', 'low'] },
    { key: 'impact', name: 'Impact', values: ['high', 'medium', 'low'] },
    { key: 'leverage', name: 'Reviewer leverage', values: ['high', 'medium', 'low'] },
  ];
  var att = null; // the server's attention state: { canCorrect, correctable, items: { [target]: view } }
  var open = null; // { id, pop, pill }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'cls') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }
  function skip(node) { return node.closest('[data-preview], template, [data-copy]'); }
  function targetsFor(id) {
    return [].filter.call(document.querySelectorAll('[data-accepts][data-target]'), function (n) { return n.getAttribute('data-target') === id && !skip(n); });
  }
  function headOf(node) {
    if (node.hasAttribute('data-target-head')) return node;
    return node.querySelector(':scope > [data-target-head]') || node;
  }
  function routeText(route) {
    if (!route || route === 'reviewer') return 'Reviewer';
    return route.indexOf('specialist:') === 0 ? 'Specialist: ' + route.slice(11) : route;
  }

  function setLevel(id, level, page) {
    targetsFor(id).forEach(function (node) {
      if (page) node.setAttribute('data-attention', page); else node.removeAttribute('data-attention');
      var head = headOf(node);
      var pill = head.querySelector(':scope > .rv-att-pill');
      if (!pill) {
        pill = el('button', { type: 'button', cls: 'rv-att-pill', 'aria-haspopup': 'dialog' });
        pill.addEventListener('click', function (e) { e.stopPropagation(); toggle(id, pill); });
        head.insertBefore(pill, head.firstChild);
      }
      pill.setAttribute('data-level', level || '');
      pill.textContent = LABEL[level] || level || '?';
      pill.title = 'Attention: ' + (LABEL[level] || level) + '. Click for why.';
    });
  }

  function apply(s) {
    att = s && s.attention;
    var items = (att && att.items) || {};
    // pills for targets no longer rated go
    [].forEach.call(document.querySelectorAll('.rv-att-pill'), function (p) {
      var t = p.closest('[data-accepts][data-target]');
      if (!t || !items[t.getAttribute('data-target')]) p.remove();
    });
    Object.keys(items).forEach(function (id) { setLevel(id, items[id].level, items[id].page); });
    if (open) {
      if (items[open.id]) draw(open.id); else close();
    }
  }

  function close() {
    if (open) { open.pop.remove(); open.pill.setAttribute('aria-expanded', 'false'); }
    open = null;
  }
  function toggle(id, pill) {
    if (open && open.pill === pill) return close();
    close();
    var pop = el('div', { cls: 'rv-att-pop', role: 'dialog', 'aria-label': 'Why this level' });
    document.body.appendChild(pop);
    open = { id: id, pop: pop, pill: pill };
    pill.setAttribute('aria-expanded', 'true');
    draw(id);
    var r = pill.getBoundingClientRect();
    pop.style.top = (window.scrollY + r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('click', function (e) { if (open && !open.pop.contains(e.target)) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  function draw(id) {
    var v = att.items[id];
    var pop = open.pop;
    pop.textContent = '';
    var corr = v.corrections || {};
    var head = el('p', { cls: 'rv-att-head' }, [
      el('strong', { text: LABEL[v.level] || v.level }),
      ' ',
      el('span', { cls: 'rv-att-route', text: routeText(v.route) }),
    ]);
    if (v.rated && v.rated.level !== v.level) head.appendChild(el('span', { cls: 'rv-att-was', text: ' rated ' + (LABEL[v.rated.level] || v.rated.level) + ' before your corrections' }));
    pop.appendChild(head);
    if (v.specialistReview) {
      var sr = v.specialistReview;
      pop.appendChild(el('p', { cls: 'rv-att-sr' }, [
        el('span', { cls: 'rv-att-route', text: (sr.specialist || 'Specialist') + ': couldn’t decide' }),
        ' ' + (sr.why || '') + (sr.date ? ' (' + sr.date + ')' : ''),
      ]));
    } else if (v.route && v.route.indexOf('specialist:') === 0) {
      pop.appendChild(el('p', { cls: 'rv-att-sr', text: 'Waiting for the ' + v.route.slice(11) + ' specialist.' }));
    }
    var list = el('dl', { cls: 'rv-att-factors' });
    var editable = att.canCorrect ? att.correctable || [] : [];
    FACTORS.forEach(function (f) {
      var rated = v.factors[f.key] || {};
      var now = corr[f.key] || rated.value;
      var value;
      if (editable.indexOf(f.key) >= 0) {
        value = el('select', { 'aria-label': f.name });
        f.values.forEach(function (x) {
          var o = el('option', { value: x, text: x + (x === rated.value && corr[f.key] ? ' (rater)' : '') });
          if (x === now) o.selected = true;
          value.appendChild(o);
        });
        value.addEventListener('change', function () { correct(id, f.key, value.value, status); });
      } else value = el('span', { cls: 'rv-att-value', text: now || '?' });
      var status = el('span', { cls: 'rv-att-status', 'aria-live': 'polite' });
      list.appendChild(el('dt', {}, [f.name]));
      var dd = el('dd', {}, [value, corr[f.key] ? el('span', { cls: 'rv-att-was', text: ' corrected from ' + rated.value }) : null, status]);
      if (rated.why) dd.appendChild(el('div', { cls: 'rv-att-why', text: rated.why }));
      if (f.key === 'decided' && rated.origin) {
        var origin = 'Origin: ' + rated.origin + (rated.on ? ', on ' + rated.on : '') + (rated.date ? ', ' + rated.date : '');
        dd.appendChild(el('div', { cls: 'rv-att-why', text: origin }));
        if (rated.quote) dd.appendChild(el('blockquote', { cls: 'rv-att-quote', text: rated.quote }));
      }
      list.appendChild(dd);
    });
    pop.appendChild(list);
    if (!att.canCorrect) pop.appendChild(el('p', { cls: 'rv-att-note', text: 'Read-only: correcting a factor needs the attention-rater skill, which this server could not load.' }));
  }

  function correct(id, factor, value, status) {
    status.textContent = ' Saving…';
    rs.api('POST', '/api/factors', { target: id, factor: factor, value: value }).then(function (r) {
      var v = att.items[id];
      if (v) {
        v.level = r.attention.level; v.page = r.attention.page; v.route = r.attention.route; v.step = r.attention.step;
        v.corrections = (r.entry && r.entry.factors) || null;
      }
      setLevel(id, r.attention.level, r.attention.page);
      if (open && open.id === id) draw(id);
    }, function (err) {
      status.textContent = ' Not saved: ' + err.message;
    });
  }

  var style = document.createElement('style');
  style.textContent = [
    '.rv-att-pill { font: inherit; font-size: 0.75rem; line-height: 1.4; padding: 0 0.5em; margin-right: 0.5em; border-radius: 1em; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; opacity: 0.85; vertical-align: middle; }',
    '.rv-att-pill[data-level="review"] { font-weight: 600; opacity: 1; }',
    '.rv-att-pill[data-level="skip"] { opacity: 0.6; }',
    '.rv-att-pop { position: absolute; z-index: 1000; max-width: min(32rem, calc(100vw - 16px)); padding: 0.6rem 0.8rem; font-size: 0.85rem; background: Canvas; color: CanvasText; border: 1px solid GrayText; border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.2); }',
    '.rv-att-pop p { margin: 0 0 0.4rem; }',
    '.rv-att-route { display: inline-block; font-size: 0.75rem; padding: 0 0.4em; border: 1px solid GrayText; border-radius: 3px; }',
    '.rv-att-factors { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 0.8rem; }',
    '.rv-att-factors dt { font-weight: 600; }',
    '.rv-att-factors dd { margin: 0; }',
    '.rv-att-why, .rv-att-was, .rv-att-note, .rv-att-status { opacity: 0.75; }',
    '.rv-att-quote { margin: 0.2rem 0 0; padding-left: 0.6rem; border-left: 2px solid GrayText; font-style: italic; }',
  ].join('\n');
  document.head.appendChild(style);

  rs.onState(apply);
})();
