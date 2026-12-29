#!/usr/bin/env node
// A small local review server for a folder under review: whatever the
// feeding skill's adapter reviews (see README.md). A skill runs it through a
// small script of its own that hands over its adapter (runCli below); the
// solution planner's is its scripts/review-server.mjs:
//
//   node review-server.mjs <solution folder> [--port n] [--name <name>] [--allow-host <name>.ts.net]... [--wake-command "<command line>"] [--wake-timeout <seconds>] [--session-id <id>] [--session-title <title>]
//   node review-server.mjs watch <solution folder>
//   node review-server.mjs reply <solution folder> <id> (--text "..." | --file <path>) [--propose-...]
//   node review-server.mjs outcome <solution folder> (--note <key> | --on <ref> | --at <address> | --finding <id>) (--text "..." | --file <path>) [--status fixed|moot|logged|not-fixed] [--answers <sum>]
//   node review-server.mjs revising <solution folder> [--minutes n]
//   node review-server.mjs revised <solution folder>
//   node review-server.mjs wait <solution folder>
//   node review-server.mjs received <solution folder>
//
// The first serves the review page, rendered fresh from the files on each
// request, tells the page when spec/ or the presentation changes (the page
// offers a reload; only the error page reloads by itself), and keeps the
// reviewer's answers and questions in review/answers.yaml and
// review/questions.yaml. On start it prints one line to stdout:
//   SERVING http://127.0.0.1:<port>/<name>/
// and then one line per question asked on the page:
//   QUESTION {"id":"q1",...}
// and one when the reviewer says the review is complete (review-completion.mjs):
//   COMPLETE {"at":"...","reviewer":"..."}
// Everything else (check results, notices) goes to stderr. The second writes
// the planner's reply to a question, the third the planner's outcome on an
// answer; a running server pushes either to the page. The last two mark a
// revision in progress (review-revision.mjs), during which the server keeps
// showing the plan as it was before it.
// See references/review-answers-format.md.

import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, fstatSync, mkdirSync, readFileSync, unlinkSync, watch } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { SourceError, describeRefs, listCommits, listSources, readerAtRef } from './diff-sources.mjs';

export { SourceError };
import { globBases, globsMatch, deepGlob, filesStamp, lastModified } from './globs.mjs';
import { addressOf, findTarget } from './review-address.mjs';
import { CommandLineError, PRESENCE_MS, WAKE_ENV, WAKE_TIMEOUT_MS, createWaker } from './review-wake.mjs';
import { SECRET_HEADER, WatchError, newSecret, readOldToken, readServerFile, removeServerFile, watchServer, writeServerFile } from './review-watch.mjs';
import {
  ANSWERS, FileError, NO_REVIEWER, QUESTIONS, actOnProposal, addSeen, checkSeenMarks, readSeen, addReply, carryOutcome, carryProposedBy, casesState, checkDecision, checkProposal, newQuestion, normalizeAnswer,
  proposalView, questionLine, readAnswers, readQuestions, setAnswer, setOutcome, stampReviewed, staleAnswers, staleQuestions, updateAnswers, updateQuestions,
  DISMISSALS, TICKS, logFinding, unlogFinding, dropGoneTicks, moveTicks, readDismissals, readReview, updateDismissals, updateReview,
} from './review-files.mjs';
import { AttentionError, LEVEL_LABEL, PAGE_LEVEL, applyCorrection, attentionConfig, writeTold, attentionView, correctableOf, decidedOn, correctedReader, correctionLines, ratedTargets, readAllRatings, decisionOn, findingDecisions, provenanceProblem, readProvenance, readRatings, rerate } from './attention.mjs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ErrorPage } from './build/error-page.mjs';
import { changesTags, docAdapter } from './review-doc.mjs';
import { STYLE_FILES, buildOf, modulesHash, readClient, readClientOnce } from './build-id.mjs';
import { CLIENT_BUNDLE, clientBundleTag } from './client-tag.mjs';
import { DEFAULT_MINUTES, MARK, RevisionError, currentReader, endRevision, heldInMemory, heldReader, revisionStatus, startRevision } from './review-revision.mjs';
import { attend, claimTelling, complete, completeLine, hear, justHeard, justTold, overdue, readCompletion, receive, someoneWaits, tellingFailed, waitForCompletion, whoAsked, withdraw } from './review-completion.mjs';
import { NO_TELL_ENV, canTell, linkTo, plain, sessionOf, tellSession } from './tell-claude-code.mjs';
import { arg } from './review-wake.mjs';
import { lastVisit, recordVisit, versionOf } from './review-visits.mjs';
import { NAME, ReviewerError, addReviewer, checkName, decidesAlone, listReviewers, logSummary, readProfile, readSettings, resolveReviewer, settingsFile, writeProfile, writeSettings } from './reviewer.mjs';
import { esc, isObject } from './util.mjs';
import { folderReader } from './readers.mjs';
import { documentIn, linkOf, withDocument } from './document-data.mjs';
import { UNRECORDED, decidedPart, noteAsks, selectReview } from './select-review.mjs';
import { comeBack, commentSum, findingJudge, findingSum, keptDismissals, markOutdated, replyStatus, salvagedDismissals, stamp } from './finding-records.mjs';
import { CommandError, STATUS_OF } from './command-error.mjs';
import { FileLockError } from './file-update.mjs';
import { GRAPHQL_PATH, createGraphql } from './review-graphql.mjs';
import { text as textOf } from 'node:stream/consumers';
import { Repeater, SlidingBuffer, createPubSub } from 'graphql-yoga';

export { CommandError, STATUS_OF };
import { HubTakenError, alive, hubBundle, hubFile, installedVersion, joinHub, readHub, startHub } from './review-hub.mjs';
import { createRestarter, launchHub, restartCommand, selfCheck } from './hub-restart.mjs';

const OUT_OF_DATE = 'Not saved: the findings have changed since this page was drawn. Reload to read them as they are now.';

// Today on this machine's calendar, as YYYY-MM-DD.
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A problem with how the server was started, said by its message alone.
export class StartError extends Error {}

export const MAX_BODY = 64 * 1024;
export const GRAPHQL_MAX_BODY = 1024 * 1024;
const MAX_REFS = 50; // looked up in one request
const DEBOUNCE_MS = 150;
const HEARTBEAT_MS = 15000; // the page counts a stream silent for 40s as dead
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
// the routes an agent uses, not the page: each needs the folder's secret
const AGENT_ROUTES = ['/api/watch', '/api/watch/heartbeat', '/api/watch/presence'];

// ---- Where the server may be reached -------------------------------------------
//
// The page and its API have no token: anything that can reach the port can
// read and change the review. So the server listens on this machine only,
// and the only other names it answers to are Tailscale ones, reached through
// `tailscale serve` on this machine, which lets in only the tailnet's own
// devices. (A port forwarded at the OS level, or Tailscale Funnel, can't be
// seen from here: README.md says never to.)

export const TAILSCALE_NAME = /\.ts\.net$/i;
const LOOPBACK = ['127.0.0.1', 'localhost'];

export function checkAllowHost(h) {
  if (typeof h !== 'string' || !HOSTNAME.test(h) || !TAILSCALE_NAME.test(h) || h.split('.').length < 4) { // <machine>.<tailnet>.ts.net
    throw new StartError(`--allow-host only takes a Tailscale name, such as my-pc.example.ts.net, not "${h}". The review page has no token, so the server may only be reached from this machine, or from your own devices through tailscale serve on this machine.`);
  }
}

// --bind takes 127.0.0.1 or localhost, the address the server always listens
// on, so it changes nothing; any other address is refused, never ignored.
export function checkBind(address) {
  if (['::1', '[::1]'].includes(String(address).toLowerCase())) {
    throw new StartError(`The review server listens on 127.0.0.1 only, not on the IPv6 loopback "${address}". Leave --bind out, or give --bind 127.0.0.1.`);
  }
  if (!LOOPBACK.includes(String(address).toLowerCase())) {
    throw new StartError(`The review server only listens on this machine (127.0.0.1), not on "${address}". The review page has no token, so anything that can reach the port can read and change the review. To open it from your other devices, run tailscale serve on this machine and start the server with --allow-host <name>.ts.net.`);
  }
}

// ---- A folder's path --------------------------------------------------------------
//
// A folder is served at /<name>/: its folder's own name made into a URL path
// segment (lowercase letters, digits and dashes), or the one given with
// --name. Two folders on the shared server can't have the same name: the
// second is refused, and needs --name.

export const NAME_SHAPE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
// the server's own first path segments
export const RESERVED_NAMES = ['api', 'graphql', 'hub'];

export function folderName(dir) {
  const slug = path.basename(path.resolve(dir)).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 64).replace(/-+$/, '');
  return slug || 'review';
}

export function checkFolderName(name, given) {
  if (!NAME_SHAPE.test(name)) throw new StartError(`--name takes lowercase letters, digits and dashes (up to 64, not starting or ending with a dash), not "${name}"`);
  if (RESERVED_NAMES.includes(name)) throw new StartError(`/${name}/ is one of the server's own paths, so a folder can't be served there. ${given ? 'Choose another --name.' : 'Give the folder a name with --name <name>.'}`);
}
const SCRIPTS_DIR = new URL('.', import.meta.url);
// where the page's own scripts go: filled in for each request, from the files as they are then
const CLIENT_MARK = '<!--review-client-->';
// stands for the bundle's text in the cached page of a ReviewDoc, swapped for the bundle as read for each request
const BUNDLE_MARK = '/*review-client-bundle*/';

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

// A stream's chunks into an HTTP response, at the pace the client reads them:
// when the response's buffer is full, the next chunk waits for 'drain' (or the
// response closing), so a reader that falls behind holds up its own stream,
// whose source drops what it can't keep (the events' SlidingBuffer), and
// never fills the server's memory.
export async function pipeToResponse(body, res) {
  for await (const chunk of body) {
    if (res.destroyed) break;
    if (!res.write(chunk)) {
      await new Promise((resolve) => {
        const done = () => {
          res.off('drain', done);
          res.off('close', done);
          resolve();
        };
        res.on('drain', done);
        res.on('close', done);
      });
    }
  }
}

// How much a watcher's event stream (GET /api/watch) may have waiting
// unread before it is dropped (its `watch` ends, as when the server stops).
export const WATCH_BUFFER_MAX = 1024 * 1024;
export function writeOrDrop(res, text) {
  if (res.destroyed) return;
  if (res.writableLength > WATCH_BUFFER_MAX) res.destroy();
  else res.write(text);
}

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

const badInput = (message) => new CommandError('BAD_INPUT', message);
// how many of the pages' recent send keys a server keeps (see sentKeys)
const SENT_KEYS = 1000;
const MAX_DRAWN = 8; // versions of the page whose files are remembered
const MAX_SUMMED = 500; // and those whose findings' sums are: some 50 bytes a finding
const MAX_VERSIONS = 20; // commits looked at for a version to pick
const conflict = (message) => new CommandError('CONFLICT', message);
// refused because the page is out of date: only reloading it helps
const staleConflict = (message) => new CommandError('CONFLICT', message, { reload: true });

// ---- The server --------------------------------------------------------------

