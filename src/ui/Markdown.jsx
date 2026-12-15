// A reply or an outcome: the tree the server makes of its Markdown
// (src/markdown.mjs), drawn as elements. Its links to things on the page are
// the page's own (ItemLink.jsx), and so are the commits named in it (Refs.jsx).

import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { memo } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { ItemLink } from '../doc/ItemLink.jsx';
import { Refs } from './Refs.jsx';

function Link({ href = '', children }) {
  if (href.startsWith('#')) return <ItemLink to={href.slice(1)}>{children}</ItemLink>;
  // the server lets no other address through
  return /^https?:/i.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : children;
}
const components = { a: Link, 'named-commits': ({ control = false, children }) => <Refs text={children} control={Boolean(control)} /> };

export const Markdown = memo(function Markdown({ tree, className }) {
  return <div className={className}>{tree && toJsxRuntime(tree, { Fragment, jsx, jsxs, components })}</div>;
});
