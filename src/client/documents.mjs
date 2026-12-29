// The GraphQL operations the page sends (src/review-graphql.mjs has the
// schema), as plain strings so tests can send them too; src/client/apollo.mjs
// parses them for Apollo. Every operation is named: the links tell them apart
// by name (MarkSeen is the only one retried).
//
// REVIEW_FIELDS is everything the page reads of the review. The events
// subscription and the review query select the same fields, so a StateChanged
// event fills the cache entry (Review:{}) that useReview() reads.

export const REVIEW_FIELDS = /* GraphQL */ `
  fragment AnswerFields on Answer {
    target note on at finding verdict answer comment cases missing
    outcome outcomeTree resolved status proposedBy casesChanged outdated factors verdictAt
    decision { quote date how question }
  }
  fragment QuestionFields on Question {
    id target note on at finding kind text asked status answering wakeFailed
    reply replied replyTree replyHead replyFoot proposalDropped
    proposalView {
      fp kind status target targetName elsewhere replace used reason gone
      fields { verdict answer comment quote date }
      recorded { verdict answer comment quote date }
    }
  }
  fragment RatingFields on Rating {
    target ref level page route step factors corrections specialist
    rated { level route }
    decision { quote date how question }
    specialistState { state specialist decision why date }
    holds
    outdated
  }
  fragment ReviewerFields on Reviewer { id name seen { id value } }
  fragment ReviewFields on Review {
    version build solution
    revision { status started reason newChecks }
    reviewer { ...ReviewerFields }
    notes { note kind level on name dom asks }
    items { on type dom level casesCount }
    walkthrough
    findings { finding name dom level listId ignored }
    cards { target holds }
    lists { key targets }
    summaryLive { targets }
    answers { ...AnswerFields }
    questions { ...QuestionFields }
    stale { answers { entry reason } questions { id reason } }
    attention { canCorrect correctable items { ...RatingFields } }
    problems
    completion { at received listening telling link }
  }
`;

// One per page: the review as it is now first, then each change; a Heartbeat every 15 s.
export const REVIEW_EVENTS = /* GraphQL */ `
  subscription ReviewEvents {
    events {
      ... on StateChanged { review { ...ReviewFields } }
      ... on FilesChanged { unreadable }
      ... on Heartbeat { at }
    }
  }
  ${REVIEW_FIELDS}
`;

export const REVIEW = /* GraphQL */ `
  query Review { review { ...ReviewFields } }
  ${REVIEW_FIELDS}
`;

// What the page draws (src/document-data.mjs). The page carries it, and puts it in the cache itself.
export const DOCUMENT = /* GraphQL */ `query Document { document }`;

// Both at once, so that they are of one version: after the reader changed what the document is drawn by.
export const REDRAW = /* GraphQL */ `
  query Redraw { document review { ...ReviewFields } }
  ${REVIEW_FIELDS}
`;

export const CHANGE_SOURCES = /* GraphQL */ `
  query ChangeSources { changeSources { repo custom note sources { id label detail } } }
`;

export const VERSIONS = /* GraphQL */ `query Versions { versions { sha date subject } }`;
export const CHANGES = /* GraphQL */ `query Changes($source: String!, $page: String) { changes(source: $source, page: $page) }`;
// With page: the reviewer opened it. Without: they are still at it.
export const VISIT = /* GraphQL */ `mutation Visit($page: String) { visit(page: $page) { since changed first } }`;

// Marks only accumulate, so sending one again is harmless: the one operation retried.
export const MARK_SEEN = /* GraphQL */ `
  mutation MarkSeen($marks: [SeenMarkInput!]!) { markSeen(marks: $marks) { ...ReviewerFields } }
  fragment ReviewerFields on Reviewer { id name seen { id value } }
`;

export const COMPLETE_REVIEW = /* GraphQL */ `
  mutation CompleteReview($seenVersion: String) { completeReview(seenVersion: $seenVersion) { at received listening telling link } }
`;

// ---- The attention pills and the reviewer settings ----
//
// A correction or a stated decision answers with the answer and the item's
// rating as the server has them now; both are keyed by target, so the cache
// takes them in place and the pills and the popup follow. The fragments are
// the ones the review query selects (REVIEW_FIELDS), under names of their own.