// Starts serving `dir`. `out` receives the stdout lines (SERVING, QUESTION),
// `log` everything else. Resolves once listening, with { url, port, name,
// secret, close }.
// `name` is the folder's path segment (folderName(dir) when not given): the
// folder is served at /<name>/, and on a server of its own at / too.
// `allowHosts` are Tailscale names (*.ts.net) that `tailscale serve` on this
// machine forwards to this port: a Host of that name, with or without a
// port, passes the host check, and an Origin of https://<name> (or
// https://<name>:<port>, when that was the Host) passes the origin check. `bind` must be this machine (checkBind).
// `wakeCommand` is run for a question asked while no watcher is present (see
// review-wake.mjs), `wakeTimeoutMs` limits one run, `presenceMs` is how long
// a watcher's heartbeat counts. `serverFile` writes review/server.json so
// `watch` can find the server; the command line turns it on.
// `adapter` is the feeding skill's (see review-adapter.mjs).
// `host` mounts the folder on a shared server (review-hub.mjs) instead of a
// port of its own: { port, hostAllowed(host), originAllowed(origin, host),
// taken(name), mount(name, serve, info), unmount(name) }. Requests reach
// the folder by its path, /<name>/, which the shared server strips.
// `pollMs` looks at the files that often instead of watching them: on Windows
// a watched folder can't be renamed or moved, and a watch dies with its folder.
export async function startServer(dir, { adapter, host = null, port = 0, allowHosts = [], out = (l) => process.stdout.write(`${l}\n`), log = (l) => process.stderr.write(`${l}\n`), watchFiles = true, pollMs = null, wakeCommand = null, wakeEnv = {}, wakeTimeoutMs = WAKE_TIMEOUT_MS, name: givenName = null, bind = '127.0.0.1', presenceMs = PRESENCE_MS, serverFile = false, revisionPollMs = 1000, heartbeatMs = HEARTBEAT_MS, reviewersRoot = null, reviewer = null, reviewerEnv = process.env, clientDir = null, tell = null } = {}) {
  const { markdown, splitReplyMeta } = await import('./markdown.mjs'); // here, so that the other commands, which draw nothing, don't wait for its parser
  dir = path.resolve(dir);
  checkBind(bind);
  for (const h of allowHosts) checkAllowHost(h);
  const name = givenName ?? folderName(dir);
  checkFolderName(name, givenName !== null);
  const base = `/${name}/`;
  if (host) {
    const other = host.taken(name);
    if (other) throw new StartError(`Another folder, ${other}, is already served as ${base} on the shared review server. Give this one another name with --name <name>.`);
  }
  const extraHosts = allowHosts.map((h) => h.toLowerCase());
  const reviewDir = path.join(dir, 'review');
  const wrong = adapter.check ? adapter.check(dir) : null;
  if (wrong) throw new StartError(wrong);
  const readClientNow = clientDir ? () => readClient(clientDir) : readClientOnce;
  readClientNow();
  // the code that is running, as it was at start-up: the viewer's and the adapter's
  const modules = `${viewerHash()} ${modulesHash([new URL('.', adapter.url)], adapter.codeFiles ?? [])}`;
  const serverTag = (files, version) => serverTagFor({ error: false, build: buildOf(modules, files), version, ...(adapter.words ? { words: adapter.words } : {}), ...(host ? { hub: true } : {}) });
  // the page's token from before pages were reached by path: a link with it is sent on to /<name>/
  const oldToken = readOldToken(reviewDir);
  // the agent-side routes' secret, for this run: `watch` and a wake read it from review/server.json or the environment
  const secret = newSecret();
  const secretBuf = Buffer.from(secret);

  // Attention ratings (attention.mjs): the rater's rule and log module come
  // from the adapter, asked once; without them the popup is read-only.
  const att = attentionConfig(adapter);
  const rater = att ? await att.rater() : null;
  let ratingsProblem = null;
  const ratingsNow = () => {
    if (!att) return null;
    const { ratings, problems } = readAllRatings(dir, readerNow() ?? undefined, att.files, whoNow(), att.targetOf);
    const problem = problems.join('; ') || null;
    if (problem && ratingsProblem !== problem) for (const p of problems) log(`Attention ratings: ${p}`);
    ratingsProblem = problem;
    return ratings;
  };
  const addressOfId = (id) => {
    const i = id.indexOf(':');
    return i < 0 ? {} : { [id.slice(0, i)]: id.slice(i + 1) };
  };
  const attentionState = (targets, list = answers) => {
    if (!att) return null;
    const ratings = ratingsNow();
    // findings are rated in every package that has them: with no ratings yet, they are unrated
    if (!ratings && !(targets.findings?.length && att.files.some((f) => f.of))) return null;
    const onPage = (id) => !findTarget(targets, addressOfId(id)).error;
    return { canCorrect: Boolean(rater), correctable: correctableOf(rater), ...viewOf({ dir, att, rater, ratings, answers: list, targets, who: who(), onPage }) };
  };

  // The rated item a page target stands for: { rated, target, found }, where
  // target is where its corrections live. An item shown twice keeps one set
  // of corrections, on its first target when that is on the page.
  // the corrections on an entry, but not those made on an earlier wording of a finding
  const currentFactors = (list, entry) => (entry && !markOutdated(plan().targets, list).find((e) => e && targetIdOf(e) === targetIdOf(entry))?.outdated?.includes('factors') ? entry.factors ?? null : null);
  const ratedAt = (id) => {
    if (!att) throw badInput('This page has no attention ratings');
    const { targets } = plan();
    const ratings = ratingsNow();
    const rated = ratings && ratedTargets(ratings, att.targetOf)[id];
    if (!rated) throw badInput(`${id} has no rating`);
    let target = rated.primary;
    let found = findTarget(targets, addressOfId(target));
    if (found.error && target !== id) found = findTarget(targets, addressOfId((target = id)));
    if (found.error) throw badInput(found.error);
    return { rated, target, found, targets };
  };

  // The sum of what finding `target` says, for a correction or a decision made
  // on the page version `seen`: refused when that version had other words
  // there, or is one this server doesn't know. Null for anything else than a
  // finding. (A page behind on something else only, such as a level that a
  // correction just before this one changed, showed the same finding.)
  const asShown = (targets, target, seen) => {
    const f = targets.findings?.find((x) => `finding:${x.finding}` === target);
    if (!f) return null;
    const sum = findingSum(f);
    if (findingsIn.get(drawnOf(seen))?.get(f.finding) !== sum) throw outOfDate();
    return sum;
  };
  const outOfDate = () => {
    pushState(); // the pages may not have what changed yet
    return staleConflict(OUT_OF_DATE);
  };

  // A finding with a specialist who hasn't looked yet takes no decision of the
  // reviewer's: it would be saved, and the finding would wait all the same.
  const notWithSpecialist = (targets, target, not = 'Not saved') => {
    const s = target.startsWith('finding:') ? attentionState(targets)?.items[target]?.specialistState : null;
    if (s?.state === 'waiting') throw conflict(`${not}: the ${s.specialist} specialist hasn\u2019t reviewed this yet. You can decide it once they have, or dismiss it now`);
  };

  // Records a told decision on a rated item: the `told` entry in the skill's
  // provenance record, then "already decided" corrected to yes (when the
  // rater is loaded) and the decision kept on the answer, so the popup shows
  // it and calibrate logs the correction. `how` is found (a proposed quote
  // the reviewer confirmed) or typed (the reviewer's own words on the page).
  const recordDecision = (id, { quote, date, how, question = null, seen = null }) => {
    const { rated, target, targets } = ratedAt(id);
    const of = asShown(targets, target, seen);
    notWithSpecialist(targets, target);
    loadAnswers();
    if (answersProblem) throw conflict(`Not saved: ${answersProblem}`);
    let decision;
    try {
      decision = checkDecision({ quote, date: date ?? localDay() });
    } catch (e) {
      if (e instanceof FileError) throw badInput(`Not saved: ${e.message}`);
      throw e;
    }
    const corrected = (list) => {
      const old = list.find((e) => e && typeof e === 'object' && targetIdOf(e) === target);
      let factors = currentFactors(list, old);
      if (rater && correctableOf(rater).includes('decided')) factors = applyCorrection(rated.item, factors, 'decided', 'yes', correctableOf(rater));
      return { old, factors };
    };
    corrected(answers); // a correction that can't be made stops it before anything is written
    try {
      const said = { quote: decision.quote, date: decision.date ?? localDay(), of };
      if (target.startsWith('finding:')) writeTold(dir, att.findingDecisions, rated.ref, said, readProvenance(dir, att.provenance)[rated.ref]);
      else writeTold(dir, att.provenance, rated.ref, said);
    } catch (e) {
      if (e instanceof AttentionError || e instanceof FileLockError) throw conflict(`Not saved: ${e.message}`);
      throw e;
    }
    let entry;
    changeAnswers((fresh) => {
      const { old, factors } = corrected(fresh);
      entry = { ...(old ?? addressOfId(target)) };
      if (factors && Object.keys(factors).length) entry.factors = factors;
      else delete entry.factors;
      entry.decision = { quote: decision.quote, date: decision.date ?? localDay(), how, ...(question ? { question } : {}), ...(of ? { of } : {}) };
      return setAnswer(fresh, entry);
    }, { corrected: target });
    return entry;
  };

  // Reviewer settings (reviewer.mjs): who the review is for. The page's pick
  // holds for this run, and is saved in the settings file for the next.
  let chosen = null;
  const ratedFor = () => (att ? readAllRatings(dir, readerNow() ?? undefined, att.files).ratings?.reviewer ?? null : null);
  const who = () => resolveReviewer({ flags: { reviewersRoot, reviewer: chosen ?? reviewer }, env: reviewerEnv, ratedFor: ratedFor() });
  const whoNow = () => {
    try { return who().reviewer; } catch { return null; }
  };
  const reviewerView = () => {
    const r = who();
    const out = { ...r, settingsFile: settingsFile(reviewerEnv), reviewers: [], ratedFor: ratedFor(), profile: null, log: null, canEdit: false };
    if (r.reviewerFrom === 'flag' && chosen) out.reviewerFrom = 'page';
    if (!r.root) return out;
    out.reviewers = listReviewers(r.root);
    out.canEdit = existsSync(r.root);
    if (r.reviewer && NAME.test(r.reviewer)) {
      try {
        out.profile = readProfile(r.root, r.reviewer);
        out.log = logSummary(r.root, r.reviewer, rater?.log);
      } catch (e) {
        out.problem = e.message;
      }
    }
    return out;
  };

  // what the reviewer has said: the server's own copy, written on every change,
  // and read again when the file changes (the outcome command writes it too)
  // (with the "cases checked" ticks in ticks.yaml joined in: readReview in
  // review-files.mjs; ticks an older version saved in answers.yaml move there first)
  const takeOldTicks = () => {
    try {
      const n = moveTicks(reviewDir);
      if (n) log(`Moved ${n} "cases checked" tick${n === 1 ? '' : 's'} from answers.yaml to ${TICKS}`);
    } catch (e) {
      log(`Could not move the ticks in answers.yaml to ${TICKS}: ${e.message}`);
    }
  };
  takeOldTicks();
  let answers = readReview(reviewDir);
  let answersProblem = null;
  const loadAnswers = () => {
    try {
      takeOldTicks();
      answers = readReview(reviewDir);
      answersProblem = null;
    } catch (e) {
      answersProblem = e.message; // keep the last good copy and say so
    }
    return answers;
  };
  // Changes answers.yaml and ticks.yaml under their locks (file-update.mjs):
  // fn gets the answers with their ticks as they are on disk then, since a
  // command may have written since, and returns the new list (or the same
  // one, to write nothing). Locks are only ever nested in one order,
  // questions.yaml, then the provenance record, then answers.yaml, then
  // ticks.yaml, so two writers can't wait on each other.
  // `fresh`, `corrected`: the target of a verdict, or of a correction, given just now (stamp in finding-records.mjs).
  const changeAnswers = (fn, { fresh = null, corrected = null } = {}) => {
    try {
      const { targets } = plan();
      let before = null;
      answers = updateReview(reviewDir, (list) => {
        const next = fn(list);
        if (!next || next === list) return next;
        before = list;
        return stamp(targets, list, next, { fresh, corrected, items: targets.findings?.length ? attentionState(targets)?.items : {} });
      });
      answersProblem = null;
      if (before && targets.findings?.length) keepDismissals(before);
      return answers;
    } catch (e) {
      if (e instanceof FileError && e.unreadable) {
        answersProblem = e.message;
        throw conflict(`Not saved: ${e.message}`);
      }
      if (e instanceof FileLockError) throw conflict(`Not saved: ${e.message}`);
      throw e;
    }
  };
  // after a save: the record of dismissals that says when one is lost from answers.yaml (review-files.mjs)
  let lastKept = null; // that record as this server last knew it, for when the file is emptied, damaged or deleted
  const rebuildDismissals = (text) => {
    if (text !== null) log(`${DISMISSALS} was emptied or damaged: writing it again from ${lastKept ? 'what was in it' : 'answers.yaml, with every finding that has no verdict as one that may have been dismissed'}`);
    if (lastKept || text === null) return lastKept ?? [];
    const now = adapter.targets(adapter.load(dir).model);
    if (now.walkthrough?.some((w) => w.broken?.length)) throw new Error('the findings can\u2019t be read whole, so it is left as it is');
    return salvagedDismissals(text, now, answers);
  };
  const keepDismissals = (before) => {
    try {
      let kept = null;
      try { kept = readDismissals(reviewDir); } catch {} // damaged
      const deleted = Boolean(lastKept?.length) && !existsSync(path.join(reviewDir, DISMISSALS));
      if (!kept || deleted || keptDismissals(kept, before, answers) !== kept) kept = updateDismissals(reviewDir, (now) => keptDismissals(now, before, answers), rebuildDismissals);
      lastKept = kept;
    } catch (e) {
      log(`Couldn't update ${DISMISSALS}: ${e.message}`); // the answer itself is saved
    }
  };
  keepDismissals(answers); // those saved before there was a record of them
  // what each reviewer has read (review/seen.yaml): kept here, so every device of theirs shows the same new badges
  let seenAll = {};
  try { seenAll = readSeen(reviewDir); } catch (e) { log(`seen.yaml: ${e.message}`); }
  const seenName = () => {
    try { return who().reviewer || NO_REVIEWER; } catch { return NO_REVIEWER; }
  };
  // questions live on disk, because the reply command writes them too
  let lastQuestions = readQuestions(reviewDir);
  let questionsProblem = null;
  const loadQuestions = () => {
    try {
      lastQuestions = readQuestions(reviewDir);
      questionsProblem = null;
    } catch (e) {
      questionsProblem = e.message; // keep the last good copy and say so
    }
    return lastQuestions;
  };
  // Changes questions.yaml under its lock, as changeAnswers does answers.yaml.
  // A file that can't be read throws its FileError (unreadable set).
  const changeQuestions = (fn) => {
    try {
      lastQuestions = updateQuestions(reviewDir, fn);
      questionsProblem = null;
      return lastQuestions;
    } catch (e) {
      if (e instanceof FileLockError) throw conflict(`Not saved: ${e.message}`);
      throw e;
    }
  };

  // Who answers a question: a watcher, or else the wake command (review-wake.mjs)
  const watchStreams = new Set();
  let closedFlag = false;
  let waker;
  // where the server is, filled in once it listens: a wake that stays up can
  // ask whether a watcher is present, and notice the server has gone
  const liveWakeEnv = { REVIEW_ADAPTER: adapter.url, ...wakeEnv };
  try {
    waker = createWaker({
      dir, reviewDir, cli: adapter.cli, command: wakeCommand, env: liveWakeEnv, timeoutMs: wakeTimeoutMs, presenceMs, log,
      onChange: () => { if (!closedFlag) { loadQuestions(); pushState(); } },
      onUnanswered: (info) => sendWatch(info),
    });
  } catch (e) {
    if (e instanceof CommandLineError) throw new StartError(`--wake-command: ${e.message}`);
    throw e;
  }
  // A question as its QUESTION line has it; one whose target has gone keeps its address and text
  const infoOf = (q) => {
    try {
      const { targets } = plan();
      const found = findTarget(targets, { note: q.note, on: q.on, at: q.at, finding: q.finding });
      if (!found.error) return JSON.parse(questionLine(q, found).slice('QUESTION '.length));
    } catch {}
    return { id: q.id, ...(q.note ? { note: q.note } : q.finding ? { finding: q.finding } : q.on ? { on: q.on } : { at: q.at }), text: q.text };
  };
  const sendWatch = (info) => {
    const msg = `event: question\ndata: ${JSON.stringify(info)}\n\n`;
    for (const res of watchStreams) writeOrDrop(res, msg);
  };
  const completeEvent = ({ at, reviewer: by }) => `event: complete\ndata: ${JSON.stringify({ at, reviewer: by })}\n\n`;

  // A revision in progress (review-revision.mjs): while the mark holds, the
  // page, the state, the targets saves are checked against and the changes
  // view all come from the copy taken when it started. `finished` keeps the
  // held version's check results once a hold ends, to tell which are new.
  const modeKey = (st) => (st.status === 'holding' ? `held:${st.started}` : 'live');
  let revision = revisionStatus(dir);
  let heldLines = null;
  let finished = null;
  // the held copy, read into memory while the hold lasts, so "what changed"
  // can compare against the version the reader had once `revised` removes it
  let heldBefore = revision.status === 'holding' ? heldInMemory(dir) : null;
  const checkRevision = () => {
    const st = revisionStatus(dir);
    const was = revision;
    if (st.status === was.status && modeKey(st) === modeKey(was) && st.reason === was.reason) return st;
    revision = st;
    if (st.status === 'holding') {
      finished = null;
      heldBefore = heldInMemory(dir);
      log(`Revision in progress: showing the plan as it was at ${st.started} until it ends`);
    } else if (was.status === 'holding') {
      finished = st.status === 'none' ? { lines: heldLines ?? [], before: heldBefore } : null;
      heldBefore = null;
      log(st.status === 'none' ? 'The revision has ended: showing the files' : `The revision didn't finish cleanly (${st.reason}): showing the files as they are`);
    } else if (st.status === 'unfinished') log(`A revision didn't finish cleanly (${st.reason}): showing the files as they are`);
    if (modeKey(st) !== modeKey(was)) {
      cache = null;
      soon('revision', () => { report(); filesChanged(); pushState(); });
    } else soon('revision', () => pushState());
    return st;
  };
  const readerNow = () => (checkRevision().status === 'holding' ? heldReader(dir) : undefined);
  // What the page is drawn from: the files (the held copy while a revision
  // holds), with the ratings as the reviewer's factor corrections leave them,
  // so every level the page draws (folds, filters, counts) follows them.
  const pageReader = (st) => {
    const base = st.status === 'holding' ? heldReader(dir) : folderReader(dir);
    const reader = att && rater ? correctedReader(base, att.files.map((f) => f.file), () => answers, { targetOf: att.targetOf, rate: rater.rate }) : base;
    // the folder's environment (on the shared server, the one it registered with), for what the page takes from it (readers.mjs)
    return { ...reader, env: reviewerEnv };
  };
  // the corrections the page was drawn with: a new one draws it again
  const correctionsKey = () => JSON.stringify((answers ?? []).filter((a) => a && typeof a === 'object' && a.factors).map((a) => [targetIdOf(a), a.factors]));
  // What "what changed" compares from: as readerNow, and once a revision has
  // ended, the files now carrying the version from before it (see diff-sources.mjs).
  const compareReader = () => {
    const r = readerNow();
    if (r || !finished?.before) return r;
    return Object.assign(folderReader(dir), { before: { reader: finished.before, label: 'The version from before the revision' } });
  };

  // The files each version of the page was drawn from (versionOf), for the
  // last few: a page says which version it shows, and a visit records that one.
  const drawnFrom = new Map();
  // and the sums of the findings each showed (asShown), for many more: a page can stay open while others and reruns change it
  const findingsIn = new Map();
  const rememberFindings = (version, targets) => {
    findingsIn.delete(version);
    findingsIn.set(version, new Map((targets.findings ?? []).map((f) => [f.finding, findingSum(f)])));
    if (findingsIn.size > MAX_SUMMED) findingsIn.delete(findingsIn.keys().next().value);
  };
  const rememberFiles = (version, st) => {
    if (!adapter.files?.snapshot) return;
    const reader = st.status === 'holding' ? heldReader(dir) : folderReader(dir);
    try {
      drawnFrom.delete(version);
      const texts = adapter.files.kept?.(reader) ?? Object.fromEntries(adapter.files.snapshot(reader).map((rel) => [rel, reader.read(rel)]));
      drawnFrom.set(version, versionOf(texts));
      if (drawnFrom.size > MAX_DRAWN) drawnFrom.delete(drawnFrom.keys().next().value);
    } catch (e) {
      log(`Couldn't keep the files of this version: ${e.message}`); // its visit goes unrecorded
    }
  };

  // What the reviewer said of the whole review (review-completion.mjs), and
  // whether a thread is there to hear it. The thread's commands write these
  // files too, so they are looked at every so often (completionCheck).
  const completionNow = () => {
    const c = readCompletion(reviewDir);
    return {
      at: null, reviewer: null, received: null, ...c,
      // someone who is there but let it pass isn't listening to it
      listening: !overdue(c) && (waker.present() || someoneWaits(reviewDir) || justHeard(c)),
      telling: justTold(c),
      link: linkTo(whoAsked(reviewDir)),
    };
  };
  let completion = completionNow();
  const checkCompletion = () => {
    const now = completionNow();
    if (JSON.stringify(now) === JSON.stringify(completion)) return;
    if (now.received && !completion.received) log('The thread acknowledged that the review is complete');
    completion = now;
    pushState();
  };
  // Nobody is there to hear it, or whoever was let it pass: the session that
  // asked for the review is sent a message, once, which starts it again.
  let tellingNow = false; // while the message is on its way, which ends with this process
  const tellAsker = () => {
    const { at, received, listening, told } = completion;
    if (!tell || !at || received || listening || told || revision.status === 'holding') return;
    const session = whoAsked(reviewDir);
    if (!canTell(session)) return;
    try {
      if (!claimTelling(reviewDir, at)) return;
    } catch {
      return; // the file is in use: at the next look
    }
    log('Nobody was listening, so the session that asked for the review is sent a message');
    const text = `The reviewer finished the review of ${name} and said so on the review page. Run this first, which acknowledges it, then apply their answers as your skill says:\nnode ${arg(adapter.cli)} received ${arg(dir)}\nIf it says "Already acknowledged", you have dealt with this review, so do nothing. If it exits 1, they changed something since, and there is nothing to do yet.`;
    const sending = plain(name) && plain(dir) && plain(adapter.cli) ? tell(session, text) : Promise.resolve('the folder has characters in its name that can\u2019t go in a message');
    tellingNow = true;
    sending.then((problem) => {
      if (!problem) return;
      log(`The session couldn't be told: ${problem}`);
      tellingFailed(reviewDir, at, problem);
    }).catch((e) => log(`The session couldn't be told: ${e.message}`)).finally(() => {
      tellingNow = false;
      if (!closedFlag) checkCompletion();
    });
    checkCompletion();
  };
  const withdrawCompletion = (why) => {
    if (!completion.at) return;
    try {
      withdraw(reviewDir, completion.at);
      log(`The review no longer counts as complete: ${why}`);
    } catch (e) {
      log(`Couldn't take back that the review is complete: ${e.message}`);
    }
    completion = completionNow();
  };
  // Something is left to decide again, so it isn't complete. Not told from the
  // copy a revision holds, unless the reviewer opened it again themselves
  // (`own`): the thread may have applied the answers meanwhile.
  const settleCompletion = ({ own = false } = {}) => {
    if (!completion.at || (revision.status === 'holding' && !own)) return;
    let left;
    try {
      const s = state();
      left = selectReview(s, s).left;
    } catch {
      return; // the plan can't be read now
    }
    if (left) withdrawCompletion(`${left} left to decide`);
  };
  // The reviewer changed an answer: what the thread acknowledged isn't all of it any more.
  // One it hasn't acknowledged yet stands, since it reads the answers only then.
  // Read afresh: the acknowledgement may have come since the last look.
  const answerChanged = () => {
    completion = completionNow();
    if (completion.received) withdrawCompletion('the reviewer changed an answer after the thread had it');
    else settleCompletion({ own: true });
    pushState();
  };

  // The plan, rendered once per change to the files.
  let cache = null;
  const current = () => {
    const st = checkRevision();
    const key = `${modeKey(st)}|${correctionsKey()}`;
    if (!cache || cache.key !== key) {
      try {
        const { model, lines } = adapter.load(dir, pageReader(st));
        const html = adapter.render(model, { bodyEnd: CLIENT_MARK, bundle: BUNDLE_MARK });
        // the page carries the document it was drawn from, which its controls, counts and version come from
        const document = documentIn(html);
        if (!document) throw new Error(`The ${adapter.name ?? 'adapter'}'s render gave a page with no document in it: it has to be drawn by renderDoc (review-viewer/review-doc.mjs)`);
        const version = createHash('sha256').update(JSON.stringify(document)).digest('base64url').slice(0, 16);
        cache = { key, html, document, model, lines, targets: withDocument(adapter.targets(model), document), version };
        rememberFiles(cache.version, st);
        rememberFindings(cache.version, cache.targets);
        if (st.status === 'holding') heldLines = lines;
      } catch (e) {
        // what the page and the API say is the message; the stack is for the log alone
        const expected = adapter.isLoadError(e);
        cache = { key, error: expected ? e.message : String(e?.message ?? e), stack: expected ? null : String(e?.stack ?? e) };
      }
    }
    return cache;
  };
  // What the list of reviews says of this one: its kind, its status, and how
  // much is left to decide, as the page itself says it (select-review.mjs).
  let summaryProblem = null;
  const pageSummary = () => {
    const c = current();
    if (c.error) return null;
    let left = null;
    try {
      const s = state();
      left = selectReview(s, s).left;
    } catch (e) {
      // the card goes without its count, and the log says why (once for each reason)
      const why = String(e?.message ?? e);
      if (why !== summaryProblem) log(`${dir}: couldn't count what is left to decide: ${e?.stack ?? e}`);
      summaryProblem = why;
    }
    return { kind: c.document?.kicker ?? null, status: c.document?.status ? { text: c.document.status.text, draft: Boolean(c.document.status.draft) } : null, left };
  };
  // What the page is told of the revision; see src/ui/words.mjs.
  const revisionView = (c) => {
    if (revision.status === 'holding') return { status: 'holding', started: revision.started };
    if (revision.status === 'unfinished') return { status: 'unfinished', reason: revision.reason };
    if (finished) {
      const had = new Set(finished.lines);
      return { status: 'finished', newChecks: c.lines.filter((l) => !had.has(l)) };
    }
    return null;
  };
  // A comparison for the "what changed" view; a bad source is an error
  // message, not a failure, so the page can say what was wrong. 'last-update'
  // is the first source on offer, whichever that is now.
  const comparisonFor = async (source) => {
    try {
      let reader = compareReader();
      if (source === 'last-visit') reader = Object.assign(reader ?? folderReader(dir), { lastVisit: lastVisit(dir, reviewDir, seenName()) });
      if (source === 'last-update') {
        const { sources, note } = await changeSources();
        if (!sources.length) throw new SourceError(note);
        source = sources[0].id;
      }
      return { comparison: await adapter.compare(dir, source, reader), error: null };
    } catch (e) {
      if (e instanceof SourceError || e instanceof FileError || adapter.isLoadError(e)) return { comparison: null, error: e.message };
      // anything else is said on the page too, which stays: the source is in its address, so a reload would fail again
      log(`Comparison with ${source} failed: ${e?.stack ?? e}`);
      return { comparison: null, error: `Couldn't compare with ${source}: ${String(e?.message ?? e)}` };
    }
  };
  // Whether the work can be read as it was at a commit. One that only holds
  // some other file of the folder's (its package.json, say) has nothing to
  // compare with: everything would show as new.
  const readable = new Map(); // commit -> whether it can be, which never changes
  const readableAt = async (ref) => {
    if (readable.has(ref)) return readable.get(ref);
    let at;
    try {
      at = await readerAtRef(dir, ref, adapter.files);
    } catch {
      return false; // git's failure, or no such commit: asked again next time
    }
    if (!readable.has(at.sha)) {
      let ok = true;
      try {
        adapter.load(dir, at.reader);
      } catch {
        ok = false;
      }
      readable.set(at.sha, ok);
    }
    return readable.get(at.sha);
  };
  // The commits that changed the files and can be read, newest first, until
  // there are `limit` the files have changed since (the rest are `same`)
  const readableCommits = async (limit) => {
    const out = [];
    const listed = await listCommits(dir, adapter.files, MAX_VERSIONS);
    for (let i = 0; i < listed.length && out.filter((c) => !c.same).length < limit; i += 4) {
      const some = listed.slice(i, i + 4);
      const ok = await Promise.all(some.map((c) => readableAt(c.sha)));
      out.push(...some.filter((c, j) => ok[j]));
    }
    return out;
  };
  // The versions to pick from: one the files are still the same as shows no changes
  const versions = async () => (await readableCommits(MAX_VERSIONS)).filter((c) => !c.same);
  // The sources to offer: those listed, less a comparison that can't be
  // made (a folder whose files were never committed has no last commit to
  // compare with), each tried once per listing. `custom`: there is a version to pick.
  const OLD_SIDE = { uncommitted: 'HEAD', 'last-commit': 'HEAD~1', 'since-pull': 'ORIG_HEAD' };
  const tried = new Map(); // source id + label (the label names the commits) -> error or null
  const changeSources = async () => {
    const [listed, commits] = await Promise.all([listSources(dir, adapter.files, compareReader()), readableCommits(1)]);
    const ok = [];
    const failed = [];
    for (const s of listed.sources) {
      const key = `${s.id}|${s.label}`;
      const from = OLD_SIDE[s.id] ?? /^git:(.+)\.\./.exec(s.id)?.[1];
      if (from && !(await readableAt(from))) {
        failed.push(s.label);
        continue;
      }
      if (!tried.has(key)) tried.set(key, ['draft', 'revision', 'uncommitted'].includes(s.id) ? null : (await comparisonFor(s.id)).error);
      if (tried.get(key)) failed.push(s.label); else ok.push(s);
    }
    const custom = listed.custom && commits.some((c) => !c.same);
    if (!ok.length && commits.length) return { ...listed, custom, sources: [], note: 'No update since these files were first committed.' };
    if (!failed.length) return { ...listed, custom };
    const why = `${failed.join(' and ')} can't be compared: the files weren't in that commit.`;
    return { ...listed, custom, sources: ok, note: ok.length ? why : 'No commit has a version of these files to compare with.' };
  };
  const plan = () => {
    const c = current();
    if (c.error) throw new CommandError('UNAVAILABLE', `The plan can't be read: ${c.error}`);
    return c;
  };

  const report = () => {
    const c = current();
    if (c.error) return log(`Render error: ${c.stack ?? c.error}`);
    for (const line of c.lines) log(line);
    // a tick on something the plan no longer has can't be seen or taken back: it goes
    try {
      const gone = dropGoneTicks(reviewDir, c.targets);
      for (const t of gone) log(`${TICKS}: removed the tick on ${JSON.stringify(targetIdOf(t))}, which is no longer in the plan`);
      if (gone.length) loadAnswers();
    } catch (e) {
      log(`${TICKS}: could not remove the ticks on things no longer in the plan: ${e.message}`);
    }
    for (const s of staleAnswers(c.targets, answers)) log(`answers.yaml: kept an entry that no longer fits the plan (${s.reason}): ${JSON.stringify(s.entry)}`);
    for (const s of staleQuestions(c.targets, lastQuestions)) log(`questions.yaml: question ${s.id} points at something that no longer exists (${s.reason})`);
    for (const a of answers) {
      const why = casesState(c.targets, a);
      if (why) log(`${TICKS}: the cases of ${a.on} are marked reviewed, but ${why === 'changed' ? 'they changed since' : 'what was reviewed was not recorded'}; they count as unreviewed`);
    }
  };

  // A reply or an outcome as the page draws it. Kept by its text for as long
  // as the plan is the same, since every push sends them all.
  const trees = new WeakMap();
  const markdownTree = (text, { model, document }) => {
    if (!trees.has(document)) trees.set(document, new Map());
    const known = trees.get(document);
    if (!known.has(text)) known.set(text, markdown(text, adapter.linkOf?.(model) ?? ((name) => linkOf(document, name))));
    return known.get(text);
  };

  // A question as the page has it
  const questionState = (c, q) => {
    if (!q || typeof q !== 'object') return q;
    // a failed wake's details stay in the file, for the next agent; the page learns only that it failed
    const { wake, proposal, ...rest } = q;
    const out = { ...rest, answering: waker.answering(q), wakeFailed: q.status !== 'answered' && Boolean(wake?.failed) };
    // the page shows a proposal only as the server judges it now, never as stored
    if (proposal) out.proposalView = proposalView(c.targets, answers, q);
    if (typeof q.reply !== 'string') return out;
    const { head, body, foot } = splitReplyMeta(q.reply);
    return { ...out, replyTree: markdownTree(body, c), replyHead: head, replyFoot: foot };
  };

  // What the page shows: the document's version, and what came back to the reviewer on its findings.
  const drawnOf = (v) => (typeof v === 'string' ? v.split('.')[0] : v);
  const versionNow = (version, targets, items) => {
    const back = comeBack(targets, answers, items);
    return back ? `${version}.${back}` : version;
  };

  function state() {
    const c = plan();
    const { model, targets, version } = c;
    const questions = lastQuestions;
    const { ignored = {}, ...attention } = attentionState(targets) ?? {};
    const unread = targets.findings.length ? unreadDecisions(dir, att) : [];
    const walkthrough = withUnread(targets, unread);
    return {
      solution: adapter.title(model),
      revision: revisionView(c),
      // changes whenever the page would; a page that reconnects compares the part before the dot with its own
      version: versionNow(version, targets, attention.items),
      // the code: a page served by other code is out of date, whatever the plan says
      build: buildOf(modules, readClientNow()),
      notes: targets.notes.map(({ note, kind, level, on, name, dom, accepts }) => ({ note, kind, level, on, name, dom, asks: noteAsks(accepts) })),
      items: targets.items.map(({ on, type, dom, level, casesCount }) => ({ on, type, dom, level, casesCount })),
      walkthrough: walkthrough.map(({ what, info, ...w }) => w),
      findings: targets.findings.map(({ finding, name, dom, level, listId }) => ({ finding, name, dom, level, listId, ignored: ignored[`finding:${finding}`] ?? null })),
      cards: targets.cards,
      lists: targets.lists,
      summaryLive: targets.summaryLive,
      reviewer: seenName() === NO_REVIEWER ? null : seenName(),
      seen: seenAll[seenName()] && typeof seenAll[seenName()] === 'object' ? seenAll[seenName()] : {},
      answers: markOutdated(targets, answers, attention.items, dismissalsIn(reviewDir)).map((a) => answerView(c, a)),
      questions: questions.map((q) => questionState(c, q)),
      stale: { answers: staleAnswers(targets, answers), questions: staleQuestions(targets, questions) },
      attention: attention.items ? attention : null,
      completion: { at: completion.at, received: completion.received, listening: completion.listening, telling: completion.telling, link: completion.link },
      problems: [...new Set([...walkthrough.flatMap((w) => w.broken ?? []), ...unread]), answersProblem, questionsProblem, ratingsProblem && `Attention ratings: ${ratingsProblem}`].filter(Boolean),
    };
  }

  // An answer as the page has it: the outcome drawn, and whether a tick still counts
  const answerView = (c, a) => {
    if (!a || typeof a !== 'object') return a;
    const out = typeof a.outcome === 'string' ? { ...a, outcomeTree: markdownTree(a.outcome, c) } : { ...a };
    const changed = casesState(c.targets, a);
    if (changed) out.casesChanged = changed; // a tick for the cases as they read before: it doesn't count
    return out;
  };

  // ---- Commands and queries ----
  // Everything the page can ask and do, whichever API carries it (the REST
  // routes below, the GraphQL API in review-graphql.mjs). Each takes plain
  // data, checks it, and throws a CommandError saying what was wrong.
  const isMapping = (d) => Boolean(d) && typeof d === 'object' && !Array.isArray(d);
  const mappingOf = (data, allowed, what) => {
    if (!isMapping(data)) throw badInput('The body must be a mapping');
    for (const k of Object.keys(data)) if (!allowed.includes(k)) throw badInput(`${what} has no field ${k}`);
    return data;
  };
  // asks the planner a question that is now on file: its QUESTION line, the watcher, a wake, the pages
  // A send the page repeats (it gave up waiting, and the first may have been
  // written): the page's key for it -> the question it filed, for the last
  // SENT_KEYS sends. A repeat gets that question back, unwritten and unannounced.
  const sentKeys = new Map();
  const checkKey = (key) => {
    if (key == null) return null;
    if (typeof key !== 'string' || !key || key.length > 128) throw badInput('key must be text of at most 128 characters');
    return key;
  };
  const sentBefore = (key, questions) => {
    const id = key && sentKeys.get(key);
    return (id && questions.find((q) => q && typeof q === 'object' && q.id === id)) || null;
  };
  const rememberSent = (key, id) => {
    if (!key) return;
    sentKeys.delete(key);
    sentKeys.set(key, id);
    if (sentKeys.size > SENT_KEYS) sentKeys.delete(sentKeys.keys().next().value);
  };

  const announce = (question, target) => {
    const line = questionLine(question, target);
    out(line);
    const info = JSON.parse(line.slice('QUESTION '.length));
    sendWatch(info);
    waker.asked(info); // wakes the planner if nobody is watching
    pushState();
  };

  const queries = {
    state,
    document: () => plan().document,
    reviewerSettings: () => reviewerView(),
    changeSources,
    // what the commits named on the page are; one the repository doesn't have is left out
    async commits(refs) {
      if (refs.length > MAX_REFS) throw badInput(`At most ${MAX_REFS} refs at a time`);
      return describeRefs(dir, refs);
    },
    versions,
    // `page`: the version of the page the comparison is drawn on. One from
    // before the files changed can't show it: its items are the old ones.
    async changes(source, page = null) {
      page = drawnOf(page);
      if (page != null && page !== plan().version && drawnFrom.get(page)?.hash !== drawnFrom.get(plan().version)?.hash) {
        throw staleConflict('The files have changed since this page was drawn. Reload to compare.');
      }
      const { comparison, error } = await comparisonFor(source ?? '');
      if (error) throw badInput(error);
      return comparison;
    },
  };

  // What the commands' results look like on the page (state() has them so)
  const views = {
    answer: (entry) => {
      // whether its records on a finding still hold is told from all the answers
      const c = plan();
      const same = (e) => isMapping(e) && targetIdOf(e) === targetIdOf(entry);
      return answerView(c, markOutdated(c.targets, answers, attentionState(c.targets)?.items, dismissalsIn(reviewDir)).find(same) ?? entry);
    },
    question: (q) => {
      return questionState(plan(), q);
    },
    reviewer: () => {
      const name = seenName();
      return { id: name, name: name === NO_REVIEWER ? null : name, seen: seenAll[name] && typeof seenAll[name] === 'object' ? seenAll[name] : {} };
    },
  };

  const commands = {
    // a watcher is present
    heartbeat: () => waker.heartbeat(),
    // What the reviewer has read: { marks: { <id>: <what was read> } }, added to
    // the current reviewer's record, so every device they use shows the same
    // new badges. Marks only accumulate; what is stored comes back.
    markSeen(data) {
      mappingOf(data, ['marks'], 'Marking read');
      try {
        const marks = checkSeenMarks(data.marks);
        const name = seenName();
        const { mine, all } = addSeen(reviewDir, name, marks); // read afresh under the lock: a second server on this folder may have written since
        seenAll = all;
        pushState();
        return mine;
      } catch (e) {
        if (e instanceof FileError) throw badInput(`Not saved: ${e.message}`);
        if (e instanceof FileLockError) throw conflict(`Not saved: ${e.message}`);
        throw e;
      }
    },
    // The reviewer opened the page (`page`: the version it shows) or, without
    // one, is still at it: see review-visits.mjs.
    visit({ page = null }) {
      page = drawnOf(page);
      try {
        plan();
        return recordVisit(reviewDir, seenName(), page === null ? null : drawnFrom.get(page) ?? null);
      } catch (e) {
        if (e instanceof FileError || e instanceof FileLockError) throw conflict(e.message);
        throw e;
      }
    },
    // An answer on a target, replacing the one on file. `seen` is the page
    // version a cases tick was made on. Returns the entry stored.
    answer(data) {
      const { targets, version } = plan();
      try {
        // the outcome command may have written since; a file that can't be read isn't overwritten
        loadAnswers();
        if (answersProblem) throw conflict(`Not saved: ${answersProblem}`);
        // A tick says which version of the page it was made on: a tick
        // records the cases as the server has them, so they must be what
        // the reviewer read.
        let fresh = false;
        let seenVersion = null;
        if (isMapping(data) && 'seen' in data) {
          const { seen, ...rest } = data;
          if (rest.cases === 'reviewed') {
            if (drawnOf(seen) !== version) throw staleConflict('Not saved: the plan has changed since this page was drawn. Reload to read the cases as they are now.');
            fresh = true;
          }
          seenVersion = seen;
          data = rest;
        }
        // A verdict on findings is on them as the page that sent it shows
        // them, so it says which version that is. Left out, the one on file
        // stays; null takes it back.
        const onFindings = isMapping(data) && (data.finding != null || data.at != null);
        const withVerdict = ({ verdict: _sent, ...rest }, verdict) => (verdict ? { ...rest, verdict } : rest);
        if (onFindings) normalizeAnswer(targets, withVerdict(data, data.verdict)); // what is wrong with it comes first
        const judged = onFindings && 'verdict' in data && seenVersion != null;
        // taking back an agreement agrees with nothing, so it holds whatever the page showed
        const storedNow = (list) => list.find((e) => isMapping(e) && targetIdOf(e) === targetIdOf(data))?.verdict ?? null;
        const withdrawal = (list) => onFindings && 'verdict' in data && !data.verdict && storedNow(list) === 'accept';
        const unchecked = judged && withdrawal(answers);
        if (judged && !unchecked && seenVersion !== versionNow(version, targets, attentionState(targets)?.items)) throw outOfDate();
        // an accept of a note is of its wording as the page that sent it shows it
        const accepts = isMapping(data) && data.note != null && data.verdict === 'accept' && seenVersion != null;
        if (accepts && drawnOf(seenVersion) !== version) throw staleConflict('Not saved: the plan has changed since this page was drawn. Reload to read this as it is now.');
        let entry;
        changeAnswers((list) => {
          let sent = data;
          if (onFindings) {
            const stored = storedNow(list);
            const verdict = 'verdict' in data ? data.verdict || null : stored;
            if ((!judged && verdict !== stored && !withdrawal(list)) || (unchecked && !withdrawal(list))) throw outOfDate();
            sent = withVerdict(data, verdict);
          }
          entry = stampReviewed(targets, list, carryProposedBy(list, carryOutcome(list, normalizeAnswer(targets, sent))), { fresh });
          return setAnswer(list, entry);
        }, { fresh: accepts || (judged && data.verdict) ? targetIdOf(data) : null });
        answerChanged();
        return answers.find((e) => e && typeof e === 'object' && targetIdOf(e) === targetIdOf(entry)) ?? entry;
      } catch (e) {
        if (e instanceof FileError) throw badInput(e.message);
        throw e;
      }
    },
    // A question to the planner: { <address>, text }. `key` is the page's for
    // this send: a repeat of it returns the question already filed. Returns
    // the question stored.
    ask(data, key = null) {
      key = checkKey(key);
      const { targets } = plan();
      try {
        let filed = null;
        let made = null;
        changeQuestions((questions) => { // as on disk: the reply command may have written since
          filed = sentBefore(key, questions);
          if (filed) return undefined;
          made = newQuestion(targets, data, questions);
          return [...questions, made.question];
        });
        if (filed) return filed;
        rememberSent(key, made.question.id);
        announce(made.question, made.target);
        return made.question;
      } catch (e) {
        if (e instanceof FileError) throw badInput(e.message);
        throw e;
      }
    },
    // A factor correction from the attention popup: { target, factor, value,
    // seen }, `seen` the page version it was made on, which one on a finding needs.
    // Saved as the target's net `factors` answer, then re-rated at once.
    // Returns { entry, attention }.
    setFactor(data) {
      mappingOf(data, ['target', 'factor', 'value', 'seen'], 'A factor correction');
      if (typeof data.target !== 'string' || typeof data.factor !== 'string' || typeof data.value !== 'string') throw badInput('target, factor and value must be text');
      if (!att) throw badInput('This page has no attention ratings');
      if (!rater) throw conflict('Not saved: correcting a factor needs the attention-rater skill, which this server could not load');
      const { rated, target, targets } = ratedAt(data.target);
      asShown(targets, target, data.seen);
      loadAnswers();
      if (answersProblem) throw conflict(`Not saved: ${answersProblem}`);
      let entry;
      let now;
      changeAnswers((list) => {
        const old = list.find((e) => e && typeof e === 'object' && targetIdOf(e) === target);
        let factors;
        try {
          factors = applyCorrection(rated.item, currentFactors(list, old), data.factor, data.value, correctableOf(rater));
        } catch (e) {
          if (e instanceof AttentionError) throw badInput(e.message);
          throw e;
        }
        if (data.factor === 'decided' && factors.decided === 'yes') notWithSpecialist(targets, target);
        try {
          now = rerate(rated.item, factors, rater.rate);
        } catch (e) {
          throw badInput(`Not saved: the item can't be re-rated: ${e.message}`);
        }
        entry = { ...(old ?? addressOfId(target)) };
        if (Object.keys(factors).length) entry.factors = factors;
        else delete entry.factors;
        const next = setAnswer(list, entry);
        // "already decided: yes" must count once saved: with no decision on record for these words, it wouldn't
        if (data.factor === 'decided' && data.value === 'yes' && target.startsWith('finding:')) {
          const holds = attentionState(targets, stamp(targets, list, next, { corrected: target }))?.items[target]?.holds;
          if (holds) throw conflict(`Not saved: ${holds}. To let it go ahead, approve the list`);
        }
        return next;
      }, { corrected: target });
      answerChanged();
      return { entry, attention: { ...now, page: PAGE_LEVEL[now.level] ?? null } };
    },
    // "Already decided" set to yes in the attention popup, the decision in
    // the reviewer's own words. A find-decision question still open on the
    // item is closed, with a reply saying so (read already: it is the
    // reviewer's own doing), so no answerer goes looking. `seen` is as setFactor's. Returns the entry stored.
    sayDecision(target, text = '', seen = null) {
      if (typeof target !== 'string') throw badInput('target must be text');
      if (typeof text !== 'string') throw badInput('text must be text');
      const entry = recordDecision(target, { quote: text, how: 'typed', seen });
      const on = targetIdOf(entry);
      const closed = [];
      try {
        changeQuestions((questions) => {
          const replied = new Date().toISOString();
          let changed = false;
          const next = questions.map((q) => {
            if (!q || typeof q !== 'object' || q.kind !== 'find-decision' || q.status === 'answered' || targetIdOf(q) !== on) return q;
            changed = true;
            closed.push([q.id, replied]);
            return { ...q, status: 'answered', reply: 'Not needed any more: you typed the decision on the page.', replied, withdrawn: true };
          });
          return changed ? next : undefined;
        });
        if (closed.length) {
          seenAll = addSeen(reviewDir, seenName(), Object.fromEntries(closed)).all;
          for (const [id] of closed) log(`Question ${id} closed: the reviewer typed the decision`);
        }
      } catch (e) {
        // the decision is recorded; a question left open is only extra work for the answerer
        log(`Couldn't close the find-decision question on ${on}: ${e.message}`);
      }
      answerChanged();
      return entry;
    },
    // "Already decided" set to yes, asking the skill's answerer where the
    // reviewer decided it (a find-decision question; `hint` is where they
    // think they said it). Returns { question, on }: on is the target the
    // decision will be recorded on. `key` is as ask's.
    findDecision(id, hint = '', key = null) {
      key = checkKey(key);
      if (typeof id !== 'string') throw badInput('target must be text');
      if (typeof hint !== 'string') throw badInput('text must be text');
      const { target, found, targets } = ratedAt(id);
      notWithSpecialist(targets, target, 'Not asked');
      hint = hint.trim();
      const text = `I already decided this. Find where I said it.${hint ? `\n\nWhere I think I said it: ${hint}` : ''}`;
      let filed = null;
      let made = null;
      try {
        changeQuestions((questions) => {
          filed = sentBefore(key, questions);
          if (filed) return undefined;
          made = newQuestion(targets, { ...addressOf(found), text }, questions, new Date(), { kind: 'find-decision' });
          return [...questions, made.question];
        });
      } catch (e) {
        if (e instanceof FileError) throw e.unreadable ? conflict(`Not asked: ${e.message}`) : badInput(e.message);
        throw e;
      }
      if (filed) return { question: filed, on: target };
      rememberSent(key, made.question.id);
      announce(made.question, made.target);
      return { question: made.question, on: target };
    },
    // The reviewer's click on a proposed answer: { question, action: use | dismiss | restore, fp, seen }.
    // `seen` is the page version, which using a decision or a verdict on a finding needs.
    // What is recorded is the proposal as stored, never text from the request.
    // Returns { entry?, question }, the question as the page has it.
    actOnProposal(data) {
      mappingOf(data, ['question', 'action', 'fp', 'seen'], 'A proposal action');
      if (typeof data.question !== 'string' || !/^q\d{1,9}$/.test(data.question)) throw badInput('question must be a question id, such as q3');
      if (!['use', 'dismiss', 'restore'].includes(data.action)) throw badInput('action must be use, dismiss or restore');
      if (typeof data.fp !== 'string') throw badInput('fp must be the fingerprint the page was given');
      const c = plan();
      const { model, targets } = c;
      loadAnswers();
      if (answersProblem) throw conflict(`Not saved: ${answersProblem}`);
      // both files as on disk, under their locks: questions.yaml, then answers.yaml
      let r;
      try {
        changeQuestions((questions) => {
          const asked = data.action === 'use' ? questions.find((q) => q?.id === data.question)?.proposal : null;
          const judged = asked?.verdict && (asked.finding != null || asked.at != null) ? targetIdOf(asked) : null;
          changeAnswers((list) => {
            try {
              r = actOnProposal(targets, list, questions, data);
              // a verdict on findings is on what the page showed, as one given with the buttons is
              if (judged && data.seen !== versionNow(c.version, targets, attentionState(targets)?.items)) throw outOfDate();
            } catch (e) {
              if (e instanceof FileError) throw e.conflict ? conflict(e.message) : badInput(e.message);
              throw e;
            }
            return r.decision ? undefined : r.answers;
          }, { fresh: asked?.verdict ? targetIdOf(asked) : null });
          // a confirmed quote: the told decision is recorded before the proposal says it was used
          // (the decision first: the proposal's own record of its use only says so on the page)
          if (r.decision) recordDecision(targetIdOf(r.decision.target), { quote: r.decision.quote, date: r.decision.date, how: 'found', question: r.decision.question, seen: data.seen });
          return r.questions;
        });
      } catch (e) {
        if (e instanceof FileError && e.unreadable) throw conflict(`Not saved: ${e.message}`);
        throw e;
      }
      if (r.entry || r.decision) answerChanged();
      else pushState();
      const q = r.questions.find((x) => x && x.id === data.question);
      return { ...(r.entry ? { entry: r.entry } : {}), question: questionState(c, q) };
    },
    // The reviewer says the review is complete. `seen`: the version of the page
    // they said it on, so that what they haven't been shown isn't counted in.
    // Said again, it is what it was. Returns the completion.
    completeReview(seen = null) {
      const { version } = plan();
      if (seen !== null && drawnOf(seen) !== version) throw staleConflict('Not sent: the files have changed since this page was drawn. Reload to see whether anything new needs you.');
      loadAnswers();
      if (answersProblem) throw conflict(`Not sent: ${answersProblem}`);
      const s = state();
      const { left } = selectReview(s, s);
      if (left) {
        pushState();
        throw conflict(`Not sent: ${left} still left to decide`);
      }
      const had = readCompletion(reviewDir);
      try {
        complete(reviewDir, s.reviewer);
      } catch (e) {
        if (e instanceof FileLockError) throw conflict(`Not sent: ${e.message}`);
        throw e;
      }
      completion = completionNow();
      if (!had) {
        out(completeLine(completion));
        for (const res of watchStreams) writeOrDrop(res, completeEvent(completion));
        log('The reviewer says the review is complete');
      }
      tellAsker();
      pushState();
      return state().completion;
    },
    // Picks (or adds) who the review is for. Returns the reviewer settings.
    chooseReviewer(name) {
      const r = who();
      try {
        checkName(name);
        if (!r.root) throw conflict('No reviewers folder is set, so there is nobody to choose from');
        if (!existsSync(r.root)) throw conflict(`The reviewers folder ${r.root} does not exist`);
        addReviewer(r.root, name);
        chosen = name;
        writeSettings({ reviewer: name }, settingsFile(reviewerEnv));
      } catch (e) {
        if (e instanceof ReviewerError) throw e.conflict ? conflict(`Not saved: ${e.message}`) : badInput(`Not saved: ${e.message}`);
        throw e;
      }
      pushState(); // the pages show this reviewer's read marks now
      return reviewerView();
    },
    // Saves the reviewer's profile; `hash` is the profile's as the page read it.
    saveProfile(text, hash) {
      const r = who();
      try {
        if (!r.root || !r.reviewer) throw conflict('No reviewer is set, so there is no profile to save');
        if (!existsSync(r.root)) throw conflict(`The reviewers folder ${r.root} does not exist`);
        writeProfile(r.root, r.reviewer, text, hash);
      } catch (e) {
        if (e instanceof ReviewerError) throw e.conflict ? conflict(`Not saved: ${e.message}`) : badInput(`Not saved: ${e.message}`);
        throw e;
      }
      return reviewerView();
    },
  };

  // ---- Events ----
  // What the pages are told, published once on `pubsub` for every listener:
  // the GraphQL `events` subscription.
  //   { kind: 'state', review }       the review changed; review is state()
  //   { kind: 'files', unreadable }   the files the page is drawn from changed,
  //                                   or can't be read now (unreadable says why)
  //   { kind: 'heartbeat', at }       every heartbeatMs, so a silent stream shows
  const EVENTS = 'events';
  const EVENT_BACKLOG = 100;
  const eventTarget = new EventTarget();
  const pubsub = createPubSub({ eventTarget });
  const publish = (event) => {
    pubsub.publish(EVENTS, event);
    if (event.kind !== 'heartbeat') shared?.changed?.(name); // the shared server's index page shows the review's status
  };
  const unreadable = (e) => {
    if (e instanceof CommandError) return e.message;
    log(`The review can't be drawn: ${e.stack ?? e}`);
    return 'The review can\'t be drawn; the server log says why';
  };
  const stateEvent = () => {
    try {
      return { kind: 'state', review: state() };
    } catch (e) {
      return { kind: 'files', unreadable: unreadable(e) }; // the page reloads into the error page
    }
  };
  const pushState = () => {
    settleCompletion();
    publish(stateEvent());
  };
  const filesChanged = () => publish({ kind: 'files', unreadable: null });
  // a listener on the events from now on, starting with the review as it is;
  // one that falls behind loses its oldest events, never the server its memory
  const events = () => new Repeater(async (push, stop) => {
    const on = (e) => push(e.detail);
    eventTarget.addEventListener(EVENTS, on);
    push(stateEvent());
    await stop;
    eventTarget.removeEventListener(EVENTS, on);
  }, new SlidingBuffer(EVENT_BACKLOG));
  const heartbeat = setInterval(() => {
    publish({ kind: 'heartbeat', at: new Date().toISOString() });
    for (const res of watchStreams) writeOrDrop(res, ': keep-alive\n\n');
  }, heartbeatMs);
  heartbeat.unref();
  // notices a watcher whose heartbeats stopped
  const presenceCheck = setInterval(() => waker.check(), Math.min(5000, Math.max(50, Math.floor(presenceMs / 4))));
  presenceCheck.unref();
  // the mark can come, go or expire without a file event the watcher sees
  const revisionCheck = setInterval(checkRevision, revisionPollMs);
  revisionCheck.unref();
  // the thread's `wait` and `received` write their files whenever they like
  const completionCheck = setInterval(() => { checkCompletion(); tellAsker(); }, revisionPollMs);
  completionCheck.unref();

  // ---- Watching the files ----
  const watchers = [];
  const timers = {};
  const soon = (what, fn) => {
    clearTimeout(timers[what]);
    timers[what] = setTimeout(fn, DEBOUNCE_MS);
  };
  let modifiedAt = null; // when the files the page is made of last changed (the index page), read again after each change
  const planChanged = () => soon('plan', () => {
    modifiedAt = null;
    if (checkRevision().status === 'holding') return; // the page shows the copy; the files are mid-edit
    cache = null;
    report();
    settleCompletion();
    filesChanged();
  });
  const questionsChanged = () => soon('questions', () => {
    loadQuestions();
    pushState();
  });
  const answersChanged = () => soon('answers', () => {
    loadAnswers();
    pushState();
  });
  let pollTimer = null;
  if (pollMs) {
    const planNow = () => filesStamp(dir, adapter.files.watch);
    const saidNow = () => filesStamp(reviewDir, ['*.yaml']);
    let [planWas, saidWas] = [planNow(), saidNow()];
    pollTimer = setInterval(() => {
      const [plan_, said] = [planNow(), saidNow()];
      if (plan_ !== planWas) planChanged();
      if (said !== saidWas) {
        questionsChanged();
        answersChanged();
      }
      [planWas, saidWas] = [plan_, said];
    }, pollMs);
    pollTimer.unref?.();
  } else if (watchFiles) {
    const w = (target, opts, fn) => {
      try {
        const watcher = watch(target, opts, fn);
        watcher.on('error', (e) => log(`Watching ${target} stopped: ${e.message}`));
        watchers.push(watcher);
      } catch (e) {
        log(`Cannot watch ${target}: ${e.message}`);
      }
    };
    // the files the page is made of (the adapter's files.watch), under each
    // folder they are in; the review folder is watched below, for these and its own
    const globs = adapter.files.watch;
    const isPlan = (rel) => !/\.(tmp-)?\d+$|\.lock$/.test(rel) && globsMatch(globs, rel);
    const relOf = (base, f) => (base ? `${base}/` : '') + String(f).replace(/\\/g, '/');
    for (const base of globBases(globs)) {
      if (path.join(dir, base) === reviewDir) continue;
      const deep = globs.some((g) => globBases([g])[0] === base && deepGlob(g));
      w(path.join(dir, base), { recursive: deep }, (ev, f) => {
        if (!f || isPlan(relOf(base, f))) planChanged();
      });
    }
    const reviewBase = path.relative(dir, reviewDir).replace(/\\/g, '/');
    const watchReview = () => w(reviewDir, {}, (ev, f) => {
      if (!f) return planChanged(), questionsChanged(), answersChanged();
      if (isPlan(relOf(reviewBase, f))) planChanged();
      else if (f === QUESTIONS) questionsChanged();
      else if (f === ANSWERS || f === TICKS) answersChanged();
      else if (f === MARK) checkRevision();
      else if (att && [att.provenance, att.findingDecisions].includes(relOf(reviewBase, f))) soon('provenance', pushState); // the popup says where a specialist's review stands
    });
    if (existsSync(reviewDir)) watchReview();
    else {
      // the folder isn't there yet (nothing was answered, asked or revised): watch for it,
      // so the first reply written into it reaches the page
      const parent = path.dirname(reviewDir);
      const leaf = path.basename(reviewDir);
      let parentWatcher = null;
      const appeared = (ev, f) => {
        if (f && String(f) !== leaf) return;
        if (!existsSync(reviewDir)) return;
        parentWatcher?.close();
        if (watchers.includes(parentWatcher)) watchers.splice(watchers.indexOf(parentWatcher), 1);
        watchReview();
        planChanged();
        questionsChanged();
        answersChanged();
      };
      w(parent, {}, appeared);
      parentWatcher = watchers[watchers.length - 1];
    }
  }

  // ---- Requests ----
  let origins = [];
  let hosts = [];
  const shared = host;

  const hostAllowed = (h) => {
    if (shared) return shared.hostAllowed(h);
    if (typeof h !== 'string') return false;
    if (hosts.includes(h)) return true;
    const m = /^([^:]+)(?::(\d{1,5}))?$/.exec(h);
    return Boolean(m && extraHosts.includes(m[1].toLowerCase()));
  };
  // a write's Origin: this machine's, or the https one of the allowed
  // Tailscale name the request came in by, on the port it came in on
  // (`tailscale serve --https=8443` makes the page https://<name>:8443)
  const originAllowed = (o, h) => {
    if (shared) return shared.originAllowed(o, h);
    if (origins.includes(o)) return true;
    return typeof h === 'string' && hostAllowed(h) && !hosts.includes(h) && o === `https://${h.toLowerCase()}`;
  };

  const checkSecret = (given) => {
    const b = Buffer.from(String(given ?? ''));
    return b.length === secretBuf.length && timingSafeEqual(b, secretBuf);
  };

  const readBody = (req, max = MAX_BODY) =>
    new Promise((resolve, reject) => {
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > max) return reject(new HttpError(413, `The body is over ${max} bytes`));
      const chunks = [];
      let size = 0;
      const onData = (c) => {
        size += c.length;
        if (size > max) {
          req.off('data', onData);
          req.pause();
          reject(new HttpError(413, `The body is over ${max} bytes`));
          return;
        }
        chunks.push(c);
      };
      req.on('data', onData);
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });

  const writeCheck = (req) => {
    const type = String(req.headers['content-type'] ?? '');
    if (!/^application\/json\s*(;.*)?$/i.test(type)) throw new HttpError(415, 'A write must be sent as application/json');
    const origin = req.headers.origin;
    if (origin !== undefined && !originAllowed(origin, req.headers.host)) throw new HttpError(403, 'Cross-origin writes are refused');
  };

  // The GraphQL API (review-graphql.mjs), reached only past the host check.
  // Only POST: the page sends nothing else. A POST is a write as far as the
  // checks go (JSON, and no other origin), whatever operation it carries. The body is read here, within its limit,
  // and every answer, a subscription's stream too, gets the security headers
  // and none of Yoga's own CORS ones.
  const graphql = createGraphql({ log, maxBodySize: GRAPHQL_MAX_BODY });
  const review = { queries, commands, views, events };
  const graphqlStreams = new Set(); // how to end each subscription stream, when the server closes
  async function serveGraphql(req, res) {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed', { Allow: 'POST' });
    writeCheck(req);
    const body = await readBody(req, GRAPHQL_MAX_BODY);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const aborted = new AbortController();
    const stop = () => {
      aborted.abort();
      res.end();
    };
    res.on('close', () => {
      aborted.abort();
      graphqlStreams.delete(stop);
    });
    const response = await graphql.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body, signal: aborted.signal }), { review });
    const out = {};
    response.headers.forEach((v, k) => {
      if (/^(content-type|allow)$/i.test(k)) out[k] = v;
    });
    res.writeHead(response.status, { ...out, ...SECURITY_HEADERS, ...(/event-stream/.test(out['content-type'] ?? '') ? { Connection: 'keep-alive' } : {}) });
    if (!response.body) return res.end();
    if (/event-stream/.test(out['content-type'] ?? '')) graphqlStreams.add(stop);
    try {
      await pipeToResponse(response.body, res);
    } catch (e) {
      if (!aborted.signal.aborted) throw e;
    }
    res.end();
  }

  const json = (res, status, body) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  const redirect = (res, location) => {
    res.writeHead(302, { ...SECURITY_HEADERS, Location: location });
    res.end();
  };
  const html = (res, status, body) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  };

  async function handle(req, res) {
    // 1. Only this machine, by this server's own name: refuses DNS rebinding
    if (!hostAllowed(req.headers.host)) throw new HttpError(421, 'Unknown host');
    const raw = req.url ?? '';
    const q = raw.indexOf('?');
    let pathname = q < 0 ? raw : raw.slice(0, q);
    const search = q < 0 ? '' : raw.slice(q);
    const query = new URLSearchParams(search.slice(1));
    // 2. On a server of its own the folder is at / and at /<name>/ (the
    // shared server takes /<name> off before a request gets here)
    if (!shared) {
      if (pathname === `/${name}`) return redirect(res, `${base}${search}`);
      if (pathname.startsWith(base)) {
        pathname = pathname.slice(base.length - 1);
        req.url = `${pathname}${search}`;
      }
      // a link from before pages were reached by path (any token: there is only one folder here)
      if (pathname === '/' && req.method === 'GET' && query.has('token')) {
        query.delete('token');
        const rest = query.toString();
        return redirect(res, `${base}${rest ? `?${rest}` : ''}`);
      }
    }
    // 3. The agent-side routes need the folder's secret; the page's need nothing more
    if (AGENT_ROUTES.includes(pathname) && !checkSecret(req.headers[SECRET_HEADER])) throw new HttpError(403, 'Missing or wrong secret');
    // 4. The GraphQL API, past the same checks
    if (pathname === GRAPHQL_PATH) return serveGraphql(req, res);
    // 5. A fixed set of routes; nothing is looked up from the path
    const route = `${req.method} ${pathname}`;
    switch (route) {
      case 'GET /': {
        const c = current();
        if (c.error) return html(res, 500, errorPage(c.error));
        // ?changes=<source>: the same page with the comparison baked in. With
        // none, off, pick (nothing picked yet) or last-visit there is nothing to
        // bake: the page asks for the last once it has recorded this visit.
        const source = query.get('changes');
        const files = readClientNow();
        const fresh = (page) => page.replace(BUNDLE_MARK, () => files[CLIENT_BUNDLE]);
        const tags = serverTag(files, c.version);
        if (!source || ['off', 'pick', 'last-visit'].includes(source)) return html(res, 200, fresh(c.html.replace(CLIENT_MARK, () => changesTags({ mode: 'server', source }) + tags)));
        const { comparison, error } = await comparisonFor(source);
        return html(res, 200, fresh(adapter.render(c.model, { bodyEnd: changesTags({ mode: 'server', source, comparison, error }) + tags, bundle: BUNDLE_MARK })));
      }
      // `review-server.mjs watch`: the open questions now, then each new one
      case 'GET /api/watch': {
        res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
        res.write(': connected\n\n');
        watchStreams.add(res);
        req.on('close', () => {
          watchStreams.delete(res);
          if (!watchStreams.size) waker.gone();
        });
        waker.heartbeat(); // questions still queued for a wake are now the watcher's
        const waking = waker.runningId();
        for (const q of loadQuestions()) if (q && typeof q === 'object' && q.status !== 'answered' && q.id !== waking) res.write(`event: question\ndata: ${JSON.stringify(infoOf(q))}\n\n`);
        checkCompletion();
        if (completion.at && !completion.received) res.write(completeEvent(completion));
        return;
      }
      // whether a watcher is present now, for a wake that stays up between questions
      case 'GET /api/watch/presence':
        return json(res, 200, { present: waker.present() });
      case 'POST /api/watch/heartbeat':
        writeCheck(req);
        await readBody(req);
        commands.heartbeat();
        return json(res, 200, { ok: true });
      default:
        if (['/', '/api/watch', '/api/watch/heartbeat', '/api/watch/presence'].includes(pathname)) throw new HttpError(405, 'Method not allowed');
        throw new HttpError(404, 'Not found');
    }
  }

  const serve = (req, res) => {
    handle(req, res).catch((e) => {
      const status = e instanceof HttpError ? e.status : e instanceof CommandError ? STATUS_OF[e.code] : 500;
      if (status === 500) log(`Request failed: ${e.stack ?? e}`);
      if (res.headersSent) return res.end();
      res.writeHead(status, { ...SECURITY_HEADERS, ...(e instanceof HttpError ? e.headers : {}), 'Content-Type': 'application/json; charset=utf-8', ...(status === 413 ? { Connection: 'close' } : {}) });
      res.end(JSON.stringify({ error: status === 500 ? 'Internal error' : e.message }));
      // An oversize body is discarded, not kept, so the client can read the
      // answer; past 1 MB the connection is dropped instead.
      if (status === 413) {
        let drained = 0;
        req.on('data', (c) => {
          drained += c.length;
          if (drained > 1024 * 1024) req.destroy();
        });
        req.resume();
      }
    });
  };
  let server = null;
  let actual;
  if (shared) {
    actual = shared.port;
    shared.mount(name, serve, {
      dir,
      oldToken,
      allowHosts: extraHosts,
      title: () => {
        try {
          return adapter.title(plan().model);
        } catch {
          return path.basename(dir);
        }
      },
      open: () => loadQuestions().filter((x) => x && typeof x === 'object' && x.status !== 'answered').length,
      summary: () => pageSummary(),
      cli: adapter.cli ?? null,
      adapterUrl: adapter.url,
      draws: () => !current().error,
      answering: () => waker.busy() || tellingNow,
      modified: () => (modifiedAt ??= lastModified(dir, adapter.files.watch)),
      part: () => ({ whole: Boolean(adapter.whole), partOf: adapter.partOf?.(plan().model) ?? [] }),
    });
  } else {
    server = http.createServer(serve);
    server.headersTimeout = 10000;
    server.requestTimeout = 30000;
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    actual = server.address().port;
  }
  hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];
  origins = [...hosts.map((h) => `http://${h}`), ...extraHosts.map((h) => `https://${h}`)];
  const url = `http://127.0.0.1:${actual}${base}`;
  Object.assign(liveWakeEnv, { REVIEW_SERVER_URL: url, REVIEW_SERVER_SECRET: secret, REVIEW_SERVER_PID: String(process.pid) });
  report();
  settleCompletion(); // the files may have changed while no server ran
  if (revision.status === 'holding') log(`Revision in progress: showing the plan as it was at ${revision.started} until it ends`);
  else if (revision.status === 'unfinished') log(`A revision didn't finish cleanly (${revision.reason}): showing the files as they are`);
  if (extraHosts.length) log(`Also answering to ${extraHosts.join(', ')} (through tailscale serve on this machine; never forward this port any other way, nor with Tailscale Funnel)`);
  if (waker.enabled) log(`Questions asked while nobody watches go to: ${wakeCommand}`);
  let announced = false; // whether review/server.json has been this server's
  const announceServer = () => {
    try {
      mkdirSync(reviewDir, { recursive: true });
      announced = true;
      writeServerFile(reviewDir, { port: actual, base, secret, pid: process.pid, url, started: new Date().toISOString() });
    } catch (e) {
      log(`Cannot write review/server.json, so watch can't find this server: ${e.message}`);
    }
  };
  if (serverFile) announceServer();
  out(`SERVING ${url}`);

  let closed = false;
  const close = () =>
    new Promise((resolve) => {
      if (closed) return resolve();
      closed = true;
      closedFlag = true;
      waker.close();
      if (announced) removeServerFile(reviewDir, secret);
      clearInterval(pollTimer);
      clearInterval(presenceCheck);
      clearInterval(revisionCheck);
      clearInterval(completionCheck);
      for (const res of watchStreams) res.end();
      watchStreams.clear();
      clearInterval(heartbeat);
      for (const t of Object.values(timers)) clearTimeout(t);
      for (const w of watchers) w.close();
      for (const stop of graphqlStreams) stop();
      graphqlStreams.clear();
      if (shared) {
        shared.unmount(name);
        resolve();
      } else {
        server.close(() => resolve());
        server.closeAllConnections();
      }
    });
  return { url, port: actual, name, secret, close, reviewDir, announce: announceServer };
}

