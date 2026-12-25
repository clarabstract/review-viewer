// What keeps the page plain React (npm run lint, and test/lint.test.mjs):
// what it shows comes from state, and nothing writes to the page. Focus,
// scrolling and measuring go through refs, window events through an effect
// that cleans up or useSyncExternalStore. A line that has to do otherwise
// says why in the comment that lets it. The rules go by name: they catch the
// usual ways to reach into the page, not every one.
//
// And the recommended accessibility rules for the JSX. The fork: the
// original (eslint-plugin-jsx-a11y) doesn't declare ESLint 10.
import a11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';

const REACT = 'the page is drawn from state';
const LOOKS = 'a ref, a spot (src/doc/spots.mjs) or the document has it';
const named = (names) => `/^(${names.join('|')})$/`;
// `el.name`, `el['name']` or el[`name`]
const on = (names, at = '') => `MemberExpression${at}:matches([computed=false][property.name=${named(names)}], [property.value=${named(names)}], [property.quasis.0.value.raw=${named(names)}])`;
// the same, or `const { name } = el`
const ban = (names, message) => ({ selector: `${on(names)}, ObjectPattern > Property[key.name=${named(names)}]`, message });
const call = (names, args = '') => ({ selector: `CallExpression${args} > ${on(names, '.callee')}`, message: REACT });
const WRITTEN = ['className', 'textContent', 'innerText', 'nodeValue', 'hidden', 'tabIndex', 'title', 'id', 'value', 'checked', 'selected', 'disabled', 'open', 'href', 'src', 'adoptedStyleSheets', 'on[a-z]+'];
const PAGE = /^(window|self|globalThis)$/;
const LISTENS = on(['addEventListener'], '.callee');

export default [
  { ignores: ['src/build/'] },
  {
    // the page's own folders, and what else is in its bundle (test/lint.test.mjs checks that none is missing)
    files: ['src/{client,ui,doc,live}/**/*.{js,mjs,jsx}', 'src/{document-data,select-review,map-layout,decision-layout,diagrams}.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks, ...a11y.configs.recommended.plugins },
    rules: {
      ...a11y.configs.recommended.rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-properties': ['error',
        ...['getElementById', 'getElementsByClassName', 'getElementsByTagName', 'getElementsByName'].map((property) => ({ property, message: LOOKS })),
        ...['createElement', 'createElementNS', 'createTextNode', 'write'].map((property) => ({ object: 'document', property, message: REACT })),
      ],
      'no-restricted-syntax': ['error',
        ban(['querySelector', 'querySelectorAll', 'getAttribute', 'hasAttribute', 'dataset', 'ownerDocument'], LOOKS),
        ban(['classList', 'setAttribute', 'removeAttribute', 'toggleAttribute', 'setAttributeNS', 'removeAttributeNS', 'setAttributeNode', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'insertAdjacentElement', 'insertAdjacentText', 'appendChild', 'removeChild', 'replaceChild', 'insertBefore', 'replaceChildren', 'replaceWith', 'cssText', 'setProperty', 'removeProperty', 'execCommand'], REACT),
        // by how they are called: a URLSearchParams appends a name and a value, and data has a `before`
        call(['prepend', 'before', 'after']),
        call(['append'], '[arguments.length=1]'),
        call(['remove'], '[arguments.length=0]'),
        { selector: `AssignmentExpression > ${on(WRITTEN, '.left')}`, message: REACT },
        { selector: 'MemberExpression[property.name="style"]', message: REACT },
        { selector: 'CallExpression[callee.object.name="Object"][callee.property.name="assign"] > ObjectExpression > Property[key.name=/^(className|textContent|innerHTML|style|hidden|tabIndex)$/]', message: REACT },
        { selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]', message: REACT },
        { selector: 'Property[key.name="dangerouslySetInnerHTML"]', message: REACT },
        { selector: 'Identifier[name="MutationObserver"]', message: LOOKS },
        { selector: `MemberExpression[object.name=${PAGE}][property.name="document"], VariableDeclarator[init.name="document"][id.type="Identifier"]`, message: 'document, by its name, so that the rules see it' },
        { selector: `CallExpression:not([callee.object.name="window"]) > ${LISTENS}, ObjectPattern > Property[key.name="addEventListener"]`, message: 'a handler in the JSX, or window in an effect that cleans up' },
      ],
    },
  },
];
