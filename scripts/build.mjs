// Builds the React parts of the pages with esbuild:
//   src/build/doc-page.mjs   the ReviewDoc page's components (src/doc), for the server (React stays an import)
//   src/build/error-page.mjs the page served when the review can't be drawn (src/doc/ErrorPage.jsx), for the server
//   src/build/client.js      the browser bundle (src/client/main.jsx), React included, inlined into every page once
//   src/build/ui.mjs         the browser parts (src/ui/index.mjs) as a module, React an import, for tests
//   src/build/hub-page.mjs   the shared server's index page (src/client/hub/ReviewList.jsx), for the server
//   src/build/hub.js         the index page's browser bundle (src/client/hub/main.jsx), React and Apollo included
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

const common = { bundle: true, write: false, jsx: 'automatic', charset: 'utf8', legalComments: 'none', logLevel: 'silent', banner: { js: BANNER } };

// The browser bundle. `dev`: with React's and Apollo's development checks,
// which say what the production build keeps quiet about, such as markup that
// differs from the server's (test-browser/ runs the pages with it).
export async function clientText({ dev = false, entry = path.join(ROOT, 'src', 'client', 'main.jsx') } = {}) {
  const built = await build({
    ...common,
    entryPoints: [entry],
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: !dev,
    define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
    ...(dev ? { conditions: ['development'] } : {}),
  });
  // inlined in a <script> element: nothing in it may close the element
  return built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}

export async function outputs() {
  const page = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'doc', 'App.jsx')], format: 'esm', platform: 'node', packages: 'external' });
  const errorPage = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'doc', 'ErrorPage.jsx')], format: 'esm', platform: 'node', packages: 'external' });
  const ui = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'ui', 'index.mjs')], format: 'esm', platform: 'browser', target: 'es2020', packages: 'external' });
  const hubPage = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'client', 'hub', 'ReviewList.jsx')], format: 'esm', platform: 'node', packages: 'external' });
  return { 'doc-page.mjs': page.outputFiles[0].text, 'error-page.mjs': errorPage.outputFiles[0].text, 'client.js': await clientText(), 'ui.mjs': ui.outputFiles[0].text, 'hub-page.mjs': hubPage.outputFiles[0].text, 'hub.js': await clientText({ entry: path.join(ROOT, 'src', 'client', 'hub', 'main.jsx') }) };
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
