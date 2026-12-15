// What a ReviewDoc page draws, for the tests of its markup: the page without
// its data and scripts, and without the empty comments React puts between
// two texts side by side.
import { renderDoc } from '../src/review-doc.mjs';

export const drawn = (doc, opts) => renderDoc(doc, opts).replace(/<script[\s\S]*?<\/script>/g, '').replaceAll('<!-- -->', '');
