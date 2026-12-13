// What the review controls share, kept from the server's state: the answers
// and questions by target, which targets the page has, and what the reviewer
// has read. One store, made once the page is there; the item actions, the
// progress widget and the note controls read it through a hook
// (review-hooks.mjs), and it tells them of every change. Saves go through
// it, so a save shows on every control for its target at once.
//
// What has been read: a reply counts as new until the reader opens it, kept
// per question id (with the reply's time, so a later reply is new again),
// and the agent's outcome on an answer the same way, under "o:" and the
// target. The server keeps the record for each reviewer (state.seen, saved
// with POST /api/seen), so every device of theirs agrees. Marks made while
// the server can't be reached wait in `pending` and go on the next try. What
// a browser kept before the server did (localStorage, review-ia-seen:*) is
// handed over once, then dropped.
//
// Target ids: "note:<key>", "finding:<id>", "on:<reference>", "at:<address>".

import { canSave } from '../live/connection.mjs';
import { whyNot } from './words.mjs';

export const tid = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);
export const targetOf = (id) => {
  const i = id.indexOf(':');
  return { [id.slice(0, i)]: id.slice(i + 1) };
};
// an entry as it is sent: empty fields left out
export function entryWith(base, change) {
  const entry = { ...base, ...change };
  for (const k of Object.keys(entry)) {
    const v = entry[k];
    if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete entry[k];
  }
  return entry;
}

