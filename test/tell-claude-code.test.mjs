// Telling a session through a headless claude: a stand-in for claude here.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { canTell, linkTo, sentIn, sessionOf, tellSession } from '../src/tell-claude-code.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-tell-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const WHO = { pid: 1, address: 'session_0123456789abcdef' };
const result = (text, more = {}) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: text, ...more }] } });
function fake(lines, code = 0) {
  const file = path.join(dir, `fake-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(file, `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(`${file}.json`)}, JSON.stringify({ args: process.argv.slice(2), env: process.env }));
process.stdout.write(${JSON.stringify(lines.join('\n'))});
process.exitCode = ${code};`);
  return { claude: [process.execPath, file], seen: () => JSON.parse(readFileSync(`${file}.json`, 'utf8')) };
}

test('sent only when the tool says so, whatever the model says', async () => {
  assert.equal(sentIn(result('{"success":true}')), true);
  assert.equal(sentIn(result([{ type: 'text', text: '{"success":true}' }])), true);
  assert.equal(sentIn(result('{"success":false}')), false);
  assert.equal(sentIn(result('{"success":true}', { is_error: true })), false);
  assert.equal(sentIn(JSON.stringify({ message: { content: [{ type: 'text', text: '{"success":true}' }] } })), false);
  const good = fake([result('{"success":true}')]);
  assert.equal(await tellSession(WHO, 'Hello', { claude: good.claude, env: { ...process.env, CLAUDECODE: '1', CLAUDE_PID: '7', CLAUDE_CODE_SESSION_ID: 'x' } }), null);
  const { args, env } = good.seen();
  assert.match(args[args.indexOf('-p') + 1], /\{"to":"session_0123456789abcdef","message":"Hello"\}/);
  assert.equal(args[args.indexOf('--tools') + 1], 'SendMessage');
  assert.deepEqual(Object.keys(env).filter((k) => /^CLAUDE(CODE|_PID|_CODE_SESSION_ID)$/.test(k)), []);
  assert.match(await tellSession(WHO, 'x', { claude: fake([], 1).claude }), /without sending/);
  const hangs = fake([result('{"success":true}')]);
  writeFileSync(hangs.claude[1], `${readFileSync(hangs.claude[1], 'utf8')}\nsetInterval(() => {}, 1000);`);
  assert.equal(await tellSession(WHO, 'x', { claude: hangs.claude, timeoutMs: 3000 }), null, 'sent, then hung');
  assert.match(await tellSession(WHO, 'x', { claude: ['no-such-command-here'] }), /can't be run/);
  assert.match(await tellSession({ pid: 1, address: null }, 'x'), /no Remote Control/);
});

test('an address that is not one is never used', () => {
  for (const address of [null, undefined, 'x', 'session_abc" --evil', 'https://claude.ai']) {
    assert.equal(canTell({ address }), false);
    assert.equal(linkTo({ address }), null);
  }
  assert.equal(sessionOf({}), null);
  assert.deepEqual(sessionOf({ CLAUDE_PID: '12', CLAUDE_CONFIG_DIR: dir }), { pid: 12, started: null, address: null });
});
