// A second process for file-update.test.mjs: node file-update-worker.mjs <mode> <file> <id> <count>
//   count    adds 1 to a JSON counter and its id to a list, <count> times, through updateFile
//   answers  adds <count> answers (note: <id>-<i>) through updateAnswers (<file> is the review folder)
//   write    replaces <file> with 1 MB of one letter, then another, forever, through writeFileAtomically
import { updateFile, writeFileAtomically } from '../src/file-update.mjs';
import { updateAnswers } from '../src/review-files.mjs';

const [mode, file, id, count] = process.argv.slice(2);
if (mode === 'count') {
  for (let i = 0; i < Number(count); i++) {
    updateFile(file, (text) => {
      const s = text ? JSON.parse(text) : { n: 0, by: [] };
      return JSON.stringify({ n: s.n + 1, by: [...s.by, `${id}-${i}`] });
    });
  }
} else if (mode === 'answers') {
  for (let i = 0; i < Number(count); i++) updateAnswers(file, (list) => [...list, { note: `${id}-${i}`, verdict: 'accept' }]);
} else if (mode === 'write') {
  process.stdout.write('ready\n');
  for (let i = 0; ; i++) writeFileAtomically(file, (i % 2 ? 'a' : 'b').repeat(1 << 20));
}
