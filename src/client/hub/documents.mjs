// The index page's operations against the hub's API (src/hub-graphql.mjs).
const CARD = /* GraphQL */ `
  fragment CardFields on ReviewCard {
    name
    title
    kind
    dir
    status { text draft }
    left
    open
    updated
    waitingSince
    whole
    partOf
  }
`;
export const REVIEWS = /* GraphQL */ `
  query Reviews { reviews { ...CardFields } }
  ${CARD}
`;
export const REVIEWS_LIVE = /* GraphQL */ `
  subscription ReviewsLive { reviews { ...CardFields } }
  ${CARD}
`;
