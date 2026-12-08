// Reviewer settings on the review page: who the review is for, their
// profile (what is always theirs, their specialties and specialists), and
// what their calibration log holds. Plain browser JavaScript, inlined after
// attention.js. It adds a "Reviewer" button to the progress widget's foot and
// talks to GET/POST /api/reviewer (see reviewer.mjs).
(function () {
  var rs = window.reviewServer;
  if (!rs || rs.error) return;

  var FROM = { flag: 'set when the server was started (--reviewers-root / --reviewer)', env: 'set by the environment (REVIEWERS_ROOT / REVIEWER)', settings: 'saved in your settings', ratings: 'the reviewer the ratings were made for', page: 'picked on this page' };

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

  var dlg = el('dialog', { cls: 'rv-rs', 'aria-label': 'Reviewer settings' });
  var body = el('div', { cls: 'rv-rs-body' });
  var shut = el('button', { type: 'button', cls: 'rv-rs-close', 'aria-label': 'Close', text: '×' });
  shut.addEventListener('click', function () { if (!dirty() || window.confirm('Close without saving your profile changes?')) dlg.close(); });
  dlg.appendChild(el('div', { cls: 'rv-rs-head' }, [el('strong', { text: 'Reviewer settings' }), shut]));
  dlg.appendChild(body);
  document.body.appendChild(dlg);

  var view = null;
  var editor = null; // the profile textarea, while shown

  function dirty() { return Boolean(editor && view && view.profile && editor.value !== (view.profile.text || '')); }

  function load() {
    body.textContent = 'Loading…';
    return rs.api('GET', '/api/reviewer').then(draw, function (err) { body.textContent = 'Could not load the settings: ' + err.message; });
  }

  function draw(v) {
    view = v;
    editor = null;
    body.textContent = '';
    if (v.problem) body.appendChild(el('p', { cls: 'rv-rs-warn', text: v.problem }));

    // where reviewers live
    var where = el('section', {}, [el('h3', { text: 'Reviewers folder' })]);
    if (v.root) {
      where.appendChild(el('p', {}, [el('code', { text: v.root })]));
      where.appendChild(el('p', { cls: 'rv-rs-note', text: 'This is ' + (FROM[v.rootFrom] || v.rootFrom) + '.' }));
    } else {
      where.appendChild(el('p', { text: 'None is set, so ratings can’t be made for anyone and corrections can’t be logged.' }));
      where.appendChild(el('p', { cls: 'rv-rs-note', text: 'Set it when starting the server (--reviewers-root <folder>), with REVIEWERS_ROOT, or as "reviewersRoot" in ' + v.settingsFile + '.' }));
    }
    body.appendChild(where);

    // who
    var whoSec = el('section', {}, [el('h3', { text: 'Reviewing as' })]);
    var status = el('span', { cls: 'rv-rs-status', 'aria-live': 'polite' });
    if (v.root) {
      var pick = el('select', { 'aria-label': 'Reviewer' });
      var names = v.reviewers.slice();
      if (v.reviewer && names.indexOf(v.reviewer) < 0) names.unshift(v.reviewer);
      names.forEach(function (n) {
        var o = el('option', { value: n, text: n });
        if (n === v.reviewer) o.selected = true;
        pick.appendChild(o);
      });
      pick.appendChild(el('option', { value: '', text: 'Someone new…' }));
      if (!v.reviewer) pick.value = '';
      var name = el('input', { type: 'text', cls: 'rv-rs-name', 'aria-label': 'New reviewer’s name', placeholder: 'name, such as sam', hidden: '' });
      var use = el('button', { type: 'button', cls: 'rv-rs-btn', text: 'Use' });
      pick.addEventListener('change', function () { name.hidden = pick.value !== ''; if (!name.hidden) name.focus(); });
      name.hidden = pick.value !== '';
      use.addEventListener('click', function () {
        var who = pick.value || name.value.trim();
        if (!who) { status.textContent = ' Type a name first.'; return; }
        if (dirty() && !window.confirm('Switch without saving your profile changes?')) return;
        status.textContent = ' Saving…';
        rs.api('POST', '/api/reviewer', { action: 'choose', reviewer: who }).then(draw, function (err) { status.textContent = ' ' + err.message; });
      });
      whoSec.appendChild(el('p', {}, [pick, ' ', name, ' ', use, status]));
      if (v.reviewer) whoSec.appendChild(el('p', { cls: 'rv-rs-note', text: (v.reviewerFrom === 'settings' || v.reviewerFrom === 'page' ? 'Saved for next time too.' : 'This is ' + (FROM[v.reviewerFrom] || v.reviewerFrom) + '. Picking someone here holds for this server and is saved for next time.') }));
    } else if (v.reviewer) {
      whoSec.appendChild(el('p', { text: v.reviewer }));
    } else whoSec.appendChild(el('p', { text: 'Nobody yet.' }));
    if (v.ratedFor && v.reviewer && v.ratedFor !== v.reviewer) {
      whoSec.appendChild(el('p', { cls: 'rv-rs-warn', text: 'The attention ratings on this page were made for ' + v.ratedFor + ', not ' + v.reviewer + '. They change only when the rater runs again for ' + v.reviewer + '.' }));
    }
    body.appendChild(whoSec);

    // their profile
    if (v.root && v.reviewer && v.reviewers.indexOf(v.reviewer) < 0) {
      body.appendChild(el('p', { cls: 'rv-rs-note', text: v.reviewer + ' has no folder in the reviewers folder yet. Use creates one, with a profile to fill in.' }));
    } else if (v.root && v.reviewer && v.profile) {
      var prof = el('section', {}, [el('h3', { text: 'Profile' })]);
      prof.appendChild(el('p', { cls: 'rv-rs-note', text: 'What is always yours, your specialties, and which specialists take which areas. The attention rater reads it on every run.' }));
      editor = el('textarea', { cls: 'rv-rs-profile', rows: '14', 'aria-label': 'Profile, in Markdown', spellcheck: 'true' });
      editor.value = v.profile.text || '';
      var save = el('button', { type: 'button', cls: 'rv-rs-btn rv-rs-main', text: 'Save profile' });
      var pstatus = el('span', { cls: 'rv-rs-status', 'aria-live': 'polite' });
      save.addEventListener('click', function () {
        pstatus.textContent = ' Saving…';
        rs.api('POST', '/api/reviewer', { action: 'profile', text: editor.value, hash: v.profile.hash }).then(function (nv) {
          draw(nv);
        }, function (err) { pstatus.textContent = ' ' + err.message; });
      });
      prof.appendChild(editor);
      prof.appendChild(el('p', {}, [save, pstatus]));
      body.appendChild(prof);
    }

    // their calibration log
    if (v.root && v.reviewer) {
      var cal = el('section', {}, [el('h3', { text: 'Calibration log' })]);
      if (!v.log || !v.log.total) cal.appendChild(el('p', { text: 'Empty. It fills as you correct ratings and as misses are traced.' }));
      else {
        cal.appendChild(el('p', { text: v.log.total + ' entr' + (v.log.total === 1 ? 'y' : 'ies') + '.' }));
        [['Corrections', v.log.corrections], ['Misses', v.log.misses]].forEach(function (pair) {
          var keys = Object.keys(pair[1] || {});
          if (!keys.length) return;
          var ul = el('ul');
          keys.forEach(function (k) { ul.appendChild(el('li', { text: k + ': ' + pair[1][k] })); });
          cal.appendChild(el('p', { text: pair[0] + ':' }));
          cal.appendChild(ul);
        });
      }
      body.appendChild(cal);
    }
  }

  function open() {
    if (!dlg.open) dlg.showModal();
    load();
  }
  dlg.addEventListener('cancel', function (e) { if (dirty() && !window.confirm('Close without saving your profile changes?')) e.preventDefault(); });

  // the entry point: in the progress widget's foot, else a small button of its own
  var btn = el('button', { type: 'button', cls: 'rv-rs-open', text: 'Reviewer settings' });
  btn.addEventListener('click', open);
  var foot = document.querySelector('.pw-foot');
  if (foot) foot.appendChild(btn);
  else {
    btn.classList.add('rv-rs-float');
    document.body.appendChild(btn);
  }
  window.reviewerSettings = { open: open };

  var style = document.createElement('style');
  style.textContent = [
    '.rv-rs { width: min(40rem, calc(100vw - 16px)); max-height: calc(100vh - 32px); padding: 0; border: 1px solid GrayText; border-radius: 6px; background: Canvas; color: CanvasText; }',
    '.rv-rs::backdrop { background: rgba(0, 0, 0, 0.4); }',
    '.rv-rs-head { display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0.4rem 0.4rem 1rem; border-bottom: 1px solid GrayText; position: sticky; top: 0; background: Canvas; }',
    '.rv-rs-close { min-width: 44px; min-height: 44px; border: 0; background: none; color: inherit; font-size: 1.5rem; cursor: pointer; }',
    '.rv-rs-body { padding: 0.2rem 1rem 1rem; font-size: 0.9rem; }',
    '.rv-rs-body h3 { font-size: 0.95rem; margin: 0.9rem 0 0.3rem; }',
    '.rv-rs-body p { margin: 0.25rem 0; }',
    '.rv-rs-note, .rv-rs-status { opacity: 0.75; }',
    '.rv-rs-warn { color: #b45309; }',
    '.rv-rs-profile { width: 100%; box-sizing: border-box; font: 0.85rem/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; }',
    '.rv-rs-btn, .rv-rs-open { font: inherit; font-size: 0.85rem; padding: 0.15rem 0.7rem; cursor: pointer; }',
    '.rv-rs-main { font-weight: 600; }',
    '.rv-rs-name { font: inherit; }',
    '.rv-rs-float { position: fixed; left: 8px; bottom: 8px; z-index: 4; }',
  ].join('\n');
  document.head.appendChild(style);
})();
