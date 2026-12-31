// The shared server's index page: one card per review, with what kind it is,
// its title, its status, how much is left to decide, open questions, and when
// its files last changed; the folder is in a details line (and the card's
// tooltip). The server draws it (src/review-hub.mjs, through
// src/build/hub-page.mjs), and the browser takes it over (main.jsx) and keeps
// it up to date from the hub's GraphQL API (src/hub-graphql.mjs).
//
// The status is the document's: Draft until the agent renames the draft
// files, while "left to decide" follows the reviewer's clicks. So a review
// can be all decided and still Draft, for as long as the agent takes to act
// on the answers; the chip says so instead of looking stuck.
//
// What is listed first, and how it is grouped, is the reader's choice
// (listing.mjs), kept in this browser.
import { BadgeCheck, Package, PencilLine, Server, Workflow } from 'lucide-react';
import useLocalStorageState from 'use-local-storage-state';
import { VIEWS, viewOf } from './listing.mjs';

const ICON = { size: 15, 'aria-hidden': 'true', focusable: 'false' };
const KindIcon = ({ kind }) => {
  const C = /library/i.test(kind) ? Package : /service/i.test(kind) ? Server : Workflow;
  return <C {...ICON} />;
};

// the status chip's words, and its tooltip
export function statusOf(card) {
  const s = card.status;
  if (!s) return null;
  if (!s.draft) return { text: s.text, draft: false, title: 'The agent has approved the files' };
  if (card.left === 0) return { text: `${s.text}, with the agent`, draft: true, title: 'Nothing here waits for you. The files stay drafts until the agent has acted on the answers and approved them.' };
  return { text: s.text, draft: true, title: 'Drafts: there is still something to decide' };
}

function Card({ card }) {
  const kind = card.kind ?? '';
  const status = statusOf(card);
  const { left, open } = card;
  return (
    <div className="card" title={card.dir ?? ''}>
      <a className="card-link" href={`/${encodeURIComponent(card.name)}/`}>
        <span className="kind">
          <KindIcon kind={kind} />
          {kind}
        </span>
        <span className="title">{card.title}</span>
      </a>
      <span className="chips">
        {status && (
          <span className={status.draft ? 'chip draft' : 'chip'} title={status.title}>
            {status.draft ? <PencilLine {...ICON} /> : <BadgeCheck {...ICON} />}
            {status.text}
          </span>
        )}
        {left != null && <span className={left ? 'chip left' : 'chip'}>{left ? `${left} left to decide` : 'All decided'}</span>}
        {open > 0 && <span className="chip">{`${open} open question${open === 1 ? '' : 's'}`}</span>}
      </span>
      <span className="meta">
        {card.updated ? `Updated ${card.updated}` : ''}
        <span className="dir">{card.dir ?? ''}</span>
      </span>
    </div>
  );
}

const Cards = ({ cards, className }) => (
  <ul className={className}>
    {cards.map((c) => (
      <li key={c.name}>
        <Card card={c} />
      </li>
    ))}
  </ul>
);

// a solution's own card, with those of its components indented under it
function Whole({ group }) {
  return (
    <section aria-label={group.title}>
      <h2>{group.title}</h2>
      {group.whole && <Card card={group.whole} />}
      {group.cards.length > 0 && <Cards cards={group.cards} className="parts" />}
    </section>
  );
}

function Group({ group }) {
  if ('whole' in group) return <Whole group={group} />;
  if (!group.title) return <Cards cards={group.cards} />;
  return (
    <section aria-label={group.title}>
      <h2>{group.title}</h2>
      <Cards cards={group.cards} />
    </section>
  );
}

function Views({ view, choose }) {
  return (
    <fieldset className="views">
      <legend>List by</legend>
      {VIEWS.map((v) => (
        <label key={v.key} className="view">
          <input type="radio" name="view" value={v.key} checked={v === view} onChange={() => choose(v.key)} />
          {v.label}
        </label>
      ))}
    </fieldset>
  );
}

// `live`: what the page knows of its connection to the server, said only when it is lost
export function ReviewList({ cards, live = null }) {
  const [kept, keep] = useLocalStorageState('review-index-view', { defaultValue: VIEWS[0].key });
  const view = viewOf(kept);
  return (
    <main>
      <h1>Specs and reviews</h1>
      {live && (
        <p className="live" role="status">
          {live}
        </p>
      )}
      {cards.length ? (
        <>
          <Views view={view} choose={keep} />
          {view.list(cards).map((g) => (
            <Group key={g.key} group={g} />
          ))}
        </>
      ) : (
        <p>No spec was found, and no folder is being reviewed.</p>
      )}
    </main>
  );
}
