#!/usr/bin/env node
// A skill's review-server.mjs, for the stub adapter: the package's command
// line, plus one command of the skill's own.
import { runCli } from '../src/review-server.mjs';
import adapter from './stub-adapter.mjs';

const commands = {
  count: {
    usage: 'count <notes folder> [--min n] [--loud]',
    valueFlags: ['min'],
    boolFlags: ['loud'],
    run({ rest, flags, usage }) {
      if (!rest[1]) {
        console.error(usage());
        return 2;
      }
      const n = adapter.load(rest[1]).model.notes.length;
      console.error(`${n} notes${flags.loud ? '!' : ''}`);
      return n >= Number(flags.min ?? 0) ? 0 : 1;
    },
  },
};

runCli(process.argv, { adapter, commands }).then((code) => {
  if (code !== null) process.exitCode = code;
});
