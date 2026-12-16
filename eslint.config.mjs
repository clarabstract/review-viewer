// What keeps the page plain React (npm run lint, and test/lint.test.mjs):
// what it shows comes from state, and nothing writes to the page or reads it
// back. Focus, scrolling and measuring go through refs, window events through
// an effect that cleans up or useSyncExternalStore. A line that has to do
// otherwise says why in the comment that lets it.
import reactHooks from 'eslint-plugin-react-hooks';

const REACT = 'the page is drawn from state';
const LOOKS = 'a ref, a spot (src/doc/spots.mjs) or the document has it';
const on = (names) => `MemberExpression:matches(${names.map((n) => `[property.name="${n}"], [property.value="${n}"]`).join(', ')})`;
// read or written as `el.name`, `el['name']` or `const { name } = el`
const ban = (names, message) => ({ selector: `${on(names)}, ObjectPattern > Property[key.name=/^(${names.join('|')})$/]`, message });
const LISTEN = 'CallExpression[callee.property.name="addEventListener"]';

export default [
  { ignores: ['src/build/'] },
  {
    files: ['src/{client,ui,doc,live}/**/*.{mjs,jsx}', 'src/document-data.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-properties': ['error',
        ...['getElementById', 'getElementsByClassName', 'getElementsByTagName', 'getElementsByName'].map((property) => ({ property, message: LOOKS })),
        ...['createElement', 'createElementNS', 'createTextNode', 'write'].map((property) => ({ object: 'document', property, message: REACT })),
      ],
      'no-restricted-syntax': ['error',
        ban(['querySelector', 'querySelectorAll', 'getAttribute', 'hasAttribute', 'dataset'], LOOKS),
        ban(['classList', 'setAttribute', 'removeAttribute', 'toggleAttribute', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'insertAdjacentElement', 'appendChild', 'insertBefore', 'replaceChildren', 'cssText', 'setProperty', 'removeProperty'], REACT),
        { selector: 'AssignmentExpression > MemberExpression.left[property.name=/^(className|style|textContent|innerText|hidden|tabIndex)$/]', message: REACT },
        { selector: 'AssignmentExpression > MemberExpression.left[object.property.name="style"]', message: REACT },
        { selector: 'CallExpression[callee.object.name="Object"][callee.property.name="assign"] > MemberExpression.arguments:first-child[property.name="style"]', message: REACT },
        { selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]', message: REACT },
        { selector: 'Property[key.name="dangerouslySetInnerHTML"]', message: REACT },
        { selector: 'NewExpression[callee.name="MutationObserver"]', message: LOOKS },
        { selector: `${LISTEN}:not([callee.object.name="window"])`, message: 'a handler in the JSX, or window in an effect that cleans up' },
      ],
    },
  },
];
