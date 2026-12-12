// React's view of the review store (review-store.mjs): re-renders when the
// answers, the questions or what has been read change.
import { useSyncExternalStore } from 'react';

export function useReview(review) {
  useSyncExternalStore(review.subscribe, review.version);
  return review;
}
