// The page's own rules (eslint.config.mjs): src/ keeps them, and they catch what they are there for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { ESLint } from 'eslint';

const cwd = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd });

test('lint: src/ has nothing to say', async () => {
  const results = await eslint.lintFiles(['src']);
  assert.ok(results.length > 40, 'the page\'s files are looked at');
  const found = results.flatMap((r) => r.messages.map((m) => `${path.relative(cwd, r.filePath)}:${m.line} ${m.message}`));
  assert.deepEqual(found, []);
});

const problems = async (code) => (await eslint.lintText(code, { filePath: path.join(cwd, 'src', 'ui', 'Sample.jsx') }))[0].messages;

test('lint: every module in the page\'s bundle is looked at', async () => {
  const { metafile } = await build({ entryPoints: [path.join(cwd, 'src/client/main.jsx')], absWorkingDir: cwd, bundle: true, write: false, metafile: true, jsx: 'automatic', format: 'iife', logLevel: 'silent' });
  const own = Object.keys(metafile.inputs).filter((f) => f.startsWith('src/'));
  assert.ok(own.length > 40);
  for (const f of own) assert.ok((await eslint.calculateConfigForFile(path.join(cwd, f)))?.rules?.['no-restricted-syntax'], f);
});

test('lint: the usual direct DOM work is refused', async () => {
  for (const code of [
    'document.querySelector(".a");',
    'const q = (el) => el.querySelectorAll("a");',
    'document.getElementById("a");',
    'document.createElement("p");',
    'const { createElement } = document;',
    'const f = (el) => el.classList.add("a");',
    'const f = (el) => { el.className = "a"; };',
    'const f = (el) => { el.innerHTML = "a"; };',
    'const f = (el) => el.insertAdjacentHTML("beforeend", "a");',
    'const f = (el) => el.setAttribute("a", "b");',
    'const f = (el) => el.removeAttribute("a");',
    'const f = (el) => el["dataset"].a;',
    'const f = (el) => { el.style.top = "1px"; };',
    'const f = (el) => el.style.setProperty("--a", "1px");',
    'const f = (el) => Object.assign(el.style, { top: 0 });',
    'const f = (el) => { el.textContent = "a"; };',
    'const a = <p dangerouslySetInnerHTML={{ __html: "a" }} />;',
    'document.addEventListener("click", () => {});',
    'const f = (el) => el.addEventListener("click", () => {});',
    'const f = (el) => { const { classList } = el; return classList; };',
    'const f = (el) => el[`querySelector`]("a");',
    'const f = (el) => el.append("a");',
    'const f = (el) => el.prepend("a");',
    'const f = (el) => el.before("a");',
    'const f = (el) => el.remove();',
    'const f = (el) => el.removeChild(el.lastChild);',
    'const f = (el) => el.replaceChild(a, b);',
    'const f = (el) => el.replaceWith("a");',
    'const f = (el) => el.insertAdjacentText("beforeend", "a");',
    'const f = (el) => el.setAttributeNS(null, "a", "b");',
    'const f = (el) => { el["className"] = "a"; };',
    'const f = (el) => { el.value = "a"; };',
    'const f = (el) => { el.open = true; };',
    'const f = (el) => { el.onclick = null; };',
    'document.onkeydown = null;',
    'document.title = "a";',
    'const f = (el) => { const s = el.style; s.top = "1px"; };',
    'const f = (el) => Object.assign(el, { className: "a" });',
    'const d = document;',
    'window.document.createElement("p");',
    'const f = (el) => el.ownerDocument.body;',
    'document["addEventListener"]("click", () => {});',
    'new MutationObserver(() => {});',
    'new window.MutationObserver(() => {});',
  ]) assert.notDeepEqual(await problems(code), [], code);
});

test('lint: JSX that shuts out a keyboard or a screen reader is refused', async () => {
  for (const code of [
    'const a = <img src="a.png" />;',
    'const a = <div onClick={() => {}} />;',
  ]) assert.notDeepEqual(await problems(code), [], code);
});

test('lint: focus, scrolling, measuring and window events are let through', async () => {
  for (const code of [
    'const f = (el) => el.focus({ preventScroll: true });',
    'const f = (el) => { el.scrollIntoView(); window.scrollTo(0, 1); };',
    'const f = (el) => el.getBoundingClientRect().top;',
    'window.addEventListener("popstate", () => {});',
    'const m = new Map(); m.set(1, 2); m.delete(1); new Set().add(1);',
    'new URLSearchParams().append("a", "b");',
    'const f = (row) => row.before;',
    'const a = <p className="a" style={{ top: 1 }} />;',
  ]) assert.deepEqual(await problems(code), [], code);
});
