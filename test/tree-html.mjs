// The markup a reply's tree (src/markdown.mjs) is drawn as, with no page around it.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Markdown } from '../src/build/ui.mjs';

export const treeHtml = (tree) => renderToStaticMarkup(createElement(Markdown, { tree })).replace(/^<div>|<\/div>$/g, '');
