// The page's own rules (eslint.config.mjs): src/ keeps them, and they catch what they are there for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('lint: direct DOM work is refused, through a helper or not', async () => {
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
  ]) assert.notDeepEqual(await problems(code), [], code);
});

test('lint: focus, scrolling, measuring and window events are let through', async () => {
  for (const code of [
    'const f = (el) => el.focus({ preventScroll: true });',
    'const f = (el) => { el.scrollIntoView(); window.scrollTo(0, 1); };',
    'const f = (el) => el.getBoundingClientRect().top;',
    'window.addEventListener("popstate", () => {});',
    'const a = <p className="a" style={{ top: 1 }} />;',
  ]) assert.deepEqual(await problems(code), [], code);
});
