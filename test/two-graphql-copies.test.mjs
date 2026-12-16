// A skill may have another copy of graphql than the viewer does, and Yoga then
// checks errors against a class the viewer's aren't of. The review's refusals
// must still reach the page in their own words (refusalOf in command-error.mjs).
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const temp = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-graphql-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const installed = path.dirname(createRequire(import.meta.url).resolve('graphql'));
const copy = path.join(temp, 'node_modules/graphql');
cpSync(installed, copy, { recursive: true });
const from = pathToFileURL(path.join(temp, 'index.mjs')).href;
registerHooks({
  resolve: (name, context, next) => next(name, name === 'graphql' && context.parentURL?.endsWith('/src/review-graphql.mjs') ? { ...context, parentURL: from } : context),
});

const { startServer } = await import('../src/review-server.mjs');
const { GraphQLError } = await import('graphql');
const { query } = await import('./gql.mjs');
const { default: adapter } = await import('./stub-adapter.mjs');

test('a refusal says why with a second copy of graphql loaded; an unexpected error is still masked', async () => {
  assert.notEqual((await import(pathToFileURL(path.join(copy, 'index.mjs')).href).catch(() => ({}))).GraphQLError, GraphQLError, 'there are two copies');
  const dir = path.join(temp, 'plan');
  cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture'), dir, { recursive: true });
  const logged = [];
  const s = await startServer(dir, { adapter, out: () => {}, log: (l) => logged.push(l), watchFiles: false });
  try {
    const refused = async (doc, code, says) => {
      const { errors } = await query(s, doc);
      assert.match(errors[0].message, says);
      assert.equal(errors[0].extensions.code, code);
    };
    await refused('mutation { answer(input: { target: "nowhere" }) { target } }', 'BAD_INPUT', /is not a target/);
    await refused('mutation { answer(input: { target: "note:gone", verdict: "accept" }) { target } }', 'BAD_INPUT', /gone/);
    await refused('{ changes(source: "", page: "old") }', 'CONFLICT', /Reload to compare/);
    assert.deepEqual(logged.filter((l) => /GraphQL request failed/.test(l)), []);
  } finally {
    await s.close();
  }
});
