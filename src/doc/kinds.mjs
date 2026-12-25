// What kind of thing something on the page is: { icon, words }, the name of
// its icon (icons.jsx) and how a reader would say it. From the document
// alone, so a link can say what it goes to.

// kinds whose name doesn't say it
const WORDS = {
  mobile: 'mobile app',
  provisional: 'provisional choice',
  argument: 'argument or option',
  variable: 'environment variable',
  'page-part': 'part of the page',
};
const wordsOf = (kind) => (Object.hasOwn(WORDS, kind) ? WORDS[kind] : kind.replace(/-/g, ' '));

// An item, by `kindSlug` and `tags` (document-data.mjs). A component is the
// sort its icon says it is (a service, a script), and a note's tag says what sort of note.
function kindOfItem({ kindSlug, tags }) {
  const tag = (tags ?? []).find((t) => t.icon);
  if (kindSlug === 'component') return tag ? { icon: tag.icon, words: `${wordsOf(tag.icon)} component` } : { icon: 'component', words: 'component' };
  if (kindSlug === 'note' && tag?.icon === 'note' && tag.text && !/note/i.test(tag.text)) return { icon: 'note', words: `${tag.text.toLowerCase()} note` };
  // an operation's link says which it is, as its card does
  if (kindSlug === 'operation' && (tag?.icon === 'query' || tag?.icon === 'command')) return { icon: tag.icon, words: tag.icon };
  return { icon: kindSlug, words: wordsOf(kindSlug) };
}

// `what`: what has an element id on the page (placesOf in document-data.mjs)
export function kindOf(what) {
  if (what.item) return kindOfItem(what.item);
  if (what.block) return what.block.block === 'diagram' ? { icon: 'diagram', words: 'diagram' } : { icon: 'page-part', words: WORDS['page-part'] };
  return { icon: 'section', words: 'section' };
}

// An item that is no longer on the page: a comparison's `gone` row, whose key starts with its kind.
export function kindOfGone({ key, kind, was }) {
  const kindSlug = was?.kindSlug ?? kind ?? (/^([a-z][a-z-]*):/.exec(key ?? '')?.[1] || 'item');
  return kindOfItem({ kindSlug, tags: was?.tags });
}
