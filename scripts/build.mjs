// Builds the React parts of the ReviewDoc page (src/doc/*.jsx) with esbuild:
//   src/build/doc-page.mjs   the page's components, for the server (React stays an import)
//   src/build/doc-client.js  the browser bundle, React included, inlined into the page
// The built files are committed, because skills install this package from
// git without building it. `node scripts/build.mjs --check` fails when they
// are out of date with the sources.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = (f) => path.join(ROOT, 'src', 'build', f);
const BANNER = '// Built from src/doc by scripts/build.mjs (npm run build). Do not edit.';

export async function outputs() {
  const common = { bundle: true, write: false, jsx: 'automatic', charset: 'utf8', legalComments: 'none', logLevel: 'silent', banner: { js: BANNER } };
  const page = await build({ ...common, entryPoints: [path.join(ROOT, 'src', 'doc', 'Page.jsx')], format: 'esm', platform: 'node', packages: 'external' });
  const client = await build({
    ...common,
    entryPoints: [path.join(ROOT, 'src', 'doc', 'client.jsx')],
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  // inlined in a <script> element: nothing in it may close the element
  return { 'doc-page.mjs': page.outputFiles[0].text, 'doc-client.js': client.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') };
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