// The server's settings for the browser bundle go into the served page only,
// never the static export: with them the bundle draws the review controls.
// `words` ({ agent, work }) is what the page calls the agent that answers and
// the thing under review; the controls say "planner" and "plan" without it.
// `bundle`: the page lacks the browser bundle (client-tag.mjs), so it goes
// here; a ReviewDoc page has it already. `hub`: the page is on the shared
// server, whose index at / lists every folder (the sidebar links to it).
// `version`: the version of the review the page shows (Review.version).
// what the bundle is told of the server it talks to
const serverTagFor = (cfg) => `\n<script>window.REVIEW_SERVER = ${JSON.stringify(cfg).replace(/</g, '\\u003c')};</script>\n`;

function errorPage(message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review: render error</title>
<style>:root{color-scheme:light dark;--bg:#faf9fc;--fg:#1e1c24;--rule:#d9d5e0}@media (prefers-color-scheme:dark){:root{--bg:#16141a;--fg:#e6e3ec;--rule:#3b3646}}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}main{max-width:60rem;margin:2rem auto;padding:0 1rem}pre{white-space:pre-wrap;border:1px solid var(--rule);padding:1rem}</style>
</head><body><div id="root">${renderToString(createElement(ErrorPage, { message }))}</div>${serverTagFor({ error: true, message })}${clientBundleTag()}\n</body></html>`;
}

// ---- The reply command -------------------------------------------------------

// `proposal` ({ note?, verdict?, answer?, comment? }) is checked against the
// plan and the answers as they are now. An invalid one is refused with a
// FileError and nothing is written, unless `dropInvalid`: then the reply is
// written without it, and the question says why it was left out.
// Returns { question, dropped }.
export function reply(dir, id, text, { adapter, proposal = null, dropInvalid = false } = {}) {
  dir = path.resolve(dir);
  const reviewDir = path.join(dir, 'review');
  let stored = null;
  let dropped = null;
  let next;
  // the plan is read before the lock is taken, so the lock is held only briefly
  let targets = null;
  let unreadable = null;
  if (proposal) {
    try {
      targets = adapter.targets(adapter.load(dir, currentReader(dir)).model); // while a revision holds, what the reviewer sees
    } catch (e) {
      unreadable = new FileError(`the proposal can't be checked, because the plan can't be read: ${String(e.message).split('\n')[0]}`);
    }
  }
  updateQuestions(reviewDir, (questions) => { // as on disk, under its lock: the server may write it too
    const q = questions.find((x) => x && typeof x === 'object' && x.id === id);
    if (proposal && q) {
      try {
        if (unreadable) throw unreadable;
        stored = checkProposal(targets, q, proposal, readAnswers(reviewDir));
      } catch (e) {
        if (!(e instanceof FileError) || !dropInvalid) throw e;
        dropped = e.message;
      }
    }
    next = addReply(questions, id, text, new Date(), { proposal: stored, dropped });
    return next;
  });
  return { question: next.find((x) => x.id === id), dropped };
}

const targetIdOf = (e) => (e.note != null ? `note:${e.note}` : e.finding != null ? `finding:${e.finding}` : e.at != null ? `at:${e.at}` : `on:${e.on}`);

const PROPOSE_FLAGS = { 'propose-on-note': 'note', 'propose-verdict': 'verdict', 'propose-answer': 'answer', 'propose-comment': 'comment', 'propose-quote': 'quote', 'propose-date': 'date' };
function proposalFrom(flags) {
  const given = Object.keys(PROPOSE_FLAGS).filter((f) => flags[f] !== undefined);
  return given.length ? Object.fromEntries(given.map((f) => [PROPOSE_FLAGS[f], flags[f]])) : null;
}

// ---- The outcome command -----------------------------------------------------

// Writes the planner's outcome on the answer at `address` ({ note } | { on } |
// { at } | { finding }). Without a `status`, one on a finding whose comment has
// no answer yet leaves the finding as it stood. Such a comment is answered only
// when `answers` is its sum (the `findings` command prints it): the reviewer may
// have written or changed it since the thread last looked. An address already in
// answers.yaml is used as it stands, so an entry whose item has since gone from
// the plan can still get its outcome; any other is resolved against the plan.
// Returns the entry written.
export function outcome(dir, address, text, options) {
  return writeOutcome(dir, address, text, options).entry;
}

// The same, as { entry, unanswered }: whether the reviewer's comment there still has no answer.
export function writeOutcome(dir, address, text, { adapter, status, answers = null } = {}) {
  if (answers != null && address.finding == null) throw new FileError('--answers is only for an outcome on a finding');
  dir = path.resolve(dir);
  const reviewDir = path.join(dir, 'review');
  let targets = null;
  // a finding as it is now, also in the middle of a revision; if that can't be read, or for anything else, what the reviewer sees
  for (const reader of [...(address.finding != null ? [undefined] : []), currentReader(dir)]) {
    try {
      targets ??= adapter.targets(adapter.load(dir, reader).model);
    } catch {} // the plan can't be read: only an address in the file works
  }
  if (status === 'logged') {
    // the rating says how much the fix needs the reviewer, not what leaving it does: only the reviewer who found it says that
    const f = address.finding == null ? null : targets?.findings?.find((x) => x.finding === address.finding);
    if (f?.severity !== 'low') throw new FileError(`only a finding of low severity can be logged and left as it is${f?.severity ? `: ${f.finding} is ${f.severity}` : ''}`);
  }
  let entry;
  let unanswered = false;
  updateAnswers(reviewDir, (entries) => { // as on disk, under its lock: the server may write it too
    let reply = false; // it leaves the finding as it stood
    const asReply = (e) => {
      const kept = targets && replyStatus(targets, e);
      reply = Boolean(kept);
      return kept;
    };
    // on a finding, a comment is answered only by an outcome that gives its sum
    const r = setOutcome(entries, address, text, { targets, status, reply: asReply, answers: (e) => e.finding == null || !e.comment || answers === commentSum(e) });
    const next = targets ? stamp(targets, entries, r.entries, { reply, answers }) : r.entries;
    entry = next[r.entries.indexOf(r.entry)];
    unanswered = entry.finding != null && (targets ? replyStatus(targets, entry) !== null : Boolean(entry.comment) && entry['comment-of'] !== commentSum(entry));
    return next;
  });
  const found = entry.finding != null ? targets?.findings?.find((f) => f.finding === entry.finding) : null;
  if (found) {
    const of = findingSum(found);
    if (entry.status === 'logged') logFinding(reviewDir, { finding: found.finding, of, said: (found.wording ?? []).slice(1).filter(Boolean), why: entry.outcome });
    else unlogFinding(reviewDir, { finding: found.finding, of });
  }
  return { entry, unanswered };
}

// ---- The calibrate command ---------------------------------------------------

export class CalibrateError extends Error {}

// Writes one calibration-log line per factor the reviewer corrected (the
// `factors` answers), through the rater's own log module, to
// <reviewersRoot>/<reviewer>/calibration.jsonl. The reviewer defaults to the
// ratings file's. It leaves the answers alone: the skill removes them after.
// Returns { file, entries }.
export async function calibrate(dir, { adapter, reviewersRoot = null, reviewer = null, env = process.env, date } = {}) {
  dir = path.resolve(dir);
  const att = attentionConfig(adapter);
  if (!att) throw new CalibrateError(`${adapter.name ?? 'This skill'}'s pages have no attention ratings`);
  const rater = await att.rater();
  if (!rater) throw new CalibrateError('calibrate needs the attention-rater skill (its rule and calibration log), which could not be loaded');
  // a correction is of the rating it was made on, whether or not what was rated has changed since; each file has its own scope and skill
  const ratings = att.files.map((f) => readRatings(dir, undefined, f.file)).filter(Boolean);
  if (!ratings.length) throw new CalibrateError(`There is no ratings file (${att.files.map((f) => f.file).join(' or ')})`);
  const r = resolveReviewer({ flags: { reviewersRoot, reviewer }, env, ratedFor: ratings[0].reviewer });
  reviewersRoot = r.root;
  reviewer = r.reviewer;
  if (!reviewersRoot || !reviewer) throw new CalibrateError('calibrate needs --reviewers-root (or REVIEWERS_ROOT) and --reviewer (or REVIEWER, or the ratings file\'s reviewer)');
  const file = rater.log.logPath({ reviewersRoot, reviewer });
  const answers = readAnswers(path.join(dir, 'review'));
  const entries = ratings.flatMap((one) => correctionLines(one, answers, { targetOf: att.targetOf, rate: rater.rate, log: rater.log, date }));
  rater.log.appendEntries(file, entries);
  return { file, entries };
}

// ---- The findings command ----------------------------------------------------

// The dismissals the server kept; none when they can't be read, which unreadDecisions says, and then nothing goes ahead on its rating.
const dismissalsIn = (reviewDir) => {
  try { return readDismissals(reviewDir); } catch { return []; }
};
// What is wrong with the records of decisions on findings, if they can't be read.
const unreadDecisions = (dir, att) => {
  if (!att) return [];
  const out = [...new Set([att.provenance, att.findingDecisions])].map((f) => provenanceProblem(dir, f));
  try {
    readDismissals(path.join(dir, 'review'));
  } catch (e) {
    out.push(`review/${DISMISSALS} can\u2019t be read: ${e.message}`);
  }
  return out.filter(Boolean);
};
// The walkthrough with that on each list of findings, as when the findings
// themselves can't be read: nothing on it goes ahead on its rating.
function withUnread(targets, unread) {
  const lists = new Set(targets.findings?.map((f) => f.listId));
  return unread.length ? targets.walkthrough.map((w) => (lists.has(`at:${w.at}`) ? { ...w, broken: [...(w.broken ?? []), ...unread] } : w)) : targets.walkthrough;
}

// The ratings by target, as the page and the findings command both have them,
// and why a decision on record for a finding isn't used: { items, ignored }.
// `who`: the reviewer and the reviewers folder (resolveReviewer), whose
// profile says which specialists decide alone.
function viewOf({ dir, att, rater, ratings, answers, targets, who, onPage }) {
  let profile = null;
  try {
    if (who.root && who.reviewer && targets.findings?.length) profile = readProfile(who.root, who.reviewer).text;
  } catch {} // no profile: no specialist decides alone
  const judge = findingJudge(targets, answers, decidesAlone(profile), dismissalsIn(path.join(dir, 'review')));
  const provenance = targets.findings?.length ? findingDecisions(dir, att, judge) : readProvenance(dir, att.provenance);
  const items = attentionView(ratings, answers, { targetOf: att.targetOf, rate: rater?.rate, onPage, provenance, judge, drawn: targets.drawn });
  const ignored = {};
  for (const f of targets.findings ?? []) {
    const id = `finding:${f.finding}`;
    const { why } = decisionOn(id, provenance[id], judge, items[id]?.specialist ?? null, items[id]?.factors?.decided?.origin === 'specialist');
    if (why) ignored[id] = why;
  }
  return { items, ignored, provenance };
}

const DECIDED_GO = 'rated Skip on the reviewer\u2019s own decision: do what they decided (the REVIEWER DECIDED line), not what the finding suggests';
const DECIDED_TOO = 'the reviewer also said what to do: do that (the REVIEWER DECIDED line), where it differs from what the finding suggests';

const DECIDED_PART = (ss) => `the ${ss.specialist} specialist decided part of it: do that part as the decision on record says`;

const COMMENT_WAITS = 'the reviewer\u2019s comment has no answer yet: answer it with an outcome';
const QUESTION_WAITS = 'the reviewer\u2019s question has no answer yet: answer it with a reply';

// what the command does about a finding, by why it stands as it does (select-review.mjs), and how it says why
const DOES = {
  dismissed: ['dismissed', () => 'the reviewer dismissed it: take back anything already done for it'],
  fixed: ['done', () => 'fixed'],
  moot: ['done', () => 'moot'],
  logged: ['done', () => 'logged for later'],
  agreed: ['go', () => 'the reviewer agreed with it'],
  list: ['go', () => 'agreed with the list'],
  specialist: ['specialist', (t) => `for the ${t.specialist} specialist to decide`],
  decided: ['go', (t) => `decided by the ${t.specialist} specialist: do what the decision on record says`],
  skip: ['go', () => 'rated Skip'],
  broken: ['wait', () => 'the findings, or the decisions on record for them, can\u2019t all be read'],
  'handed-back': ['wait', () => 'handed back to the reviewer'],
  before: ['wait', (t, r, a) => (a.outdated.includes('unrecorded:verdict') ? `the reviewer dismissed it, but that was ${UNRECORDED}` : 'the reviewer dismissed it before, in an earlier wording')],
  comment: ['answer', () => `${COMMENT_WAITS}, and do nothing else on it first`],
  question: ['answer', () => `${QUESTION_WAITS}, and do nothing else on it first`],
  unrated: ['wait', () => 'not rated'],
  approval: ['wait', () => 'the specialist\u2019s decision needs the reviewer\u2019s approval'],
  undecided: ['wait', () => 'the specialist couldn\u2019t decide'],
  doubt: ['wait', (t, r) => r.holds],
  maybe: ['go', () => 'rated Maybe: the reviewer can still decide it on the page'],
  level: ['wait', (t, r) => `rated ${LEVEL_LABEL[r.level] ?? r.level}`],
};

// Where each finding stands for whoever works on them: the page's own
// selection (select-review.mjs) of the files as they are now, put in words.
//   { findings: [{ id, what, does, why, of, finished, ignored, unanswered, comment, commentSum, questions }], waiting, specialists, answers, problems, broken }
// does: 'go'         it may be worked on now
//       'wait'       it waits for the reviewer (`waiting`: how many do)
//       'answer'     what the reviewer wrote there has no answer yet (`answers`: how many do, dismissed ones included)
//       'specialist' it waits for a specialist (`specialists`: how many do)
//       'undo'       dismissed after it was fixed: the fix is to be taken back
//       'dismissed'  leave it, and take back what was begun
//       'done'       fixed, moot or logged for later
// finished: fixed, moot or logged, whether or not it needs an answer. ignored: why a decision on record for it isn't used.
// of: the sum of its wording, for the decision on record. comment and
// questions: what the reviewer wrote there; commentSum: what an outcome that
// answers the comment gives back (`answers`). `broken`: what is wrong with the
// findings file or a record of decisions; then nothing goes ahead that the reviewer didn't agree to themselves.
// Without the rater a correction can't be applied, so nothing counts as rated.
// In the middle of a revision the page may show the files as they were before it.
export async function findingsNow(dir, { adapter, reviewersRoot = null, reviewer = null, env = process.env }) {
  dir = path.resolve(dir);
  const reader = folderReader(dir);
  const att = attentionConfig(adapter);
  const from = (att?.files ?? []).map((f) => f.of).filter(Boolean);
  if (from.length && !from.some((f) => reader.exists(f))) throw new AttentionError(`There is no ${from.join(' or ')}: no review has written its findings, so there is nothing to go ahead with`);
  const { model } = adapter.load(dir, reader);
  const read = adapter.targets(model);
  const unread = unreadDecisions(dir, att);
  const targets = { ...read, walkthrough: withUnread(read, unread) };
  const reviewDir = path.join(dir, 'review');
  // the server never writes an empty answers file: one is what is left of a cut-short write or edit, and a dismissal in it would be lost without a word
  const answersFile = path.join(reviewDir, 'answers.yaml');
  if (existsSync(answersFile) && !readFileSync(answersFile, 'utf8').trim()) throw new AttentionError('review/answers.yaml is empty. The review server never writes an empty file, so it was cut short, and whatever the reviewer had answered in it, dismissals included, is lost: nothing goes ahead on its rating until it is put back. If it can\u2019t be, ask the reviewer what they had dismissed; don\u2019t just delete the file, which reads as no answers at all');
  const stored = readAnswers(reviewDir);
  const questions = readQuestions(reviewDir);
  const rater = att ? await att.rater() : null;
  let who = { root: null, reviewer: null };
  if (att) who = resolveReviewer({ flags: { reviewersRoot, reviewer }, env, ratedFor: readAllRatings(dir, reader, att.files).ratings?.reviewer ?? null });
  const { ratings, problems } = att ? readAllRatings(dir, reader, att.files, who.reviewer, att.targetOf) : { ratings: null, problems: [] };
  if (ratings && !rater) problems.push('the attention-rater skill could not be loaded, so every finding counts as unrated');
  const { items, ignored, provenance } = att ? viewOf({ dir, att, rater, ratings, answers: stored, targets, who }) : { items: {}, ignored: {}, provenance: {} };
  const answers = markOutdated(targets, stored, items, dismissalsIn(reviewDir));
  const selection = selectReview(targets, { answers, questions, attention: { items } });
  const findings = (targets.findings ?? []).map((f) => {
    const id = `finding:${f.finding}`;
    const a = answers.find((e) => e && e.finding === f.finding) ?? { outdated: [] };
    const t = selection.get(id);
    const finished = ['fixed', 'moot', 'logged'].includes(t.state);
    const open = !finished && t.because !== 'dismissed';
    // records from before sums were kept, said where the finding's own line doesn't
    const lost = [['outcome', `the outcome on file (${a.status ?? 'no status'}) was`], ['verdict', 'the verdict on file was']]
      .filter(([k]) => open && a.outdated.includes(`unrecorded:${k}`) && !(k === 'verdict' && t.because === 'before')).map(([, says]) => `${says} ${UNRECORDED}`);
    const undo = t.because === 'dismissed' && a.outcome && a.status === 'fixed';
    const [does, why] = undo ? ['undo', () => 'dismissed after it was fixed']
      : finished && t.unanswered ? ['answer', () => `${t.state}, but ${a.comment && a.outdated.includes('comment') ? COMMENT_WAITS : QUESTION_WAITS}`] : DOES[t.because];
    const decision = open ? decidedOn(a.decision, provenance[id], findingSum(f)) : null;
    // only what they decided on it as it reads now says what to do
    const said = decision?.earlier === false && (does === 'go' || does === 'answer') ? [t.because === 'skip' ? DECIDED_GO : DECIDED_TOO] : [];
    const part = does === 'go' && decidedPart(items[id]?.specialistState) ? [DECIDED_PART(items[id].specialistState)] : [];
    const because = t.because === 'skip' && said.length ? said : [why(t, items[id], a), ...said];
    return {
      id: f.finding, what: f.what, does, why: [...because, ...part, ...lost].join('. '), of: findingSum(f), finished, logged: t.state === 'logged', decision,
      ignored: open ? ignored[id] ?? null : null, unanswered: t.unanswered,
      comment: a.comment ?? null, commentSum: a.comment ? commentSum(a) : null,
      questions: questions.filter((q) => q && q.finding === f.finding).map((q) => ({ id: q.id, text: q.text, answered: q.status === 'answered' })),
    };
  });
  const count = (what) => findings.filter((f) => f.does === what).length;
  return { findings, problems, waiting: count('wait'), specialists: count('specialist'), answers: findings.filter((f) => f.unanswered).length, broken: [...new Set([...targets.walkthrough.flatMap((w) => w.broken ?? []), ...unread])] };
}

// ---- The revising and revised commands ---------------------------------------

// Starts or renews the mark. A fresh start needs a plan that reads, since its
// copy is what the page shows until the revision ends. Returns the exit code.
export function markRevising(dir, minutesFlag, { adapter, err = (l) => console.error(l) } = {}) {
  const minutes = minutesFlag === undefined ? DEFAULT_MINUTES : Number(minutesFlag);
  if (revisionStatus(path.resolve(dir)).status !== 'holding') {
    try {
      adapter.render(adapter.load(path.resolve(dir)).model);
    } catch (e) {
      if (!adapter.isLoadError(e)) throw e;
      err(`Not marked: the plan can't be read now, so there is no complete version to show while you revise it. ${String(e.message).split('\n')[0]}`);
      return 1;
    }
  }
  const { how, status } = startRevision(dir, adapter, { minutes });
  const until = `until \`revised\`, or for ${minutes} minutes if nothing renews it (run revising again to renew)`;
  if (how === 'renewed') err(`Renewed the mark: the page shows the plan as it was at ${status.started}, ${until}.`);
  else err(`${how === 'restarted' ? 'The earlier mark had stopped holding, so this is a new copy. ' : ''}Marked: the review page shows the plan as it is now, ${until}.`);
  return 0;
}

// Ends the mark, then says how the files render now. Returns the exit code:
// 1 when the plan can't be read (the page then says so).
export function markRevised(dir, { adapter, err = (l) => console.error(l) } = {}) {
  const was = endRevision(dir);
  if (was.status === 'none') err('There was no revision mark.');
  else err(was.status === 'unfinished' ? `Ended the mark, which had stopped holding (${was.reason}).` : 'Ended the mark: the review page now offers the revised plan.');
  try {
    const { model, lines } = adapter.load(path.resolve(dir));
    adapter.render(model);
    for (const l of lines) err(l);
    return 0;
  } catch (e) {
    if (!adapter.isLoadError(e)) throw e;
    err(`The revised plan can't be read, and the page says so: ${String(e.message).split('\n')[0]}`);
    return 1;
  }
}

// ---- Command line ------------------------------------------------------------

// What a wake command is told about the session that started the server:
// REVIEW_SESSION_ID and REVIEW_SESSION_TITLE when given, and the folder the
// server was started in, REVIEW_ORIGIN_CWD.
function wakeEnvFrom(flags) {
  return {
    REVIEW_ORIGIN_CWD: process.cwd(),
    ...(flags['session-id'] ? { REVIEW_SESSION_ID: flags['session-id'] } : {}),
    ...(flags['session-title'] ? { REVIEW_SESSION_TITLE: flags['session-title'] } : {}),
  };
}

function usage(folder, extra = []) {
  return [
    'Usage:',
    `  node review-server.mjs <${folder}> [--port n] [--name <name>] [--allow-host <name>.ts.net]... [--wake-command "<command line>"] [--wake-timeout <seconds>] [--session-id <id>] [--session-title <title>] [--reviewers-root <dir>] [--reviewer <name>] [--own-server]`,
    `  node review-server.mjs watch <${folder}>`,
    `  node review-server.mjs reply <${folder}> <id> (--text "..." | --file <path>) [--propose-verdict accept|overrule] [--propose-answer "..."] [--propose-comment "..."] [--propose-on-note <key>] [--propose-quote "..." [--propose-date YYYY-MM-DD]] [--drop-invalid-proposal]`,
    `  node review-server.mjs outcome <${folder}> (--note <key> | --on <reference> | --at <address> | --finding <id>) (--text "..." | --file <path>) [--status fixed|moot|logged|not-fixed] [--answers <sum>]`,
    `  node review-server.mjs revising <${folder}> [--minutes n]`,
    `  node review-server.mjs revised <${folder}>`,
    `  node review-server.mjs wait <${folder}>`,
    `  node review-server.mjs received <${folder}>`,
    `  node review-server.mjs calibrate <${folder}> [--reviewers-root <dir>] [--reviewer <name>]`,
    `  node review-server.mjs findings <${folder}> [--reviewers-root <dir>] [--reviewer <name>]`,
    '  node review-server.mjs hub [--port n]',
    '  node review-server.mjs restart [--port n]',
    '  node review-server.mjs reviewer [--reviewers-root <dir>] [--reviewer <name>]',
    ...extra.map((l) => `  node review-server.mjs ${l}`),
  ].join('\n');
}

function parseArgs(argv, commands = {}) {
  const valueFlags = Object.values(commands).flatMap((c) => c.valueFlags ?? []).map((f) => `--${f}`);
  const boolFlags = Object.values(commands).flatMap((c) => c.boolFlags ?? []).map((f) => `--${f}`);
  const args = argv.slice(2);
  const flags = { 'allow-host': [] };
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--allow-host') {
      if (i + 1 >= args.length) throw new Error(`${a} needs a value`);
      flags['allow-host'].push(args[++i]);
    } else if (['--port', '--text', '--file', '--note', '--on', '--at', '--finding', '--wake-command', '--wake-timeout', '--session-id', '--session-title', '--name', '--bind', '--minutes', '--reviewers-root', '--reviewer', '--status', '--answers', ...valueFlags, ...Object.keys(PROPOSE_FLAGS).map((f) => `--${f}`)].includes(a)) {
      if (i + 1 >= args.length) throw new Error(`${a} needs a value`);
      flags[a.slice(2)] = args[++i];
    } else if (a === '--drop-invalid-proposal' || a === '--own-server' || a === '--check' || boolFlags.includes(a)) flags[a.slice(2)] = true;
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else rest.push(a);
  }
  return { flags, rest };
}

