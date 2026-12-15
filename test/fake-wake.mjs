// A stand-in wake command for the tests.
//   node fake-wake.mjs <mode> <delay ms> <log file>
// Appends "<id> <stdin matches env>" to the log file, waits, then:
//   reply    runs the reply command with a reply
//   fail     writes to stderr and exits 3
//   noreply  exits 0 without replying
//   hang     never exits on its own
//   holdfail starts a process that holds questions.yaml's lock for a while and then adds a
//            question q99 to it, and exits 3 once that process has the lock
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFileSync } from 'node:fs';
import { splitCommandLine } from '../src/review-wake.mjs';

const [mode, delay, log] = process.argv.slice(2);
if (!log) process.exit(0);
let stdin = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (stdin += c));
process.stdin.on('end', () => {
  const env = process.env;
  const same = stdin === env.REVIEW_QUESTION && JSON.parse(stdin).id === env.REVIEW_QUESTION_ID && process.cwd() === env.REVIEW_SOLUTION_DIR;
  appendFileSync(log, `${env.REVIEW_QUESTION_ID} ${same}\n`);
  setTimeout(() => {
    if (mode === 'reply') {
      const [cmd, ...args] = splitCommandLine(env.REVIEW_REPLY_COMMAND);
      const r = spawnSync(cmd === 'node' ? process.execPath : cmd, [...args, '--text', `Answer to ${env.REVIEW_QUESTION_ID}.`]);
      appendFileSync(log, `${env.REVIEW_QUESTION_ID} end\n`);
      process.exit(r.status);
    }
    if (mode === 'fail') {
      for (let i = 1; i <= 30; i++) process.stderr.write(`trace line ${i}\n`);
      process.stderr.write('SECRET-DETAIL: the session was not found\n');
      process.exit(3);
    }
    if (mode === 'noreply') process.exit(0);
    if (mode === 'hang') setInterval(() => {}, 1000);
    if (mode === 'holdfail') {
      const worker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'file-update-worker.mjs');
      const q = '  - id: q99\\n    on: doc\\n    text: Asked meanwhile.\\n    asked: 2026-12-14T00:00:00.000Z\\n    status: open';
      const holder = spawn(process.execPath, [worker, 'hold', path.join(env.REVIEW_SOLUTION_DIR, 'review', 'questions.yaml'), q, '800'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
      holder.stdout.once('data', () => process.exit(3));
      holder.unref();
    }
  }, Number(delay));
});