const RATED_ANSWER = /* GraphQL */ `
  fragment RatedAnswerFields on Answer {
    target note on at finding verdict answer comment cases missing
    outcome outcomeTree resolved status proposedBy casesChanged outdated factors verdictAt
    decision { quote date how question }
  }
`;
const RATED_RATING = /* GraphQL */ `
  fragment RatedRatingFields on Rating {
    target ref level page route step factors corrections specialist
    rated { level route }
    decision { quote date how question }
    specialistState { state specialist decision why date }
    holds
    outdated
  }
`;
const ASKED_QUESTION = /* GraphQL */ `
  fragment AskedQuestionFields on Question {
    id target note on at finding kind text asked status answering wakeFailed
    reply replied replyTree replyHead replyFoot proposalDropped
    proposalView {
      fp kind status target targetName elsewhere replace used reason gone
      fields { verdict answer comment quote date }
      recorded { verdict answer comment quote date }
    }
  }
`;

export const SET_FACTOR = /* GraphQL */ `
  mutation SetFactor($target: ID!, $factor: String!, $value: String!, $seenVersion: String) {
    setFactor(target: $target, factor: $factor, value: $value, seenVersion: $seenVersion) { answer { ...RatedAnswerFields } rating { ...RatedRatingFields } }
  }
  ${RATED_ANSWER}
  ${RATED_RATING}
`;

export const FIND_DECISION = /* GraphQL */ `
  mutation FindDecision($target: ID!, $hint: String, $key: String) {
    findDecision(target: $target, hint: $hint, key: $key) { on question { ...AskedQuestionFields } }
  }
  ${ASKED_QUESTION}
`;

export const SAY_DECISION = /* GraphQL */ `
  mutation SayDecision($target: ID!, $text: String!, $seenVersion: String) {
    sayDecision(target: $target, text: $text, seenVersion: $seenVersion) { answer { ...RatedAnswerFields } rating { ...RatedRatingFields } }
  }
  ${RATED_ANSWER}
  ${RATED_RATING}
`;

export const ACT_ON_PROPOSAL = /* GraphQL */ `
  mutation ActOnProposal($question: ID!, $action: ProposalAction!, $fp: String!, $seenVersion: String) {
    actOnProposal(question: $question, action: $action, fp: $fp, seenVersion: $seenVersion) { question { ...AskedQuestionFields } answer { ...RatedAnswerFields } }
  }
  ${ASKED_QUESTION}
  ${RATED_ANSWER}
`;

const SETTINGS_FIELDS = /* GraphQL */ `
  fragment ReviewerSettingsFields on ReviewerSettings {
    root rootFrom reviewer reviewerFrom problem settingsFile reviewers ratedFor
    profile { text hash } log canEdit
  }
`;

export const REVIEWER_SETTINGS = /* GraphQL */ `
  query ReviewerSettings { reviewerSettings { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`;

export const CHOOSE_REVIEWER = /* GraphQL */ `
  mutation ChooseReviewer($name: String!) { chooseReviewer(name: $name) { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`;

export const SAVE_PROFILE = /* GraphQL */ `
  mutation SaveProfile($text: String!, $hash: String!) { saveProfile(text: $text, hash: $hash) { ...ReviewerSettingsFields } }
  ${SETTINGS_FIELDS}
`;

// What the commits named on the page are; a ref the repository doesn't have is left out.
export const COMMITS = /* GraphQL */ `
  query Commits($refs: [String!]!) { commits(refs: $refs) { ref sha subject body author date } }
`;

// ---- The review controls: answers and questions ----
//
// What a save sends back is keyed as the cache keys it (by target, by id);
// the saves put it into the review's lists themselves (src/ui/review-saves.mjs)
// until the next StateChanged replaces them.

// The whole entry on a target (an empty one removes it); seenVersion goes with a cases tick.
export const ANSWER = /* GraphQL */ `
  mutation Answer($input: AnswerInput!, $seenVersion: String) {
    answer(input: $input, seenVersion: $seenVersion) { ...RatedAnswerFields }
  }
  ${RATED_ANSWER}
`;

export const ASK = /* GraphQL */ `
  mutation Ask($target: ID!, $text: String!, $key: String) { ask(target: $target, text: $text, key: $key) { ...AskedQuestionFields } }
  ${ASKED_QUESTION}
`;
