// The code a finding cites, in context (src/cite-context.mjs made it): each
// citation's block, grown to the declaration or comment it is in, with the
// cited lines marked, under a link that opens the file where the reader
// chose: their editor or GitHub. The choice ("Open in: Editor | GitHub") is
// one quiet control at the top of each item's code, kept in this browser for
// every page; until it is made, a touch screen (a phone) opens GitHub and
// anything else the editor. A citation without the chosen kind of link uses
// the other one, and one with neither is plain text.

import { useMemo } from 'react';
import useLocalStorageState from 'use-local-storage-state';
import { Code } from '../ui/Refs.jsx';
import { useMediaQuery } from './hooks.mjs';

const WHERE = [
  ['editor', 'Editor'],
  ['github', 'GitHub'],
];
const KEPT = { storageSync: true, serializer: { parse: String, stringify: String } };

// 'editor' or 'github': what the reader chose, else what suits the device
export function useOpenIn() {
  const coarse = useMediaQuery('(pointer: coarse)');
  const [kept, keep] = useLocalStorageState('review-open-in', KEPT);
  const where = kept === 'editor' || kept === 'github' ? kept : coarse ? 'github' : 'editor';
  return [where, keep];
}

function OpenIn({ where, choose, has }) {
  return (
    <span className="doc-open-in" role="radiogroup" aria-label="Open cited files in">
      <span aria-hidden="true">Open in:</span>
      {WHERE.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={String(v === where)} disabled={!has[v]} title={has[v] ? undefined : v === 'editor' ? 'None of these files is on this machine, or no editor link is set (editorUrl in the reviewer settings)' : 'No GitHub repository and commit are known for these files'} onClick={() => choose(v)}>
          {label}
        </button>
      ))}
    </span>
  );
}

function Cite({ cite, where }) {
  const lines = useMemo(() => cite.lines?.map((l, k) => {
    const n = cite.shown.from + k;
    return (cite.marks ?? [[cite.from, cite.to]]).some(([a, b]) => n >= a && n <= b) ? { ...l, mark: true } : l;
  }), [cite]);
  const url = (where === 'github' ? cite.github ?? cite.editor : cite.editor ?? cite.github) ?? null;
  const onGitHub = url != null && url === cite.github;
  const range = cite.shown.from !== cite.from || cite.shown.to !== cite.to ? `lines ${cite.shown.from}–${cite.shown.to} shown, the cited ones marked` : '';
  return (
    <div className="doc-cite">
      <div className="doc-cite-head">
        {url ? (
          <a href={url} {...(onGitHub ? { target: '_blank', rel: 'noreferrer' } : {})} title={onGitHub ? 'Open on GitHub' : 'Open in your editor'}>
            <code>{cite.cite}</code>
          </a>
        ) : (
          <code>{cite.cite}</code>
        )}
        {range && <span className="doc-cite-range">{range}</span>}
      </div>
      {lines ? (
        <pre className="wrap">
          <Code lines={lines} />
        </pre>
      ) : (
        <p className="doc-cite-gone">The file can't be read here.</p>
      )}
    </div>
  );
}

export function CitedCode({ cites }) {
  const [where, choose] = useOpenIn();
  const has = { editor: cites.some((c) => c.editor), github: cites.some((c) => c.github) };
  return (
    <div className="doc-cites">
      {(has.editor || has.github) && <OpenIn where={where} choose={choose} has={has} />}
      {cites.map((c, i) => (
        <Cite key={i} cite={c} where={where} />
      ))}
    </div>
  );
}
