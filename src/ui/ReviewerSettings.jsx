// Reviewer settings on the review page: who the review is for, their
// profile (what is always theirs, their specialties and specialists), and
// what their calibration log holds. A "Reviewer" button goes in the progress
// widget's foot (or floats, when the page has none) and opens a dialog that
// talks to GET/POST /api/reviewer (see reviewer.mjs).

import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const FROM = {
  flag: 'set when the server was started (--reviewers-root / --reviewer)',
  env: 'set by the environment (REVIEWERS_ROOT / REVIEWER)',
  settings: 'saved in your settings',
  ratings: 'the reviewer the ratings were made for',
  page: 'picked on this page',
};

function Where({ v }) {
  return (
    <section>
      <h3>Reviewers folder</h3>
      {v.root ? (
        <>
          <p><code>{v.root}</code></p>
          <p className="rv-rs-note">{`This is ${FROM[v.rootFrom] || v.rootFrom}.`}</p>
        </>
      ) : (
        <>
          <p>None is set, so ratings can’t be made for anyone and corrections can’t be logged.</p>
          <p className="rv-rs-note">{`Set it when starting the server (--reviewers-root <folder>), with REVIEWERS_ROOT, or as "reviewersRoot" in ${v.settingsFile}.`}</p>
        </>
      )}
    </section>
  );
}

function Who({ v, live, dirty, draw }) {
  const [pick, setPick] = useState(v.reviewer || '');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const nameBox = useRef(null);
  const names = v.reviewers.slice();
  if (v.reviewer && names.indexOf(v.reviewer) < 0) names.unshift(v.reviewer);
  const use = () => {
    const who = pick || name.trim();
    if (!who) { setStatus(' Type a name first.'); return; }
    if (dirty() && !window.confirm('Switch without saving your profile changes?')) return;
    setStatus(' Saving…');
    live.api('POST', '/api/reviewer', { action: 'choose', reviewer: who }).then(draw, (err) => setStatus(` ${err.message}`));
  };
  return (
    <section>
      <h3>Reviewing as</h3>
      {v.root ? (
        <p>
          <select
            aria-label="Reviewer"
            value={pick}
            onChange={(e) => {
              setPick(e.target.value);
              if (e.target.value === '') setTimeout(() => nameBox.current && nameBox.current.focus());
            }}
          >
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
            <option value="">Someone new…</option>
          </select>
          {' '}
          <input ref={nameBox} type="text" className="rv-rs-name" aria-label="New reviewer’s name" placeholder="name, such as sam" hidden={pick !== ''} value={name} onChange={(e) => setName(e.target.value)} />
          {' '}
          <button type="button" className="rv-rs-btn" onClick={use}>Use</button>
          <span className="rv-rs-status" aria-live="polite">{status}</span>
        </p>
      ) : v.reviewer ? <p>{v.reviewer}</p> : <p>Nobody yet.</p>}
      {v.root && v.reviewer ? (
        <p className="rv-rs-note">
          {v.reviewerFrom === 'settings' || v.reviewerFrom === 'page'
            ? 'Saved for next time too.'
            : `This is ${FROM[v.reviewerFrom] || v.reviewerFrom}. Picking someone here holds for this server and is saved for next time.`}
        </p>
      ) : null}
      {v.ratedFor && v.reviewer && v.ratedFor !== v.reviewer ? (
        <p className="rv-rs-warn">{`The attention ratings on this page were made for ${v.ratedFor}, not ${v.reviewer}. They change only when the rater runs again for ${v.reviewer}.`}</p>
      ) : null}
    </section>
  );
}

function Profile({ v, live, text, setText, draw }) {
  const [status, setStatus] = useState('');
  const save = () => {
    setStatus(' Saving…');
    live.api('POST', '/api/reviewer', { action: 'profile', text, hash: v.profile.hash }).then(draw, (err) => setStatus(` ${err.message}`));
  };
  return (
    <section>
      <h3>Profile</h3>
      <p className="rv-rs-note">What is always yours, your specialties, and which specialists take which areas. The attention rater reads it on every run.</p>
      <textarea className="rv-rs-profile" rows={14} aria-label="Profile, in Markdown" spellCheck="true" value={text} onChange={(e) => setText(e.target.value)} />
      <p>
        <button type="button" className="rv-rs-btn rv-rs-main" onClick={save}>Save profile</button>
        <span className="rv-rs-status" aria-live="polite">{status}</span>
      </p>
    </section>
  );
}

