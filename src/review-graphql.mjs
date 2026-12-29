// The review's GraphQL API: the schema, its resolvers over the review's
// queries and commands (review-server.mjs), and the Yoga instance a folder's
// server hands /graphql to once the request has passed its host, token,
// origin and body checks. Nothing here checks who is asking: the caller has.
//
// Yoga's defaults that a local, token-guarded server must not have are off:
// CORS, GraphiQL, the landing page, batching, multipart uploads. An error that
// is not the review's own (a CommandError) reaches the page as "Unexpected
// error." with no message or stack of its own; the server log has it.

import { GraphQLError, GraphQLScalarType } from 'graphql';
import { createSchema, createYoga, maskError } from 'graphql-yoga';
import { CommandError, refusalOf } from './command-error.mjs';
import { targetId } from './review-address.mjs';

export const GRAPHQL_PATH = '/graphql';

export const typeDefs = /* GraphQL */ `
  "Data the page reads as the adapter shapes it. Output only."
  scalar JSON

  type Query {
    review: Review!
    "What the page draws, as src/document-data.mjs describes it. Review.version goes with it."
    document: JSON
    reviewerSettings: ReviewerSettings!
    "What the commits named on the page are; a ref the repository doesn't have is left out. At most 50."
    commits(refs: [String!]!): [Commit!]!
    changeSources: ChangeSources!
    "The commits to pick an earlier version from, newest first: those that changed the files and can be read."
    versions: [Version!]!
    "A comparison for the 'what changed' view, as the adapter shapes it. page is the Review.version it will be drawn on; refused when the files have changed since."
    changes(source: String!, page: String): JSON!
  }

  type Mutation {
    "Replaces the answer on input.target. seenVersion is Review.version as the page had it; a cases tick needs it to match, and so does a verdict sent with it. An accept on a note sent with it is of the note as it reads now."
    answer(input: AnswerInput!, seenVersion: String): Answer!
    "key is the page's for this send: the same key again returns the question already filed, without asking again."
    ask(target: ID!, text: String!, key: String): Question!
    "Adds read marks to the current reviewer's record. Marks only accumulate."
    markSeen(marks: [SeenMarkInput!]!): Reviewer!
    "The reviewer opened the page (page: the Review.version it shows), or, without page, is still at it."
    visit(page: String): Visit!
    "seenVersion is Review.version as the page had it: using a verdict or a decision on a finding needs it to show the finding as it reads now."
    actOnProposal(question: ID!, action: ProposalAction!, fp: String!, seenVersion: String): ProposalActed!
    "A factor correction from the attention popup, re-rated at once. One on a finding needs seenVersion, as actOnProposal does."
    setFactor(target: ID!, factor: String!, value: String!, seenVersion: String): RatedAnswer!
    "Asks the answerer where the reviewer already decided target; hint is where they think they said it."
    findDecision(target: ID!, hint: String, key: String): DecisionAsked!
    "Records the decision on target in the reviewer's own words. One on a finding needs seenVersion, as actOnProposal does."
    sayDecision(target: ID!, text: String!, seenVersion: String): RatedAnswer!
    "The reviewer says the review is complete, for the thread that asked for it. Refused while anything is left to decide, or when seenVersion (Review.version as the page had it) is out of date."
    completeReview(seenVersion: String): Completion!
    chooseReviewer(name: String!): ReviewerSettings!
    "hash is ReviewerSettings.profile.hash as the page read it."
    saveProfile(text: String!, hash: String!): ReviewerSettings!
  }

  type Subscription {
    "The review as it is now first (or FilesChanged when it can't be read), then each change, and a Heartbeat every 15 seconds."
    events: ReviewEvent!
  }

  union ReviewEvent = StateChanged | FilesChanged | Heartbeat
  type StateChanged { review: Review! }
  "The files the page is drawn from changed (the page's HTML may be out of date), or can't be read now (unreadable says why)."
  type FilesChanged { unreadable: String }
  type Heartbeat { at: String! }

  type Review {
    "Changes whenever the page would, and, after a dot, whenever something on a finding comes back to the reviewer. A verdict on a finding or a list names it as it was seen."
    version: String!
    "The running code: a page served by other code is out of date."
    build: String!
    solution: String
    revision: Revision
    reviewer: Reviewer!
    notes: [Note!]!
    items: [Item!]!
    walkthrough: JSON!
    findings: [Finding!]!
    "The items on the page that hold others, or have no address of their own."
    cards: [Card!]!
    "The lists on the page whose rows name items, which say how many of them are open."
    lists: [TargetList!]!
    "The notes whose line in the header says how many are still to decide (its words are on the line)."
    summaryLive: SummaryLive
    answers: [Answer!]!
    questions: [Question!]!
    stale: Stale!
    attention: Attention
    problems: [String!]!
    completion: Completion!
  }

  "What the reviewer said of the whole review. at: when they said it is complete, null when they haven't, or something changed since. received: when the thread that asked for the review acknowledged it. listening: whether a thread is there to hear it. telling: whether its session has just been sent a message about it, since it wasn't. link: where the reviewer can open that session."
  type Completion { at: String, received: String, listening: Boolean!, telling: Boolean!, link: String }

  type Revision {
    "holding, unfinished or finished"
    status: String!
    started: String
    reason: String
    newChecks: [String!]
  }

  "Whose read marks these are. id is the name, or _ when no reviewer is set."
  type Reviewer {
    id: ID!
    name: String
    seen: [SeenMark!]!
  }
  type SeenMark { id: ID!, value: String! }
  input SeenMarkInput { id: ID!, value: String! }

  "asks: false when there is nothing to decide: it takes comments, but no verdict or answer."
  type Note { note: ID!, kind: String, level: String, on: String, name: String, dom: String, asks: Boolean }
  "level: high, normal or low, null when unrated. casesCount: how many cases it has to tick, null when it takes no tick."
  type Item { on: ID!, type: String, dom: String, level: String, casesCount: Int }
  "listId: the target whose approval agrees with it (the list it is in), null when it is in none."
  type Finding { finding: ID!, name: String, dom: String, level: String, listId: ID, "Why a decision on record for it isn't used, or null." ignored: String }
  "target: the item's, or #<element id> for one with no address. holds: every target inside it, at any depth."
  type Card { target: ID!, holds: [ID!]! }
  type TargetList { key: ID!, targets: [ID!]! }
  type SummaryLive { targets: [ID!]! }

  "A target is note:<key>, on:<ref>, at:<address> or finding:<id>."
  input AnswerInput {
    target: ID!
    verdict: String
    answer: String
    comment: String
    cases: String
    missing: [String!]
  }

  type Answer {
    target: ID!
    note: String
    on: String
    at: String
    finding: String
    verdict: String
    answer: String
    comment: String
    cases: String
    missing: [String!]
    outcome: String
    outcomeTree: JSON
    resolved: String
    "fixed, moot, logged, not-fixed, or answered (it only answers a comment): what an outcome on a finding says became of it."
    status: String
    "The question whose proposed answer this is, while unchanged."
    proposedBy: ID
    "changed or unrecorded: a cases tick that no longer counts."
    casesChanged: String
    "On an approved list: when it was approved (ISO time); null for an approval from before times were kept."
    verdictAt: String
    "What of it no longer counts, since what it was about changed: verdict, outcome, factors or comment (it has no answer yet) on a finding; on an approved list, the findings it doesn't cover. unrecorded:<which> with it: from before its wording was kept."
    outdated: [String!]
    factors: JSON
    decision: Decision
  }

  type Decision { quote: String!, date: String, how: String, question: ID }

  type Question {
    id: ID!
    target: ID!
    note: String
    on: String
    at: String
    finding: String
    kind: String
    text: String!
    asked: String
    "open or answered"
    status: String!
    "Who is answering an open question: waking (an agent is being started for it) or watcher (a watching agent is there); null when nobody is."
    answering: String
    wakeFailed: Boolean!
    reply: String
    replied: String
    replyTree: JSON
    replyHead: String
    replyFoot: String
    proposalDropped: String
    proposalView: ProposalView
  }

  type ProposalView {
    fp: String!
    "decision for a found decision, else null"
    kind: String
    "open, used, changed, dismissed or stale"
    status: String!
    target: ID!
    targetName: String
    elsewhere: Boolean!
    fields: ProposalFields!
    recorded: ProposalFields!
    replace: Boolean
    used: String
    reason: String
    gone: Boolean
  }
  type ProposalFields { verdict: String, answer: String, comment: String, quote: String, date: String }

  enum ProposalAction { use, dismiss, restore }
  type ProposalActed { question: Question!, answer: Answer }
  type RatedAnswer { answer: Answer!, rating: Rating }
  type DecisionAsked { question: Question!, "The target the decision will be recorded on." on: ID! }

  type Stale { answers: [StaleAnswer!]!, questions: [StaleQuestion!]! }
  type StaleAnswer { entry: JSON!, reason: String! }
  type StaleQuestion { id: ID!, reason: String! }

  type Attention {
    canCorrect: Boolean!
    correctable: [String!]!
    items: [Rating!]!
  }
  type Rating {
    target: ID!
    ref: String
    level: String
    page: String
    route: String
    step: Int
    rated: RatedLevel
    factors: JSON!
    corrections: JSON
    decision: Decision
    specialist: String
    specialistState: SpecialistState
    "Why a finding's level doesn't let it go ahead, or null."
    holds: String
    "Whether it was rated Skip before its words changed: the level is then the document's."
    outdated: Boolean
  }
  type RatedLevel { level: String, route: String }
  type SpecialistState { state: String!, specialist: String, decision: String, why: String, date: String }

  type ReviewerSettings {
    root: String
    rootFrom: String
    reviewer: String
    reviewerFrom: String
    problem: String
    settingsFile: String
    reviewers: [String!]!
    ratedFor: String
    profile: Profile
    log: JSON
    canEdit: Boolean!
  }
  type Profile { text: String, hash: String! }

  type Commit { ref: String!, sha: String!, subject: String!, body: String!, author: String!, date: String! }
  type ChangeSources { repo: Boolean!, custom: Boolean!, sources: [ChangeSource!]!, note: String }
  type Version { sha: String!, date: String!, subject: String! }
  "since: when the reviewer was last here before this visit, null when never. changed: whether the files have changed since. first: this is their first visit, and since is from earlier in it."
  type Visit { since: String, changed: Boolean!, first: Boolean! }
  type ChangeSource { id: ID!, label: String!, detail: String }
`;

