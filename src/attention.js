// The level pill and factor popup (attention ratings; see attention.mjs).
// Plain browser JavaScript, inlined after review-client.js. It finds rated
// targets by the page's markers alone (data-target, data-target-head) and
// keeps their data-attention in step with the rating the server sends in
// its state (`attention`). A correctable factor changed in the popup goes to
// POST /api/factors, which saves it and re-rates the item.
//
// A page may draw a level of its own on a target (data-level-mark), one
// nobody rated: a planner note nobody has rated yet. On a rated target the pill replaces
// it. Elsewhere it becomes a button for the same popup: the rating of the
// item the target is about (data-about="on:...") when that is rated, else a
// line saying there is none.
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
  var questions = []; // the server's questions, for the find-decision ones
  var open = null; // { id, pop, pill, mark }: mark is the label of a level mark that isn't a rating
  // "already decided" set to yes: the find panel for these targets is open,
  // and these find-decision questions were put aside with Never mind
  var finding = {};
  var putAside = {};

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

  // Where the item stands with its specialist (specialistState in attention.mjs).
  function specialistText(ss) {
    var name = 'The ' + (ss.specialist ? ss.specialist + ' ' : '') + 'specialist';
    var on = ss.date ? ' (' + ss.date + ')' : '';
    return {
      waiting: name + ' hasn’t reviewed this yet, or their review isn’t recorded.',
      'needs-approval': name + ' has reviewed this' + on + '. Their decision is waiting for your approval.',
      'cant-decide': name + ' reviewed this' + on + ' but couldn’t decide, so it’s yours to decide.',
      decided: name + ' reviewed and decided this' + on + '. Nothing to approve.',
      agreed: name + ' reviewed this' + on + ' and agrees with your decision.',
    }[ss.state] || '';
  }

  function setLevel(id, level, page) {
    targetsFor(id).forEach(function (node) {
      if (page) node.setAttribute('data-attention', page); else node.removeAttribute('data-attention');
      var head = headOf(node);
      var pill = head.querySelector(':scope > .rv-att-pill');
      if (!pill) {
        pill = el('button', { type: 'button', cls: 'rv-att-pill', 'aria-haspopup': 'dialog' });
        head.insertBefore(pill, head.firstChild);
      }
      pill.setAttribute('data-level', level || '');
      pill.textContent = LABEL[level] || level || '?';
      pill.title = 'Attention: ' + (LABEL[level] || level) + '. Click for why.';
    });
  }

  function apply(s) {
    att = s && s.attention;
    questions = (s && s.questions) || [];
    var items = (att && att.items) || {};
    // pills for targets no longer rated go
    [].forEach.call(document.querySelectorAll('.rv-att-pill'), function (p) {
      var t = p.closest('[data-accepts][data-target]');
      if (!t || !items[t.getAttribute('data-target')]) p.remove();
    });
    Object.keys(items).forEach(function (id) { setLevel(id, items[id].level, items[id].page); });
    [].forEach.call(document.querySelectorAll('[data-level-mark]'), function (m) { dressMark(m, items); });
    if (open) {
      if (items[open.id] || open.mark) draw(open.id); else close();
    }
  }

  // A level mark: hidden where the pill says the rating, else a button.
  function dressMark(m, items) {
    var t = m.closest('[data-accepts][data-target]');
    if (!t || skip(m)) return;
    m.style.display = items[t.getAttribute('data-target')] ? 'none' : '';
    if (m.tagName === 'BUTTON') return;
    var b = el('button', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Attention: ' + m.textContent + '. Click for why.' });
    [].forEach.call(m.attributes, function (a) { b.setAttribute(a.name, a.value); });
    b.classList.add('rv-att-mark');
    b.textContent = m.textContent;
    m.parentNode.replaceChild(b, m);
  }

  // One listener for every pill and mark, not one on each: the page copies
  // cards into place and into previews, and a copied node keeps no listeners.
  // In the capture phase, so a click on one means nothing else to the page.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.rv-att-pill, .rv-att-mark');
    var t = b && b.closest('[data-accepts][data-target]');
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.classList.contains('rv-att-mark')) toggle(t.getAttribute('data-about') || t.getAttribute('data-target'), b, b.textContent);
    else toggle(t.getAttribute('data-target'), b);
  }, true);

  function close() {
    if (open) { open.pop.remove(); open.pill.setAttribute('aria-expanded', 'false'); }
    open = null;
  }
  function toggle(id, pill, mark) {
    if (open && open.pill === pill) return close();
    close();
    var pop = el('div', { cls: 'rv-att-pop', role: 'dialog', 'aria-label': 'Why this level' });
    document.body.appendChild(pop);
    open = { id: id, pop: pop, pill: pill, mark: mark };
    pill.setAttribute('aria-expanded', 'true');
    draw(id);
    var r = pill.getBoundingClientRect();
    pop.style.top = (window.scrollY + r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('click', function (e) { if (open && !open.pop.contains(e.target)) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  function draw(id) {
    var v = att && att.items[id];
    var pop = open.pop;
    pop.textContent = '';
    if (open.mark) {
      var why = 'Marked ' + open.mark + ' by whoever wrote it; the rater hasn’t rated it.';
      pop.appendChild(el('p', { cls: 'rv-att-sr', text: v ? why + ' It is about ' + id.slice(id.lastIndexOf('.') + 1).replace(/^on:/, '') + ', rated below. Correcting a factor re-rates that.' : why + ' Nothing it is about has been rated, so there are no factors to show.' }));
    }
    if (!v) return;
    var corr = v.corrections || {};
    var head = el('p', { cls: 'rv-att-head' }, [
      el('strong', { text: LABEL[v.level] || v.level }),
      ' ',
      el('span', { cls: 'rv-att-route', text: v.specialistState && v.specialistState.state === 'needs-approval' ? 'Needs your approval' : routeText(v.route) }),
    ]);
    if (v.rated && v.rated.level !== v.level) head.appendChild(el('span', { cls: 'rv-att-was', text: ' rated ' + (LABEL[v.rated.level] || v.rated.level) + ' before your corrections' }));
    pop.appendChild(head);
    var ss = v.specialistState;
    if (ss) {
      pop.appendChild(el('p', { cls: 'rv-att-sr', 'data-specialist-state': ss.state, text: specialistText(ss) }));
      if (ss.decision) pop.appendChild(el('p', { cls: 'rv-att-sr', text: 'Their decision: ' + ss.decision }));
      if (ss.why) pop.appendChild(el('p', { cls: 'rv-att-sr rv-att-why', text: ss.why }));
    }
    var list = el('dl', { cls: 'rv-att-factors' });
    var editable = att.canCorrect ? att.correctable || [] : [];
    FACTORS.forEach(function (f) {
      var rated = v.factors[f.key] || {};
      var now = corr[f.key] || rated.value;
      if (f.key === 'decided' && finding[id] && !v.decision) now = 'yes'; // looking for where they said it
      var value;
      if (editable.indexOf(f.key) >= 0) {
        value = el('select', { 'aria-label': f.name });
        f.values.forEach(function (x) {
          var o = el('option', { value: x, text: x + (x === rated.value && corr[f.key] ? ' (rater)' : '') });
          if (x === now) o.selected = true;
          value.appendChild(o);
        });
        value.addEventListener('change', function () {
          // "already decided" to yes: find where the reviewer said it first;
          // it's recorded only once they confirm a quote or type the decision
          if (f.key === 'decided' && value.value === 'yes' && rated.value !== 'yes' && !v.decision) {
            finding[id] = true;
            if (!findQuestion(id)) find(id, '', status);
            draw(id);
            return;
          }
          correct(id, f.key, value.value, status);
        });
      } else value = el('span', { cls: 'rv-att-value', text: now || '?' });
      var status = el('span', { cls: 'rv-att-status', 'aria-live': 'polite' });
      list.appendChild(el('dt', {}, [f.name]));
      var dd = el('dd', {}, [value, corr[f.key] ? el('span', { cls: 'rv-att-was', text: ' corrected from ' + rated.value }) : null, status]);
      if (rated.why) dd.appendChild(el('div', { cls: 'rv-att-why', text: rated.why }));
      if (f.key === 'decided' && v.decision) {
        var d = v.decision;
        dd.appendChild(el('div', { cls: 'rv-att-why', text: 'You decided it' + (d.how === 'typed' ? ', in your words here' : '') + (d.date ? ', ' + d.date : '') + ':' }));
        dd.appendChild(el('blockquote', { cls: 'rv-att-quote', text: d.quote }));
      } else if (f.key === 'decided' && rated.origin) {
        var origin = 'Origin: ' + rated.origin + (rated.on ? ', on ' + rated.on : '') + (rated.date ? ', ' + rated.date : '');
        dd.appendChild(el('div', { cls: 'rv-att-why', text: origin }));
        if (rated.quote) dd.appendChild(el('blockquote', { cls: 'rv-att-quote', text: rated.quote }));
      }
      list.appendChild(dd);
    });
    pop.appendChild(list);
    var fq = findQuestion(id);
    if (!v.decision && (finding[id] || (fq && !putAside[fq.id]))) pop.appendChild(findPanel(id, fq));
    if (!att.canCorrect) pop.appendChild(el('p', { cls: 'rv-att-note', text: 'Read-only: correcting a factor needs the attention-rater skill, which this server could not load.' }));
  }

  // ---- "Already decided" set to yes: find where the reviewer said it ----

  function qTarget(q) {
    return q.note != null ? 'note:' + q.note : q.finding != null ? 'finding:' + q.finding : q.at != null ? 'at:' + q.at : 'on:' + q.on;
  }
  // the latest find-decision question on the item (on any of its targets)
  function findQuestion(id) {
    var v = att && att.items[id];
    var ids = [id];
    if (v) Object.keys(att.items).forEach(function (k) { if (att.items[k].ref === v.ref && ids.indexOf(k) < 0) ids.push(k); });
    var found = null;
    questions.forEach(function (q) { if (q && q.kind === 'find-decision' && ids.indexOf(qTarget(q)) >= 0) found = q; });
    return found;
  }

  function find(id, hint, status) {
    if (status) status.textContent = ' Asking…';
    return rs.api('POST', '/api/decided', { target: id, action: 'find', text: hint || '' }).then(function () {
      if (status) status.textContent = '';
    }, function (err) {
      if (status) status.textContent = ' Not asked: ' + err.message;
    });
  }
  function say(id, text, status) {
    status.textContent = ' Saving…';
    rs.api('POST', '/api/decided', { target: id, action: 'say', text: text }).then(function () {
      delete finding[id];
      status.textContent = '';
    }, function (err) {
      status.textContent = ' Not saved: ' + err.message;
    });
  }
  function useQuote(id, q, action, status) {
    status.textContent = action === 'use' ? ' Saving…' : '';
    rs.api('POST', '/api/proposal', { question: q.id, action: action, fp: q.proposalView.fp }).then(function () {
      if (action === 'use') delete finding[id];
      status.textContent = '';
    }, function (err) {
      status.textContent = ' Not saved: ' + err.message;
    });
  }

  function findPanel(id, q) {
    var box = el('section', { cls: 'rv-att-find', 'aria-label': 'Where you decided it' });
    var status = el('span', { cls: 'rv-att-status', 'aria-live': 'polite' });
    var p = q && q.proposalView;
    box.appendChild(el('p', { cls: 'rv-att-find-head', text: 'You say you already decided this.' }));
    if (!q) {
      box.appendChild(el('p', { text: 'Asking where you said it…' }));
    } else if (q.status !== 'answered') {
      box.appendChild(el('p', { text: q.wakeFailed ? 'Nobody could look for it: the answerer failed. Type the decision below instead.' : q.answering ? 'Looking for where you said it…' : 'Asked where you said it; waiting for an answer.' }));
    } else if (p && p.status === 'open') {
      if (q.replyHtml) {
        var where = el('div', { cls: 'rv-att-reply' });
        where.innerHTML = q.replyHtml; // rendered and escaped by the server, as in the thread view
        box.appendChild(where);
      }
      box.appendChild(el('p', { text: 'Found what may be your words' + (p.fields.date ? ', from ' + p.fields.date : '') + ':' }));
      box.appendChild(el('blockquote', { cls: 'rv-att-quote', text: p.fields.quote }));
      var yes = el('button', { type: 'button', cls: 'rv-att-btn rv-att-main', text: 'That\u2019s it' });
      var no = el('button', { type: 'button', cls: 'rv-att-btn', text: 'Not this' });
      yes.addEventListener('click', function () { useQuote(id, q, 'use', status); });
      no.addEventListener('click', function () { useQuote(id, q, 'dismiss', status); });
      box.appendChild(el('p', {}, [yes, ' ', no, status]));
      return box;
    } else {
      var said = el('div', { cls: 'rv-att-reply' });
      if (q.replyHtml) said.innerHTML = q.replyHtml; // rendered and escaped by the server, as in the thread view
      box.appendChild(said);
      var hint = el('input', { type: 'text', cls: 'rv-att-input', 'aria-label': 'Where you think you said it', placeholder: 'Where you think you said it' });
      var look = el('button', { type: 'button', cls: 'rv-att-btn', text: 'Look there' });
      look.addEventListener('click', function () { if (hint.value.trim()) find(id, hint.value.trim(), status); });
      box.appendChild(el('p', {}, [hint, ' ', look]));
    }
    var typed = el('textarea', { cls: 'rv-att-input', rows: '2', 'aria-label': 'The decision, in your words', placeholder: 'Or type the decision, in your words' });
    var save = el('button', { type: 'button', cls: 'rv-att-btn', text: 'Save as decided' });
    save.addEventListener('click', function () { if (typed.value.trim()) say(id, typed.value.trim(), status); });
    var never = el('button', { type: 'button', cls: 'rv-att-btn', text: 'Never mind: it wasn\u2019t decided' });
    never.addEventListener('click', function () {
      delete finding[id];
      if (q) putAside[q.id] = true;
      draw(id);
    });
    box.appendChild(typed);
    box.appendChild(el('p', {}, [save, ' ', never, status]));
    return box;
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
    '.rv-att-mark { border: 0; cursor: pointer; }',
    '.rv-att-pop { position: absolute; z-index: 1000; max-width: min(32rem, calc(100vw - 16px)); padding: 0.6rem 0.8rem; font-size: 0.85rem; background: Canvas; color: CanvasText; border: 1px solid GrayText; border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.2); }',
    '.rv-att-pop p { margin: 0 0 0.4rem; }',
    '.rv-att-route { display: inline-block; font-size: 0.75rem; padding: 0 0.4em; border: 1px solid GrayText; border-radius: 3px; }',
    '.rv-att-factors { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 0.8rem; }',
    '.rv-att-factors dt { font-weight: 600; }',
    '.rv-att-factors dd { margin: 0; }',
    '.rv-att-why, .rv-att-was, .rv-att-note, .rv-att-status { opacity: 0.75; }',
    '.rv-att-quote { margin: 0.2rem 0 0; padding-left: 0.6rem; border-left: 2px solid GrayText; font-style: italic; }',
    '.rv-att-find { margin-top: 0.6rem; padding-top: 0.5rem; border-top: 1px solid GrayText; }',
    '.rv-att-find-head { font-weight: 600; }',
    '.rv-att-input { font: inherit; width: 100%; box-sizing: border-box; margin: 0.2rem 0; }',
    'input.rv-att-input { width: auto; min-width: 12rem; }',
    '.rv-att-btn { font: inherit; font-size: 0.8rem; padding: 0.1rem 0.6rem; cursor: pointer; }',
    '.rv-att-main { font-weight: 600; }',
    '.rv-att-reply p { margin: 0.2rem 0; }',
  ].join('\n');
  document.head.appendChild(style);

  rs.onState(apply);
})();