function Calibration({ v }) {
  const log = v.log;
  return (
    <section>
      <h3>Calibration log</h3>
      {!log || !log.total ? (
        <p>Empty. It fills as you correct ratings and as misses are traced.</p>
      ) : (
        <>
          <p>{`${log.total} entr${log.total === 1 ? 'y' : 'ies'}.`}</p>
          {[['Corrections', log.corrections], ['Misses', log.misses]].map(([title, counts]) => {
            const keys = Object.keys(counts || {});
            if (!keys.length) return null;
            return (
              <Fragment key={title}>
                <p>{`${title}:`}</p>
                <ul>{keys.map((k) => <li key={k}>{`${k}: ${counts[k]}`}</li>)}</ul>
              </Fragment>
            );
          })}
        </>
      )}
    </section>
  );
}

// `foot`: the element the entry button goes in, or null for a button that floats.
export function ReviewerSettings({ live, foot }) {
  const dlg = useRef(null);
  const [view, setView] = useState(null);
  const [drawn, setDrawn] = useState(0); // each drawing starts the controls afresh
  const [message, setMessage] = useState(''); // while there is no view to show
  const [text, setText] = useState('');

  const hasEditor = Boolean(view && view.root && view.reviewer && view.reviewers.indexOf(view.reviewer) >= 0 && view.profile);
  const dirty = () => Boolean(hasEditor && text !== (view.profile.text || ''));
  const latest = useRef(dirty);
  latest.current = dirty;

  const draw = (v) => {
    setView(v);
    setText((v.profile && v.profile.text) || '');
    setMessage('');
    setDrawn((n) => n + 1);
  };
  const load = () => {
    setView(null);
    setMessage('Loading…');
    return live.api('GET', '/api/reviewer').then(draw, (err) => setMessage(`Could not load the settings: ${err.message}`));
  };
  const open = () => {
    if (!dlg.current.open) dlg.current.showModal();
    load();
  };
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    window.reviewerSettings = { open: () => openRef.current() };
    return () => { delete window.reviewerSettings; };
  }, []);

  const button = (
    <button type="button" className={`rv-rs-open${foot ? '' : ' rv-rs-float'}`} onClick={open}>Reviewer settings</button>
  );
  return (
    <>
      {foot ? createPortal(button, foot) : button}
      <dialog
        ref={dlg}
        className="rv-rs"
        aria-label="Reviewer settings"
        onCancel={(e) => { if (latest.current() && !window.confirm('Close without saving your profile changes?')) e.preventDefault(); }}
      >
        <div className="rv-rs-head">
          <strong>Reviewer settings</strong>
          <button type="button" className="rv-rs-close" aria-label="Close" onClick={() => { if (!latest.current() || window.confirm('Close without saving your profile changes?')) dlg.current.close(); }}>×</button>
        </div>
        <div className="rv-rs-body">
          {!view ? message : (
            <>
              {view.problem ? <p className="rv-rs-warn">{view.problem}</p> : null}
              <Where v={view} />
              <Fragment key={`who${drawn}`}><Who v={view} live={live} dirty={() => latest.current()} draw={draw} /></Fragment>
              {view.root && view.reviewer && view.reviewers.indexOf(view.reviewer) < 0 ? (
                <p className="rv-rs-note">{`${view.reviewer} has no folder in the reviewers folder yet. Use creates one, with a profile to fill in.`}</p>
              ) : null}
              {hasEditor ? <Fragment key={`profile${drawn}`}><Profile v={view} live={live} text={text} setText={setText} draw={draw} /></Fragment> : null}
              {view.root && view.reviewer ? <Calibration v={view} /> : null}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