// Stops on Ctrl+C, on SIGTERM, and when stdin closes if stdin is a pipe (the
// parent that started the server has gone). A terminal or the null device
// as stdin doesn't count, or the server would stop at once.
function stopOn(close) {
  let stopping = false;
  const stop = (why) => {
    if (stopping) return;
    stopping = true;
    process.stderr.write(`Stopping (${why}).\n`);
    close().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGHUP', () => stop('SIGHUP'));
  let piped = false;
  try {
    const st = fstatSync(0);
    // on Windows isFIFO() is false for a pipe, though its mode says FIFO
    piped = st.isFIFO() || st.isSocket() || (st.mode & 0o170000) === 0o010000;
  } catch {}
  if (piped) {
    process.stdin.on('end', () => stop('stdin closed'));
    process.stdin.on('close', () => stop('stdin closed'));
    process.stdin.on('error', () => stop('stdin closed'));
    process.stdin.resume();
  }
}

// The command line, for a skill's own review-server.mjs: runCli(process.argv,
// { adapter }). `commands` adds the skill's own subcommands, by name:
// { usage, valueFlags, boolFlags, run({ rest, flags, usage }) → exit code }.
// Resolves to the exit code, or null while the server keeps running.
export async function runCli(argv, { adapter, commands = {} }) {
  const usageText = () => usage(adapter.folderLabel ?? 'folder', Object.values(commands).map((c) => c.usage).filter(Boolean));
  let parsed;
  try {
    parsed = parseArgs(argv, commands);
  } catch (e) {
    console.error(`${e.message}\n${usageText()}`);
    return 2;
  }
  const { flags, rest } = parsed;
  if (Object.hasOwn(commands, rest[0] ?? '')) return commands[rest[0]].run({ rest, flags, usage: usageText });
  if (rest[0] === 'reply') {
    const [, dir, id] = rest;
    if (!dir || !id || (flags.text === undefined) === (flags.file === undefined)) {
      console.error(usageText());
      return 2;
    }
    try {
      const text = flags.file !== undefined ? readFileSync(flags.file, 'utf8') : flags.text;
      const proposal = proposalFrom(flags);
      const { question: q, dropped } = reply(dir, id, text, { adapter, proposal, dropInvalid: flags['drop-invalid-proposal'] === true });
      if (dropped) console.error(`Replied to ${q.id}, without the proposed answer: ${dropped}.`);
      else if (q.proposal) console.error(`Replied to ${q.id}, with a proposed answer on ${q.proposal.note != null ? `note ${q.proposal.note}` : q.proposal.on ?? q.proposal.at}.`);
      else console.error(`Replied to ${q.id}.`);
      return 0;
    } catch (e) {
      console.error(e instanceof FileError || e instanceof FileLockError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  if (rest[0] === 'outcome') {
    const [, dir] = rest;
    const named = ['note', 'on', 'at', 'finding'].filter((k) => flags[k] !== undefined);
    if (!dir || rest.length > 2 || named.length !== 1 || (flags.text === undefined) === (flags.file === undefined)) {
      console.error(usageText());
      return 2;
    }
    try {
      const text = flags.file !== undefined ? readFileSync(flags.file, 'utf8') : flags.text;
      const { entry: e, unanswered } = writeOutcome(dir, { [named[0]]: flags[named[0]] }, text, { adapter, status: flags.status, answers: flags.answers ?? null });
      console.error(`Wrote the outcome on ${e.note != null ? `note ${e.note}` : e.finding != null ? `finding ${e.finding}` : e.on ?? e.at}${e.status ? ` (${e.status})` : ''}.`);
      if (unanswered) console.error(`The reviewer\u2019s comment on finding ${e.finding} STILL HAS NO ANSWER: ${flags.answers === undefined ? 'this outcome doesn\u2019t say which comment it answers' : 'it isn\u2019t the one this outcome answers, so it was written or changed since'}. Run the findings command, read the comment, and answer it with --answers and the sum printed with it.`);
      if (e.status === 'logged') {
        const f = (await findingsNow(dir, { adapter, reviewersRoot: flags['reviewers-root'] ?? null, reviewer: flags.reviewer ?? null })).findings.find((x) => x.id === e.finding);
        if (f && !f.logged) {
          unlogFinding(path.join(path.resolve(dir), 'review'), { finding: f.id, of: f.of });
          console.error(`Finding ${e.finding} IS NOT LOGGED: only one rated Skip with low impact, that no specialist and no decision of the reviewer\u2019s is on, can be left as it is. It still stands as ${f.does.toUpperCase()}: ${f.why}.`);
        }
      }
      return 0;
    } catch (e) {
      console.error(e instanceof FileError || e instanceof FileLockError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  if (rest[0] === 'calibrate') {
    const [, dir] = rest;
    if (!dir || rest.length > 2) {
      console.error(usageText());
      return 2;
    }
    try {
      const { file, entries } = await calibrate(dir, { adapter, reviewersRoot: flags['reviewers-root'] ?? null, reviewer: flags.reviewer ?? null });
      if (!entries.length) console.error('No factor corrections to log.');
      for (const e of entries) console.error(`Logged: ${e.item} ${e.factor} ${e.from} -> ${e.to} (level ${e.level.from} -> ${e.level.to})`);
      if (entries.length) console.error(`${entries.length} line${entries.length === 1 ? '' : 's'} written to ${file}`);
      return 0;
    } catch (e) {
      console.error(e instanceof CalibrateError || e instanceof AttentionError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  if (rest[0] === 'findings') {
    const [, dir] = rest;
    if (!dir || rest.length > 2) {
      console.error(usageText());
      return 2;
    }
    try {
      const { findings, problems, waiting, specialists, answers, broken } = await findingsNow(dir, { adapter, reviewersRoot: flags['reviewers-root'] ?? null, reviewer: flags.reviewer ?? null });
      for (const p of [...broken, ...problems]) console.error(p);
      const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
      for (const f of findings) {
        console.log(`${f.does.toUpperCase()} ${f.id} (${f.what}): ${f.why} [of ${f.of}]`);
        const on = f.decision?.date ? ` (${f.decision.date})` : '';
        if (f.decision?.earlier === false) console.log(`  REVIEWER DECIDED${on}: ${oneLine(f.decision.quote)}`);
        else if (f.decision) console.log(`  DECISION ON RECORD, NOT USED: the reviewer\u2019s own${on} ${f.decision.earlier ? 'was on an earlier wording' : 'doesn\u2019t say which wording it was on'}, so it is no instruction for this finding: \u201c${oneLine(f.decision.quote)}\u201d`);
        if (f.ignored) console.log(`  DECISION ON RECORD, NOT USED: ${f.ignored}`);
        if (f.comment) console.log(`  COMMENT [answers ${f.commentSum}]: ${oneLine(f.comment)}`);
        for (const q of f.questions) console.log(`  QUESTION ${q.id}${q.answered ? '' : ', not answered'}: ${oneLine(q.text)}`);
      }
      if (broken.length) {
        console.log('WAITING FOR THE REVIEWER: can\u2019t tell, because the findings, or the decisions on record for them, can\u2019t all be read. Nothing goes ahead on its rating until they are put right');
        return 1;
      }
      console.log(`WAITING FOR THE REVIEWER: ${waiting || 'none'}${specialists ? `. WAITING FOR A SPECIALIST: ${specialists}` : ''}${answers ? `. NEEDS AN ANSWER: ${answers}` : ''}${specialists || answers ? ', so this isn\u2019t finished' : ''}`);
      return 0;
    } catch (e) {
      console.error(e instanceof AttentionError || adapter.isLoadError(e) ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  // who the review is for, as the server and calibrate would work it out
  if (rest[0] === 'reviewer') {
    if (rest.length > 1) {
      console.error(usageText());
      return 2;
    }
    const r = resolveReviewer({ flags: { reviewersRoot: flags['reviewers-root'] ?? null, reviewer: flags.reviewer ?? null } });
    if (r.problem) console.error(r.problem);
    console.log(JSON.stringify({ reviewersRoot: r.root, reviewer: r.reviewer, from: { reviewersRoot: r.rootFrom, reviewer: r.reviewerFrom }, settingsFile: settingsFile() }, null, 2));
    return r.root && r.reviewer ? 0 : 1;
  }
  if (rest[0] === 'revising' || rest[0] === 'revised') {
    const [cmd, dir] = rest;
    if (!dir || rest.length > 2 || (cmd === 'revised' && flags.minutes !== undefined)) {
      console.error(usageText());
      return 2;
    }
    try {
      return cmd === 'revising' ? markRevising(dir, flags.minutes, { adapter }) : markRevised(dir, { adapter });
    } catch (e) {
      console.error(e instanceof RevisionError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  // ends once the reviewer has said the review is complete: run in the background, it wakes the session that asked for it
  if (rest[0] === 'wait' || rest[0] === 'received') {
    const [cmd, dir] = rest;
    if (!dir || rest.length > 2) {
      console.error(usageText());
      return 2;
    }
    const wrong = !existsSync(dir) ? `${dir} doesn't exist` : adapter.check?.(path.resolve(dir));
    if (wrong) {
      console.error(wrong);
      return 1;
    }
    const reviewDir = path.join(path.resolve(dir), 'review');
    try {
      if (cmd === 'wait') {
        const stop = new AbortController();
        for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => stop.abort());
        const c = await waitForCompletion(reviewDir, { signal: stop.signal });
        if (!c) {
          if (!stop.signal.aborted) console.error('The session this was started from has gone, so nobody would hear it.');
          return 1;
        }
        console.log(completeLine(c));
        console.error('The reviewer says the review is complete. Run the received command to acknowledge it, then apply their answers.');
        return 0;
      }
      const c = receive(reviewDir);
      attend(reviewDir); // it has the review now, so it is the one to tell of the next
      if (!c) {
        console.error('Nothing to acknowledge: the reviewer hasn\u2019t said the review is complete, or changed something since.');
        return 1;
      }
      console.log(completeLine(c));
      console.error(c.fresh ? 'Acknowledged: the review page stops asking.' : `Already acknowledged, at ${c.received}.`);
      return 0;
    } catch (e) {
      console.error(e instanceof FileLockError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  // the shared server alone, for the specs the settings file names
  if (rest[0] === 'hub') {
    if (rest.length > 1) {
      console.error(usageText());
      return 2;
    }
    try {
      if (flags.check) {
        const folders = JSON.parse(await textOf(process.stdin));
        console.log(`CHECKED ${JSON.stringify(await selfCheck(folders, { startServer, docAdapter }))}`);
        process.exit(0); // whatever an adapter left running
      }
      return await serveHub(resolveSharedPort({ flag: flags.port }));
    } catch (e) {
      console.error(flags.check ? e.stack ?? e : e.message);
      if (flags.check) process.exit(1);
      return 1;
    }
  }
  // the running shared server, on the code as it is now: for after an update
  if (rest[0] === 'restart') {
    if (rest.length > 1) {
      console.error(usageText());
      return 2;
    }
    try {
      return await restartCommand({ port: resolveSharedPort({ flag: flags.port }), cli: adapter.cli ?? process.argv[1], file: hubFile() });
    } catch (e) {
      console.error(e.message);
      return 1;
    }
  }
  if (rest[0] === 'watch') {
    const [, dir] = rest;
    if (!dir || rest.length > 2) {
      console.error(usageText());
      return 2;
    }
    try {
      const reviewDir = path.join(path.resolve(dir), 'review');
      const session = sessionOf();
      readServerFile(dir); // no server: nobody is there for the review
      attend(reviewDir, session);
      await watchServer(dir, { session, onComplete: () => hear(reviewDir, session?.pid ?? null) });
      return 0;
    } catch (e) {
      console.error(e instanceof WatchError ? e.message : `Failed: ${e.message}`);
      return 1;
    }
  }
  const [dir] = rest;
  if (!dir || rest.length > 1) {
    console.error(usageText());
    return 2;
  }
  const port = flags.port === undefined ? 0 : Number(flags.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('--port must be a number from 0 to 65535');
    return 2;
  }
  const own_ = flags['own-server'] === true || process.env[OWN_SERVER_ENV] === '1';
  let sharedPort;
  if (!own_) {
    try {
      sharedPort = resolveSharedPort({ flag: flags.port });
    } catch (e) {
      console.error(e.message);
      return 2;
    }
  }
  const wakeCommand = flags['wake-command'] ?? (process.env[WAKE_ENV] || null);
  const wakeTimeout = flags['wake-timeout'] === undefined ? WAKE_TIMEOUT_MS / 1000 : Number(flags['wake-timeout']);
  if (!(wakeTimeout > 0)) {
    console.error('--wake-timeout must be a number of seconds above 0');
    return 2;
  }
  try {
    if (flags.bind !== undefined) checkBind(flags.bind);
    for (const h of flags['allow-host']) checkAllowHost(h);
    if (flags.name !== undefined) checkFolderName(flags.name, true);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  const opts = { adapter, tell: realTell(), port, sharedPort, flagPort: flags.port === undefined ? null : port, allowHosts: flags['allow-host'], wakeCommand, wakeEnv: wakeEnvFrom(flags), wakeTimeoutMs: wakeTimeout * 1000, name: flags.name ?? null, serverFile: true, reviewersRoot: flags['reviewers-root'] ?? null, reviewer: flags.reviewer ?? null };
  const own = async () => {
    try {
      const s = await startServer(dir, opts);
      stopOn(s.close);
      return null; // keeps running
    } catch (e) {
      console.error(e instanceof StartError || e instanceof FileError ? e.message : `Failed: ${e.stack ?? e}`);
      return 1;
    }
  };
  if (own_) return own();
  return serveShared(dir, opts, own);
}

// ---- The shared server (review-hub.mjs) --------------------------------------

// Telling real sessions, except in a test suite.
const realTell = () => (process.env[NO_TELL_ENV] ? null : tellSession);
const startTelling = (dir, options) => startServer(dir, { ...options, tell: realTell() });

export const OWN_SERVER_ENV = 'REVIEW_VIEWER_OWN_SERVER';
export const PORT_ENV = 'REVIEW_VIEWER_PORT';
export const DEFAULT_SHARED_PORT = 8787;

// The port the shared server listens on: the --port flag, REVIEW_VIEWER_PORT,
// the settings file's `port`, then 8787. Never 0.
export function resolveSharedPort({ flag, env = process.env, settings = null } = {}) {
  const [value, from] = flag !== undefined ? [flag, '--port'] : env[PORT_ENV] ? [env[PORT_ENV], PORT_ENV] : [null, null];
  let v = value;
  let where = from;
  if (v === null) {
    let s = settings;
    if (!s) {
      try {
        s = readSettings(settingsFile(env));
      } catch (e) {
        throw new Error(e.message);
      }
    }
    if (s.port !== undefined && s.port !== null) [v, where] = [s.port, `the "port" in ${settingsFile(env)}`];
  }
  if (v === null) return DEFAULT_SHARED_PORT;
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${where} must be a port number from 1 to 65535 for the shared review server (got ${JSON.stringify(v)})`);
  return n;
}
// The viewer's modules, as they were when this process first served anything.
let viewer = null;
const viewerHash = () => viewer ??= modulesHash([SCRIPTS_DIR], STYLE_FILES);
// Reads now what a server needs of the installed files later, when an update may be replacing them.
const readAhead = () => {
  viewerHash();
  readClientOnce();
  hubBundle();
  return import('./markdown.mjs');
};
// the viewer's code on disk, to tell when it isn't what this process began with
const codeNow = () => {
  try {
    return `${installedVersion()} ${modulesHash([SCRIPTS_DIR])}`;
  } catch {
    return null; // being replaced
  }
};
const BUSY_TRIES = 15; // about three seconds for a just-stopped server to let go of its port
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Serves `dir` on the shared server: registers with a running one, or becomes
// it. `own` starts a server of the folder's own instead, as the fallback.
// Resolves to null while serving, or an exit code.
async function serveShared(dir, opts, own, { file = hubFile(), log = (l) => process.stderr.write(`${l}\n`), preferPort = null, lease = { stopping: false, stop: null, watched: false, code: codeNow() } } = {}) {
  dir = path.resolve(dir);
  await readAhead();
  const { adapter, tell, port, sharedPort, flagPort, ...rest } = opts;
  const wantPort = sharedPort ?? DEFAULT_SHARED_PORT;
  let busy = 0;
  const options = { allowHosts: rest.allowHosts, wakeCommand: rest.wakeCommand, wakeTimeoutMs: rest.wakeTimeoutMs, name: rest.name, reviewersRoot: rest.reviewersRoot, reviewer: rest.reviewer };
  // how this process stops serving the folder now; stopOn is set up once
  const watchStop = () => {
    if (lease.watched) return;
    lease.watched = true;
    stopOn(async () => {
      lease.stopping = true;
      await lease.stop?.();
    });
  };
  for (let attempt = 0; attempt < 40; attempt++) {
    const hub = readHub(file);
    if (hub && alive(hub.pid) && hub.pid !== process.pid) {
      const r = await joinHub(hub, { dir, adapterUrl: adapter.url, env: { ...process.env, ...rest.wakeEnv }, options, log });
      if (r.status === 'joined') {
        if (flagPort && flagPort !== hub.port) log(`--port ${flagPort} is ignored: the shared review server is on port ${hub.port}`);
        log(`On the shared review server; every folder it serves is listed at ${hub.url ?? `port ${hub.port}`}`);
        lease.stop = async () => r.leave();
        watchStop();
        r.done.then((lost) => {
          if (!lost || lease.stopping) return;
          log('The shared review server stopped; serving this folder again.');
          // the folder keeps its name, so open pages reconnect
          serveShared(dir, opts, own, { file, log, preferPort: hub.port, lease }).then((code) => { if (code !== null) process.exit(code); });
        });
        return null;
      }
      if (r.status === 'fallback') {
        log(`Not on the shared review server: ${r.reason}. Starting a server of its own.`);
        return own();
      }
      if (r.status === 'refused') {
        console.error(r.reason);
        return 1;
      }
      await sleep(100 + Math.random() * 200); // starting, or just gone: look again
      if (attempt < 5) continue;
    }
    if (hub && (!alive(hub.pid) || attempt >= 5)) {
      try {
        if (readHub(file)?.secret === hub.secret) unlinkSync(file);
      } catch {}
    }
    // this process has been here since before an update: the code on disk takes over, not the one it began with
    if (lease.code !== codeNow() && adapter.cli && attempt < 20) {
      const { problem } = await launchHub({ cli: adapter.cli, port: preferPort ?? wantPort, file });
      if (!problem) continue;
      log(`The shared review server didn't start on the updated code: ${problem}. Going on with the code from before.`);
      lease.code = codeNow();
    }
    let h;
    let s = null;
    const onRestart = createRestarter({
      hub: () => h, cli: process.argv[1], file, log,
      // the new one is up: this process goes on as a folder registered with it
      leave: async () => {
        await s?.close();
        await h.close();
        lease.stop = null;
        if (lease.stopping) return;
        const code = await serveShared(dir, opts, own, { file, log, preferPort: h.port, lease });
        if (code !== null) process.exit(code);
      },
    });
    answerFirst();
    try {
      h = await startHub({ start: startTelling, onRestart, port: preferPort ?? wantPort, file, log });
    } catch (e) {
      if (e.code === 'EADDRINUSE' && ++busy > BUSY_TRIES) {
        console.error(`Port ${preferPort ?? wantPort} is in use by something other than a shared review server, so the shared review server can't start. Free it, or choose another port with --port, ${PORT_ENV}, or "port" in ${settingsFile()}.`);
        return 1;
      }
      if (e.code === 'EADDRINUSE' || e instanceof HubTakenError) {
        await sleep(100 + Math.random() * 200);
        continue;
      }
      throw e;
    }
    try {
      s = await startServer(dir, { ...opts, host: h.api });
      log(`Shared review server: every folder it serves is listed at ${h.url}`);
      lease.stop = async () => {
        await s.close();
        await h.close();
      };
      watchStop();
      h.serveSpecs();
      return null;
    } catch (e) {
      await h.close();
      console.error(e instanceof StartError || e instanceof FileError ? e.message : `Failed: ${e.stack ?? e}`);
      return 1;
    }
  }
  console.error(`Could not reach or start the shared review server on port ${preferPort ?? wantPort}. Choose another port with --port, ${PORT_ENV}, or "port" in ${settingsFile()}, or use --own-server.`);
  return 1;
}

// A process started by an agent's session gets that session's low priority, and
// with the processor full of test runs its pages then take half a minute. The
// shared server does little, and someone is waiting for it. Where raising the
// priority isn't allowed (most Linux and macOS accounts) it stays as it was.
function answerFirst() {
  try {
    os.setPriority(os.constants.priority.PRIORITY_ABOVE_NORMAL);
  } catch {}
}

// The shared server with no folder of its own: it serves the specs the
// settings file names (spec-folders.mjs) and whatever registers. With one
// already running there is nothing to do, so this can be run again at any
// time to make sure of it. Resolves to null while serving, or an exit code.
async function serveHub(port, { file = hubFile(), log = (l) => process.stderr.write(`${l}\n`) } = {}) {
  let hub = null;
  answerFirst();
  await readAhead();
  for (let attempt = 0; attempt < BUSY_TRIES; attempt++) {
    hub = readHub(file);
    if (hub && alive(hub.pid)) {
      const there = await fetch(`http://127.0.0.1:${hub.port}/`, { signal: AbortSignal.timeout(5000) }).then((r) => r.body?.cancel().then(() => r.ok) ?? r.ok, () => false);
      if (there) {
        log(`The shared review server is already running, at http://127.0.0.1:${hub.port}/`);
        return 0;
      }
    }
    let h;
    try {
      const onRestart = createRestarter({ hub: () => h, cli: process.argv[1], file, log, leave: () => h.close().then(() => process.exit(0)) });
      h = await startHub({ start: startTelling, onRestart, port, file, log });
    } catch (e) {
      if (e.code !== 'EADDRINUSE' && !(e instanceof HubTakenError)) throw e;
      // the port was free, so the file is left from a server that is gone, and its pid is some other program's now
      if (e instanceof HubTakenError && hub && attempt >= 5 && readHub(file)?.secret === hub.secret) unlinkSync(file);
      await sleep(200 + Math.random() * 200); // starting, or just gone: look again
      continue;
    }
    stopOn(h.close);
    log(`Shared review server: every folder it serves is listed at ${h.url}`);
    await h.serveSpecs();
    return null;
  }
  console.error(`Port ${port} is in use by something other than a shared review server, so the shared review server can't start. Free it, or choose another port with --port, ${PORT_ENV}, or "port" in ${settingsFile()}.`);
  return 1;
}
