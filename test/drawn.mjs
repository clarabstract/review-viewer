// What a ReviewDoc page draws, for the tests of its markup: the page without
// its data and scripts, without the empty comments React puts between
// two texts side by side, and without the kinds' icons in its links
// (item-links.test.mjs has those).
import { renderDoc } from '../src/review-doc.mjs';

export const drawn = (doc, opts) => renderDoc(doc, opts).replace(/<script[\s\S]*?<\/script>/g, '').replaceAll('<!-- -->', '').replace(/<svg[^>]*class="kind-icons".*?<\/symbol><\/svg>|<span class="kind-icon".*?<\/span>/g, '');
