// updateFile (file-update.mjs): concurrent writers in separate processes lose
// no update, a lock left by a process that died is taken over, a lock held too
// long is refused with a clear error, and a write never leaves half a file.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { FileLockError, updateFile, withFileLock, writeFileAtomically } from '../src/file-update.mjs';
import { readAnswers } from '../src/review-files.mjs';

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'file-update-worker.mjs');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const tempDir = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'review-viewer-file-update-'));
  temps.push(d);
  return d;
};

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker exited ${code}: ${err}`))));
  });
}

test('two processes updating one file at once lose no update', async () => {
  const file = path.join(tempDir(), 'review', 'counter.json');
  const N = 300;
  await Promise.all([run(['count', file, 'a', String(N)]), run(['count', file, 'b', String(N)])]);
  const s = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(s.n, 2 * N);
  assert.equal(new Set(s.by).size, 2 * N);
  assert.deepEqual(readdirSync(path.dirname(file)), ['counter.json'], 'no lock or temporary file is left');
});

test('two processes adding answers at once lose none', async () => {
  const reviewDir = path.join(tempDir(), 'review');
  const N = 100;
  await Promise.all([run(['answers', reviewDir, 'a', String(N)]), run(['answers', reviewDir, 'b', String(N)])]);
  assert.equal(new Set(readAnswers(reviewDir).map((e) => e.note)).size, 2 * N);
});

test('a lock left by a process that stopped is taken over', () => {
  const file = path.join(tempDir(), 'x.txt');
  writeFileSync(file, 'before');
  mkdirSync(`${file}.lock`);
  const old = new Date(Date.now() - 60_000);
  utimesSync(`${file}.lock`, old, old);
  const t = Date.now();
  assert.equal(updateFile(file, (text) => `${text} after`), 'before after');
  assert.ok(Date.now() - t < 5000, 'without waiting for the timeout');
  assert.equal(readFileSync(file, 'utf8'), 'before after');
  assert.equal(existsSync(`${file}.lock`), false);
});

test('a lock held past the timeout is refused with a clear error, and nothing is written', () => {
  const file = path.join(tempDir(), 'x.txt');
  writeFileSync(file, 'before');
  mkdirSync(`${file}.lock`); // fresh: another process is writing
  assert.throws(() => updateFile(file, () => 'after', { timeout: 300 }), (e) => {
    assert.ok(e instanceof FileLockError);
    assert.equal(e.code, 'ELOCKTIMEOUT');
    assert.match(e.message, /being written by another process.*nothing was written/);
    return true;
  });
  assert.equal(readFileSync(file, 'utf8'), 'before');
});

test('a change that throws writes nothing and frees the lock', () => {
  const file = path.join(tempDir(), 'x.txt');
  writeFileSync(file, 'before');
  assert.throws(() => updateFile(file, () => { throw new Error('no'); }), /no/);
  assert.equal(readFileSync(file, 'utf8'), 'before');
  assert.equal(withFileLock(file, () => 'free', { timeout: 300 }), 'free');
  assert.equal(updateFile(file, () => undefined), 'before', 'undefined leaves the file as it is');
});

test('a reader never sees half a file, even when the writer is killed mid-write', async () => {
  const file = path.join(tempDir(), 'big.txt');
  writeFileAtomically(file, 'a'.repeat(1 << 20));
  const child = spawn(process.execPath, [WORKER, 'write', file, 'w', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const until = Date.now() + 1500;
  let reads = 0;
  while (Date.now() < until) {
    const text = readFileSync(file, 'utf8');
    assert.equal(text.length, 1 << 20);
    assert.ok(text === 'a'.repeat(1 << 20) || text === 'b'.repeat(1 << 20), 'all of one write');
    reads++;
    if (reads % 20 === 0) await new Promise((r) => setImmediate(r));
  }
  child.kill('SIGKILL');
  await new Promise((resolve) => child.on('exit', resolve));
  const text = readFileSync(file, 'utf8');
  assert.ok(text === 'a'.repeat(1 << 20) || text === 'b'.repeat(1 << 20), 'whole after the kill');
  assert.ok(reads > 10);
});

test('saving a profile checks its hash under the lock, so a change made while the lock is held is refused, not lost', async () => {
  const { readProfile, writeProfile } = await import('../src/reviewer.mjs');
  const root = tempDir();
  mkdirSync(path.join(root, 'ann'), { recursive: true });
  writeFileSync(path.join(root, 'ann', 'profile.md'), '# Ann\n');
  const { hash } = readProfile(root, 'ann');
  const holder = spawn(process.execPath, [WORKER, 'hold', path.join(root, 'ann', 'profile.md'), 'Added by the agent.', '600'], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve) => holder.stdout.once('data', resolve));
  assert.throws(() => writeProfile(root, 'ann', '# Ann, edited on the page\n', hash), (e) => e.conflict === true);
  await new Promise((resolve) => (holder.exitCode !== null ? resolve() : holder.once('exit', resolve)));
  assert.equal(readFileSync(path.join(root, 'ann', 'profile.md'), 'utf8'), '# Ann\nAdded by the agent.\n');
  // with the hash as it now stands, the save goes through
  const now = readProfile(root, 'ann');
  assert.equal(writeProfile(root, 'ann', '# Ann\r\nEdited.\n', now.hash).text, '# Ann\nEdited.\n');
});
