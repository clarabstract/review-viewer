// The @spec(...) annotations in code and in doc comments, which say what in a
// spec a piece of code is there for: @spec(orders:requirements.pay.once),
// @spec(partly: "..."), @spec(serves: ["...", "..."]). The page marks them,
// and links each reference that names an item on it.

// Quoted text may hold anything. Outside quotes no reference has the signs left
// out here, so one that is never closed doesn't run on into the code after it.
const ANNOTATION = /(?<![\w@])@spec\((?:"[^"]*"|[^()"=;{}<>])*\)/g;
const REFERENCE = /[^\s"'()[\]{},]+/g;

// Each annotation in `text`, in order: { from, to, refs: [{ from, to, dom }] },
// as offsets. `linkOf(name)`: { dom } of the item it names, or null.
export function annotationsIn(text, linkOf) {
  return [...text.matchAll(ANNOTATION)].map(({ 0: whole, index: from }) => {
    const open = '@spec('.length;
    const refs = [...whole.slice(open).matchAll(REFERENCE)].flatMap(({ 0: name, index }) => {
      const dom = linkOf(name)?.dom;
      return dom == null ? [] : [{ from: from + open + index, to: from + open + index + name.length, dom }];
    });
    return { from, to: from + whole.length, refs };
  });
}
