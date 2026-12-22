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
import { BadgeCheck, Package, PencilLine, Server, Workflow } from 'lucide-react';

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
  if (card.left === 0) return { text: `${s.text}, with the agent`, draft: true, title: 'Everything is decided. The files stay drafts until the agent has acted on the answers and approved them.' };
  return { text: s.text, draft: true, title: 'Drafts: there is still something to decide' };
}

function Card({ card }) {
  const kind = card.kind ?? '';
  const status = statusOf(card);
  const { left, open } = card;
  return (
    <li className="card" title={card.dir ?? ''}>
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
    </li>
  );
}

// `live`: what the page knows of its connection to the server, said only when it is lost
export function ReviewList({ cards, live = null }) {
  return (
    <main>
      <h1>Reviews</h1>
      {live && (
        <p className="live" role="status">
          {live}
        </p>
      )}
      {cards.length ? (
        <ul>
          {cards.map((c) => (
            <Card key={c.name} card={c} />
          ))}
        </ul>
      ) : (
        <p>No folder is being reviewed.</p>
      )}
    </main>
  );
}
