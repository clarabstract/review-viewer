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
    outcome outcomeHtml resolved proposedBy casesChanged factors
    decision { quote date how question }
  }
  fragment QuestionFields on Question {
    id target note on at finding kind text asked status answering wakeFailed
    reply replied replyHtml replyHead replyFoot proposalDropped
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
  }
  fragment ReviewerFields on Reviewer { id name seen { id value } }
  fragment ReviewFields on Review {
    version build solution
    revision { status started reason newChecks }
    reviewer { ...ReviewerFields }
    notes { note kind level on name dom }
    items { on type dom }
    walkthrough
    findings { finding name dom level }
    answers { ...AnswerFields }
    questions { ...QuestionFields }
    stale { answers { entry reason } questions { id reason } }
    attention { canCorrect correctable items { ...RatingFields } }
    problems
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

export const CHANGE_SOURCES = /* GraphQL */ `
  query ChangeSources { changeSources { repo custom note sources { id label detail } } }
`;

// Marks only accumulate, so sending one again is harmless: the one operation retried.
export const MARK_SEEN = /* GraphQL */ `
  mutation MarkSeen($marks: [SeenMarkInput!]!) { markSeen(marks: $marks) { ...ReviewerFields } }
  fragment ReviewerFields on Reviewer { id name seen { id value } }
`;