const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  serialize: (v) => v,
  parseValue: () => {
    throw new CommandError('BAD_INPUT', 'JSON is output only');
  },
  parseLiteral: () => {
    throw new CommandError('BAD_INPUT', 'JSON is output only');
  },
});

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const TARGET = /^(note|on|at|finding):(.+)$/s;
const addressOfTarget = (id) => {
  const m = TARGET.exec(id);
  if (!m) throw new CommandError('BAD_INPUT', `${String(id).slice(0, 60)} is not a target: it should be note:, on:, at: or finding: and a name`);
  return { [m[1]]: m[2] };
};
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

// The review's own refusals (CommandError) reach the page with their message
// and code; anything else is masked (maskError below).
const run = async (fn) => fn();

// The rating the attention popup shows for `id` now, or null.
const ratingOf = (review, id) => {
  const items = review.attention?.items;
  return items && isObject(items[id]) ? { target: id, ...items[id] } : null;
};

const resolvers = {
  JSON: JSONScalar,
  Query: {
    review: (_, __, { review }) => run(() => review.queries.state()),
    reviewerSettings: (_, __, { review }) => run(() => review.queries.reviewerSettings()),
    document: (_, __, { review }) => run(() => review.queries.document()),
    commits: (_, { refs }, { review }) => run(async () => Object.entries(await review.queries.commits(refs)).map(([ref, c]) => ({ ref, ...c }))),
    changeSources: (_, __, { review }) => run(() => review.queries.changeSources()),
    versions: (_, __, { review }) => run(() => review.queries.versions()),
    changes: (_, { source, page }, { review }) => run(() => review.queries.changes(source, page)),
  },
  Mutation: {
    answer: (_, { input, seenVersion }, { review }) => run(() => {
      const { target, ...fields } = input;
      // a verdict of null takes one back; left out, the one on file stays (commands.answer)
      const data = { ...addressOfTarget(target), ...defined(fields), ...(fields.verdict === null ? { verdict: null } : {}), ...(seenVersion != null ? { seen: seenVersion } : {}) };
      return review.views.answer(review.commands.answer(data));
    }),
    ask: (_, { target, text, key }, { review }) => run(() => review.views.question(review.commands.ask({ ...addressOfTarget(target), text }, key))),
    markSeen: (_, { marks }, { review }) => run(() => {
      review.commands.markSeen({ marks: Object.fromEntries(marks.map((m) => [m.id, m.value])) });
      return review.views.reviewer();
    }),
    visit: (_, { page }, { review }) => run(() => review.commands.visit({ page })),
    actOnProposal: (_, args, { review }) => run(() => {
      const r = review.commands.actOnProposal({ question: args.question, action: args.action, fp: args.fp, seen: args.seenVersion ?? null });
      return { question: r.question, answer: r.entry ? review.views.answer(r.entry) : null };
    }),
    setFactor: (_, { target, factor, value, seenVersion }, { review }) => run(() => {
      const { entry } = review.commands.setFactor({ target, factor, value, seen: seenVersion ?? null });
      return { answer: review.views.answer(entry), rating: ratingOf(review.queries.state(), target) };
    }),
    findDecision: (_, { target, hint, key }, { review }) => run(() => {
      const r = review.commands.findDecision(target, hint ?? '', key);
      return { question: review.views.question(r.question), on: r.on };
    }),
    sayDecision: (_, { target, text, seenVersion }, { review }) => run(() => {
      const entry = review.commands.sayDecision(target, text, seenVersion ?? null);
      return { answer: review.views.answer(entry), rating: ratingOf(review.queries.state(), target) };
    }),
    completeReview: (_, { seenVersion }, { review }) => run(() => review.commands.completeReview(seenVersion ?? null)),
    chooseReviewer: (_, { name }, { review }) => run(() => review.commands.chooseReviewer(name)),
    saveProfile: (_, { text, hash }, { review }) => run(() => review.commands.saveProfile(text, hash)),
  },
  Subscription: {
    events: {
      subscribe: (_, __, { review }) => review.events(),
      resolve: (event) => event,
    },
  },
  ReviewEvent: {
    __resolveType: (e) => ({ state: 'StateChanged', files: 'FilesChanged', heartbeat: 'Heartbeat' })[e.kind],
  },
  Review: {
    cards: (s) => s.cards ?? [],
    lists: (s) => s.lists ?? [],
    completion: (s) => s.completion ?? { at: null, received: null, listening: false, telling: false, link: null },
    reviewer: (s) => ({ id: s.reviewer ?? '_', name: s.reviewer, seen: s.seen }),
    answers: (s) => s.answers.filter(isObject),
    questions: (s) => s.questions.filter(isObject),
    attention: (s) => (s.attention ? { ...s.attention, items: Object.entries(s.attention.items).map(([target, r]) => ({ target, ...r })) } : null),
  },
  Reviewer: {
    seen: (r) => Object.entries(isObject(r.seen) ? r.seen : {}).filter(([, v]) => typeof v === 'string').map(([id, value]) => ({ id, value })),
  },
  Answer: {
    target: (a) => targetId(a),
    proposedBy: (a) => a['proposed-by'] ?? null,
    verdictAt: (a) => a['verdict-at'] ?? null,
    missing: (a) => (Array.isArray(a.missing) ? a.missing.map(String) : null),
    decision: (a) => (isObject(a.decision) ? a.decision : null),
    factors: (a) => (isObject(a.factors) ? a.factors : null),
  },
  Question: {
    target: (q) => targetId(q),
    text: (q) => String(q.text ?? ''),
    status: (q) => String(q.status ?? 'open'),
    answering: (q) => (q.answering === 'waking' || q.answering === 'watcher' ? q.answering : null),
    wakeFailed: (q) => Boolean(q.wakeFailed),
    proposalDropped: (q) => q['proposal-dropped'] ?? null,
  },
  ProposalView: {
    target: (p) => targetId(p.target),
  },
};

export const schema = createSchema({ typeDefs, resolvers });

// A folder's Yoga instance. `log` takes the server's log lines. Each request
// passes the folder's review ({ queries, commands, views, events }) as the
// server context: yoga.fetch(request, { review }).
export function createGraphql({ log, maxBodySize }) {
  return createYoga({
    schema,
    graphqlEndpoint: GRAPHQL_PATH,
    cors: false,
    graphiql: false,
    landingPage: false,
    batching: false,
    multipart: false,
    maxRequestBodySize: maxBodySize,
    logging: false,
    maskedErrors: {
      isDev: false,
      maskError: (error, message) => {
        // told by our own mark: yoga may check against another copy of graphql than the one the error is from
        const refusal = refusalOf(error);
        if (refusal) return typeof error.toJSON === 'function' ? error : new GraphQLError(refusal.message, { extensions: refusal.extensions ?? { code: refusal.code } });
        const masked = maskError(error, message, false);
        if (masked !== error) log(`GraphQL request failed: ${error?.originalError?.stack ?? error?.stack ?? error}`);
        return masked;
      },
    },
  });
}
