// The answerer's side of "find where I decided this": the quote block and the routing.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { answerRules, claudeArgs, kindOf, proposalFlags, takeProposal } from '../src/wake-claude-code.mjs';

const ID = '0123456789abcdef';

test('a quote proposal is taken from the reply, and passed on as reply flags', () => {
  const r = takeProposal(`Found it in the planning chat.\n\n[[proposal ${ID}]]\ndate: 2026-12-02\nquote: no double\nbooking\n[[/proposal ${ID}]]`, ID);
  assert.equal(r.problem, null);
  assert.deepEqual(r.proposal, { date: '2026-12-02', quote: 'no double\nbooking' });
  assert.deepEqual(proposalFlags(r.proposal), ['--propose-quote', 'no double\nbooking', '--propose-date', '2026-12-02', '--drop-invalid-proposal']);
});

test('find-decision questions are told apart, and a new session may search the transcript', () => {
  assert.equal(kindOf(JSON.stringify({ id: 'q1', kind: 'find-decision', text: 'x' })), 'find-decision');
  assert.equal(kindOf(JSON.stringify({ id: 'q1', text: 'x' })), null);
  assert.equal(kindOf('not json'), null);
  assert.ok(answerRules('x').some((l) => /find-decision/.test(l)));
  const argv = claudeArgs({ claude: ['claude'], model: 'sonnet', question: '{}', replyCommand: 'node r.mjs', dir: '/plan', fresh: true, nonce: ID, transcript: '/home/u/.claude/projects/p/s.jsonl' });
  const prompt = argv[argv.indexOf('-p') + 1];
  assert.match(prompt, /transcript, which you may search, is \/home\/u\/\.claude\/projects\/p\/s\.jsonl/);
  assert.ok(argv.slice(argv.indexOf('--add-dir')).some((a) => a.split(path.sep).join('/') === '/home/u/.claude/projects/p'));
});
