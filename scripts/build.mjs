// Builds the React parts of the pages with esbuild:
//   src/build/doc-page.mjs   the ReviewDoc page's components (src/doc), for the server (React stays an import)
//   src/build/client.js      the browser bundle (src/client/main.jsx), React included, inlined into every page once
//   src/build/ui.mjs         the browser parts (src/ui/index.mjs) as a module, React an import, for tests
// The built files are committed, because skills install this package from
// git without building it. `node scripts/build.mjs --check` fails when they
// are out of date with the sources.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = (f) => path.join(ROOT, 'src', 'build', f);
const BANNER = '// Built by scripts/build.mjs (npm run build). Do not edit.';

// esbuild leaves strings as they are, so the spaces that mean nothing in the
// GraphQL documents, and "; " at the end of each rule of the controls' CSS,
// go here. Neither has a string of its own with braces in it. The rest of a
// rule stays as written: the skills' tests look for it.
const shortText = {
  name: 'short-text',
  setup(b) {
    const load = (filter, shorten) => b.onLoad({ filter }, ({ path: file }) => ({ contents: shorten(readFileSync(file, 'utf8')), loader: 'js' }));
    load(/[\\/]src[\\/]client[\\/]documents\.mjs$/, (js) => js.replace(/\/\* GraphQL \*\/ `[^`]*`/g, (t) => t.replace(/\s+/g, ' ').replace(/ ?([{}():,]) ?/g, '$1')));
    load(/[\\/]src[\\/]ui[\\/]css\.mjs$/, (js) => js.replace(/^ +'.*',?(?= *(?:\/\/.*)?$)/gm, (line) => line.replace(/;? \}/g, '}')));
  },
};

export async function outputs() {
  const common = { bundle: true, write: false, jsx: 'automatic', charset: 'utf8', legalComments: 'none', logLevel: 'silent', banner: { js: BANNER } };
  const page = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'doc', 'Page.jsx')], format: 'esm', platform: 'node', packages: 'external' });
  const ui = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'ui', 'index.mjs')], format: 'esm', platform: 'browser', target: 'es2020', packages: 'external' });
  const client = await build({
    ...common,
    entryPoints: [path.join(ROOT, 'src', 'client', 'main.jsx')],
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    plugins: [shortText],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  // inlined in a <script> element: nothing in it may close the element
  return { 'doc-page.mjs': page.outputFiles[0].text, 'client.js': client.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), 'ui.mjs': ui.outputFiles[0].text };
}

export async function stale() {
  const files = await outputs();
  return Object.keys(files).filter((f) => {
    try {
      return readFileSync(out(f), 'utf8') !== files[f];
    } catch {
      return true;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--check')) {
    const s = await stale();
    if (s.length) {
      console.error(`Out of date: ${s.map((f) => `src/build/${f}`).join(', ')}. Run npm run build.`);
      process.exitCode = 1;
    }
  } else {
    const files = await outputs();
    mkdirSync(path.dirname(out('x')), { recursive: true });
    for (const [f, text] of Object.entries(files)) writeFileSync(out(f), text);
    console.error(`Built ${Object.entries(files).map(([f, t]) => `src/build/${f} (${Math.round(t.length / 1024)} KB)`).join(', ')}`);
  }
}