// `live`: the page's store (src/live/store.mjs). `words`: { agent, work }.
// `drafts`: unsaved text kept per tab (src/live/drafts.mjs).
export function createReview(live, { words, drafts }) {
  let state = null;
  let answers = {}; // target id -> entry
  let byTarget = {}; // target id -> questions
  let names = {}; // target id -> { kind, name }, for every target the state has
  let walkAt = {}; // target id of each part of the walkthrough -> true
  const propStatus = {}; // question id -> { text, retry } after a failed or refused click
  const fails = {}; // target id -> { message, retry() } after a save that failed
  const adopted = {}; // target id -> how many entries the server recorded there that the reviewer chose
  const listeners = new Set();
  let version = 0;
  const emit = () => {
    version += 1;
    listeners.forEach((f) => f());
  };

  // ---- What has been read ----
  let seen = {};
  let pending = {};
  let flushing = false;
  let first = true;
  let reviewer = null; // whose marks the last state held
  const oldKey = () => `review-ia-seen:${(state && state.solution) || ''}`;
  const dropOld = () => { try { localStorage.removeItem(oldKey()); } catch {} };
  function oldMarks() {
    try { return JSON.parse(localStorage.getItem(oldKey()) || '{}') || {}; } catch { return {}; }
  }
  function flushSeen() {
    const marks = { ...pending };
    if (flushing || !Object.keys(marks).length) return;
    flushing = true;
    live.api('POST', '/api/seen', { marks }).then(() => {
      flushing = false;
      for (const k of Object.keys(marks)) if (pending[k] === marks[k]) delete pending[k];
      if (!Object.keys(pending).length) dropOld(); else flushSeen();
    }, () => { flushing = false; }); // kept; tried again with the next mark, state or connection
  }
  function handOver(fromServer) {
    const old = oldMarks();
    let any = false;
    for (const k of Object.keys(old)) {
      if (typeof old[k] === 'string' && old[k] && fromServer[k] === undefined && pending[k] === undefined) {
        pending[k] = old[k];
        seen[k] = old[k];
        any = true;
      }
    }
    if (any) flushSeen(); else dropOld();
  }
  const isNew = (q) => Boolean(q && q.status === 'answered' && q.replyHtml) && seen[q.id] !== (q.replied || 'yes');
  const outcomeNew = (id) => { const a = answers[id]; return Boolean(a && a.outcomeHtml) && seen[`o:${id}`] !== (a.resolved || 'yes'); };
  // marks the replies in `qs`, and the outcome on target `id`, as read
  function markSeen(qs, id) {
    const marks = {};
    for (const q of qs) if (isNew(q)) marks[q.id] = q.replied || 'yes';
    if (id && outcomeNew(id)) marks[`o:${id}`] = answers[id].resolved || 'yes';
    if (!Object.keys(marks).length) return;
    Object.assign(seen, marks);
    Object.assign(pending, marks);
    flushSeen();
    emit();
  }
  // every reply and outcome at once ("Mark all as read")
  let allSeen = 0; // how many times everything was marked read: an open panel drops the "new" it holds
  function markAllSeen() {
    allSeen += 1;
    markSeen(((state && state.questions) || []).filter((q) => q && typeof q === 'object'), null);
    for (const id of Object.keys(answers)) markSeen([], id);
  }
  // how many outcomes show as new on the page (one on something since gone from it doesn't)
  const newOutcomes = () => Object.keys(answers).filter((id) => names[id] && outcomeNew(id)).length;

  // ---- The state ----
  function apply(s) {
    state = s;
    // what the server has, plus what is still on its way to it
    const server = s.seen && typeof s.seen === 'object' ? s.seen : {};
    if (reviewer !== (s.reviewer || '')) pending = {};
    reviewer = s.reviewer || '';
    seen = { ...server, ...pending };
    if (first) handOver(server); else if (Object.keys(pending).length) flushSeen();
    first = false;
    answers = {};
    for (const e of s.answers || []) if (e && typeof e === 'object') answers[tid(e)] = e;
    byTarget = {};
    for (const q of s.questions || []) if (q && typeof q === 'object') (byTarget[tid(q)] = byTarget[tid(q)] || []).push(q);
    names = {};
    walkAt = {};
    for (const it of s.items || []) {
      const key = it.dom.indexOf(`${it.type}-`) === 0 ? it.dom.slice(it.type.length + 1) : it.on;
      names[`on:${it.on}`] = { kind: it.type, name: key };
    }
    for (const n of s.notes || []) names[`note:${n.note}`] = { kind: 'note', name: n.name || n.note };
    for (const f of s.findings || []) names[`finding:${f.finding}`] = { kind: 'finding', name: f.name || f.finding };
    for (const w of s.walkthrough || []) {
      walkAt[`at:${w.at}`] = true;
      names[`at:${w.at}`] = { kind: w.block ? (w.block === 'order' ? 'build order' : w.block === 'flow' ? 'flow' : 'map') : w.at === 'summary' ? 'the' : 'section', name: w.at === 'summary' ? 'summary' : w.name };
    }
    emit();
  }
  live.onState(apply);
  // back in contact: marks that waited go now
  live.onConnection(() => flushSeen());

  // Whether the state has this target. A part of the walkthrough is acted on
  // in the page itself, never inside a preview (`inPreview`).
  function known(target, inPreview) {
    if (!state || !target) return false;
    if (target.indexOf('at:') === 0) return !inPreview && Boolean(walkAt[target]);
    return Boolean(names[target]);
  }
  // How the panel names a target; one gone from the work since, without the path to it.
  function label(id) {
    const n = names[id];
    if (n) return `${n.kind} ${n.name}`;
    const key = String(id).replace(/^\w+:/, '').replace(/(?:solution-spec\.(?:components|connections|constraints|no-gos)\.|requirements\.|solution-spec\.)/g, '');
    return `no longer in the ${words.work}: ${key}`;
  }

  // ---- Saving ----
  const offline = () => !canSave(live.connection());
  const whyOffline = () => whyNot(live.connection());

  // Sends the whole entry for a target, with `change` applied. `extra` goes
  // with this request only and is never kept in the entry. `status(text)`
  // says how it went on the control it came from. Resolves to whether it was
  // saved; a failure is kept (fail(id)) with a way to retry it.
  function save(id, change, status, extra) {
    const entry = entryWith(answers[id] || targetOf(id), change);
    if (status) status('Saving…');
    // the next save builds on this one, even before the server's state comes back
    const before = answers[id];
    answers[id] = entry;
    emit();
    return live.api('POST', '/api/answer', extra ? { ...entry, ...extra } : entry).then(() => {
      delete fails[id];
      if (status) status('Saved');
      emit();
      return true;
    }, (err) => {
      // back to what is really saved (a tick or verdict that didn't take), and say so on the control
      if (answers[id] === entry) { if (before) answers[id] = before; else delete answers[id]; }
      if (status) status(`Not saved: ${err.message}`);
      fails[id] = { message: err.message, retry: () => { delete fails[id]; emit(); return save(id, change, status, extra); } };
      emit();
      return false;
    });
  }

  function putQuestion(x) {
    if (!x || !x.id) return;
    for (const k of Object.keys(byTarget)) byTarget[k] = byTarget[k].map((y) => (y.id === x.id ? x : y));
    if (state && state.questions) state = { ...state, questions: state.questions.map((y) => (y && y.id === x.id ? x : y)) };
  }
  function findQuestion(qid) {
    let all = (state && state.questions) || [];
    for (const k of Object.keys(byTarget)) all = all.concat(byTarget[k]);
    for (let i = all.length - 1; i >= 0; i--) if (all[i] && all[i].id === qid) return all[i];
    return null;
  }

  // The reviewer's comment on a target, the whole entry sent with its other fields.
  function saveComment(id, text) {
    const entry = entryWith(answers[id] || targetOf(id), { comment: text.trim() });
    return live.api('POST', '/api/answer', entry).then((r) => {
      const saved = (r && r.entry) || entry;
      if (Object.keys(saved).length > 1) answers[id] = saved; else delete answers[id];
      emit();
      return saved;
    });
  }
  function ask(id, text) {
    return live.api('POST', '/api/question', { ...targetOf(id), text }).then((r) => {
      const question = r && r.question;
      if (question) {
        const list = (byTarget[id] = byTarget[id] || []);
        if (!list.some((x) => x.id === question.id)) list.push(question);
        emit();
      }
      return question;
    });
  }

  // Use, Dismiss or Show again on a proposed answer. The server records the
  // proposal as it stored it, never text from the page, and only if it is
  // still the one the page showed (fp). Resolves to the entry recorded, if any.
  function proposal(qid, action, fp) {
    if (offline()) {
      propStatus[qid] = { text: whyOffline() };
      emit();
      return Promise.resolve(null);
    }
    propStatus[qid] = { text: action === 'use' ? 'Saving…' : 'Sending…' };
    emit();
    return live.api('POST', '/api/proposal', { question: qid, action, fp }).then((r) => {
      delete propStatus[qid];
      if (r && r.entry) answers[tid(r.entry)] = r.entry;
      if (r && r.question) putQuestion(r.question);
      emit();
      return (action === 'use' && r && r.entry) || null;
    }, (err) => {
      // a refusal (out of date, changed since shown) is said as it is; a failed save can be retried
      propStatus[qid] = err.status === 409 ? { text: `Not recorded: ${err.message}.` } : { text: `Not saved: ${err.message}. Nothing was recorded; the proposal is kept.`, retry: action };
      emit();
      return null;
    });
  }
  function setPropStatus(qid, text) {
    propStatus[qid] = { text };
    emit();
  }

  // ---- Opening an item's thread, for the other parts of the page ----
  // open(target, mode, opener): scrolls to the first place the item's actions
  // sit (opening any fold around it) and opens its thread; false when the item
  // has no actions on the page. A target no longer in the work has no place
  // on the page: with `opener` (the widget's row), its thread opens there, to
  // read only. The item actions provide it.
  let opener = null;

  // The server recorded an entry the reviewer chose but did not type (a
  // proposed answer used): the boxes show it now, over any text typed or kept
  // there, which it replaces.
  function adopt(entry) {
    if (!entry || typeof entry !== 'object') return;
    const id = tid(entry);
    answers[id] = entry;
    adopted[id] = (adopted[id] || 0) + 1;
    drafts.clear(`${id}|answer`);
    drafts.clear(`${id}|comment`);
    emit();
  }

  return {
    words,
    draft: drafts,
    adopt,
    adopted: (id) => adopted[id] || 0,
    save,
    fail: (id) => fails[id] || null,
    // the version the page was drawn from, which a "cases reviewed" tick records
    pageVersion: () => live.version(),
    subscribe(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    version: () => version,
    state: () => state,
    answer: (id) => answers[id],
    answers: () => answers,
    questions: (id) => byTarget[id] || [],
    hasName: (id) => Boolean(names[id]),
    known,
    label,
    isNew,
    outcomeNew,
    markSeen,
    markAllSeen,
    allSeen: () => allSeen,
    newOutcomes,
    offline,
    whyOffline,
    saveComment,
    ask,
    proposal,
    propStatus: (qid) => propStatus[qid],
    setPropStatus,
    findQuestion,
    provideOpen(fn) { opener = fn; },
    open: (target, mode, from) => (opener ? opener(target, mode, from) : false),
  };
}
