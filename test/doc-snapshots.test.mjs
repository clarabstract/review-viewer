// The pages drawn from the ReviewDoc fixtures (test/fixture/docs: this
// package's own, and two documents spec-component's adapter builds from its
// example service) stay byte for byte what test/snapshots holds, so an
// addition to the document model can't change an existing page's markup or
// targets. The inlined browser bundle and the style sheet are left out (new
// rules for new markup are additions). UPDATE_SNAPSHOTS=1 writes them afresh.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import test from 'node:test';
import { docTargets, renderDoc } from '../src/review-doc.mjs';

const FIXTURES = new URL('./fixture/docs/', import.meta.url);
const SNAPSHOTS = new URL('./snapshots/', import.meta.url);

const pageOf = (doc) => renderDoc(doc, { bundle: '/* bundle */' }).replace(/<style>[\s\S]*?<\/style>/, '<style>/* style */</style>');
// the targets as the server sees them, without resolve()
const targetsOf = (doc) => JSON.stringify(docTargets(doc), null, 1) + '\n';

for (const file of readdirSync(FIXTURES).filter((f) => f.endsWith('.json')).sort()) {
  const name = file.replace(/\.json$/, '');
  test(`snapshot: ${name}`, () => {
    const doc = JSON.parse(readFileSync(new URL(file, FIXTURES), 'utf8'));
    const got = { html: pageOf(doc), targets: targetsOf(doc) };
    for (const [ext, text] of Object.entries(got)) {
      const at = new URL(`${name}.${ext === 'html' ? 'html' : 'targets.json'}`, SNAPSHOTS);
      if (process.env.UPDATE_SNAPSHOTS || !existsSync(at)) {
        mkdirSync(SNAPSHOTS, { recursive: true });
        writeFileSync(at, text);
        continue;
      }
      assert.equal(text, readFileSync(at, 'utf8').replace(/\r\n/g, '\n'), `${name} ${ext} changed`);
    }
  });
}
