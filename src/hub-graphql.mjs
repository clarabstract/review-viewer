// The shared server's own GraphQL API, at /hub/graphql: the list of reviews
// the index page (src/client/hub) shows, and a subscription that sends the
// list again whenever a folder changes, comes or goes, and every
// HUB_HEARTBEAT_MS besides (which also keeps a proxy from closing the stream).
// Nothing in it writes. review-hub.mjs puts it behind the same checks as a
// folder's API: POST only, JSON, this server's own origins.
import { Repeater, createSchema, createYoga } from 'graphql-yoga';

export const HUB_GRAPHQL_PATH = '/hub/graphql';
export const HUB_HEARTBEAT_MS = 20000;

const typeDefs = /* GraphQL */ `
  type Query {
    "Every review the shared server serves, in the order they came."
    reviews: [ReviewCard!]!
  }
  type Subscription {
    "The list as it is now, then again on each change, and every 20 seconds."
    reviews: [ReviewCard!]!
  }
  type ReviewCard {
    "The path the review is served at: /<name>/."
    name: ID!
    title: String!
    "What the document calls itself (Library, Service, Plan...), null when it can't be read."
    kind: String
    dir: String
    "The document's status: Draft until the agent renames the draft files, then Approved."
    status: ReviewStatus
    "How many things the reviewer has left to decide, null when it can't be counted."
    left: Int
    "Open questions to the agent."
    open: Int!
    "When the folder's files last changed, as the server's local time."
    updated: String
    "Since when there has been something left to decide, as the server's local time; null when nothing is."
    waitingSince: String
    "A whole that others are parts of, such as a solution's plan."
    whole: Boolean!
    "The names of the wholes it is part of, served or not."
    partOf: [String!]!
  }
  type ReviewStatus {
    text: String!
    draft: Boolean!
  }
`;

// `cards()`: the list now. `listen(f)`: calls f() on each change, returns an unlisten.
export function createHubGraphql({ cards, listen, heartbeatMs = HUB_HEARTBEAT_MS }) {
  const resolvers = {
    Query: { reviews: () => cards() },
    Subscription: {
      reviews: {
        subscribe: () => new Repeater(async (push, stop) => {
          push(cards());
          const off = listen(() => push(cards()));
          const beat = setInterval(() => push(cards()), heartbeatMs);
          await stop;
          off();
          clearInterval(beat);
        }),
        resolve: (list) => list,
      },
    },
  };
  return createYoga({
    schema: createSchema({ typeDefs, resolvers }),
    graphqlEndpoint: HUB_GRAPHQL_PATH,
    cors: false,
    graphiql: false,
    landingPage: false,
    batching: false,
    multipart: false,
    maxRequestBodySize: 64 * 1024,
    logging: false,
  });
}
