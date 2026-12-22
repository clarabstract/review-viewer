// Reviewer settings on the review page: who the review is for, their
// profile (what is always theirs, their specialties and specialists), and
// what their calibration log holds. A gear in the page's header opens a dialog
// that reads the reviewerSettings query and saves with chooseReviewer and
// saveProfile (see reviewer.mjs). The settings are the cache's; what the
// dialog keeps itself is what is typed: the profile as a draft (drafts.jsx),
// so what is typed while a save is on its way stays.

import { Icon } from '../doc/icons.jsx';
import { useMutation, useQuery } from '@apollo/client/react';
import { Fragment, useActionState, useContext, useEffect, useRef, useState } from 'react';
import { doc } from '../client/apollo.mjs';
import { CHOOSE_REVIEWER, REVIEWER_SETTINGS, SAVE_PROFILE } from '../client/documents.mjs';
import { DraftsContext } from '../doc/context.mjs';
import { CHOOSE_FIRST, NewerSaved, dropped, notSaved, nowSaved, onItsWay, useDraft } from './drafts.jsx';
import { errorText } from './error-text.mjs';
import { keepEscape } from './Menu.jsx';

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

function Who({ v, leave }) {
  const [choose] = useMutation(doc(CHOOSE_REVIEWER));
  const [pick, setPick] = useState(v.reviewer || '');
  const [name, setName] = useState('');
  const nameBox = useRef(null);
  const names = v.reviewers.slice();
  if (v.reviewer && names.indexOf(v.reviewer) < 0) names.unshift(v.reviewer);
  const [said, use, saving] = useActionState(async (was) => {
    const who = pick || name.trim();
    if (!who) return ' Type a name first.';
    if (!leave('Switch without saving your profile changes?')) return was;
    try {
      // someone else is drawn afresh; the reviewer already chosen comes back unchanged, so say it is done
      await choose({ variables: { name: who } });
      setPick(who);
      setName('');
      return ' Saved.';
    } catch (err) {
      return ` ${errorText(err)}`;
    }
  }, '');
  return (
    <section>
      <h3>Reviewing as</h3>
      {v.root ? (
        <form className="rv-rs-who" action={use} onReset={(e) => e.preventDefault()}>{/* React resets a form after its action: the pick stays when the save fails */}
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
          <button type="submit" className="rv-rs-btn">Use</button>
          <span className="rv-rs-status" aria-live="polite">{saving ? ' Saving…' : said}</span>
        </form>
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

const profileKey = (v) => `profile:${v?.reviewer}`;

function Profile({ v }) {
  const [saveProfile] = useMutation(doc(SAVE_PROFILE));
  const drafts = useContext(DraftsContext);
  const saved = v.profile.text || '';
  const box = useDraft(profileKey(v), saved, { about: () => `The profile of ${v.reviewer}` });
  const [refused, setRefused] = useState('');
  const [result, save, saving] = useActionState(async (_was, { key, text, hash }) => {
    try {
      await saveProfile({ variables: { text, hash } });
      nowSaved(drafts, key, text);
      return { text, said: ' Saved.' };
    } catch (err) {
      notSaved(drafts, key, text);
      return { text, said: ` ${errorText(err)}` };
    }
  }, null);
  const onSubmit = (e) => {
    setRefused(box.newer != null ? ` ${CHOOSE_FIRST}.` : '');
    if (saving || box.newer != null) e.preventDefault(); else onItsWay(drafts, profileKey(v), box.text);
  };
  const status = refused || (saving ? ' Saving…' : result && (box.draft == null || result.text === box.text) ? result.said : '');
  return (
    <section>
      <h3>Profile</h3>
      <p className="rv-rs-note">What is always yours, your specialties, and which specialists take which areas. The attention rater reads it on every run.</p>
      <form onSubmit={onSubmit} action={() => save({ key: profileKey(v), text: box.text, hash: v.profile.hash })}>
        <textarea className="rv-rs-profile" rows={14} aria-label="Profile, in Markdown" spellCheck="true" value={box.text} onChange={(e) => { box.type(e.target.value); setRefused(''); }} />
        <NewerSaved box={box} button="rv-rs-btn" />
        <p>
          <button type="submit" className="rv-rs-btn rv-rs-main">Save profile</button>
          <span className="rv-rs-status" aria-live="polite">{status}</span>
        </p>
      </form>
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

export function ReviewerSettings() {
  const [dlg, setDlg] = useState(null);
  const [asked, setAsked] = useState(false); // the dialog has been opened: the settings are read from then on
  const settings = useQuery(doc(REVIEWER_SETTINGS), { skip: !asked, fetchPolicy: 'network-only', notifyOnNetworkStatusChange: true });
  const drafts = useContext(DraftsContext);
  const view = (!settings.loading && !settings.error && settings.data && settings.data.reviewerSettings) || null;
  const message = settings.loading ? 'Loading…' : settings.error ? `Could not load the settings: ${errorText(settings.error)}` : '';
  const hasEditor = Boolean(view && view.root && view.reviewer && view.reviewers.indexOf(view.reviewer) >= 0 && view.profile);
  const { draft } = useDraft(hasEditor ? profileKey(view) : null, view?.profile?.text ?? '');
  const dirty = () => draft != null;
  // whether to go on without what is typed, which then goes
  const leave = (question) => {
    if (!dirty()) return true;
    if (!window.confirm(question)) return false;
    drafts.change(profileKey(view), dropped);
    return true;
  };
  const CLOSE = 'Close without saving your profile changes?';

  const open = () => {
    if (!dlg.open) dlg.showModal();
    if (asked) settings.refetch().catch(() => {}); // the error shows through settings.error
    else setAsked(true);
  };
  // the settings are shared by every review: chosen on another page, they are read again when this one is back in view (not over unsaved edits)
  useEffect(() => {
    if (!asked) return undefined;
    const again = () => {
      if (document.visibilityState === 'hidden' || !dlg?.open || dirty()) return;
      settings.refetch().catch(() => {});
    };
    window.addEventListener('focus', again);
    window.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('visibilitychange', again);
    };
  });
  return (
    <>
      <button type="button" className="rv-rs-gear" aria-label="Reviewer settings" title="Reviewer settings" onClick={open}><Icon name="settings" size={18} /></button>
      {/* a native dialog: the browser keeps the page behind it out of reach, closes it on Escape and gives focus back */}
      <dialog
        ref={setDlg}
        className="rv-rs"
        aria-label="Reviewer settings"
        onKeyDown={keepEscape}
        onPointerDown={(e) => e.stopPropagation()} // a press in it is none elsewhere on the page, which would close the progress panel
        onCancel={(e) => { if (!leave(CLOSE)) e.preventDefault(); }}
      >
        <div className="rv-rs-head">
          <strong>Reviewer settings</strong>
          <button type="button" className="rv-rs-close" aria-label="Close" onClick={() => { if (leave(CLOSE)) dlg.close(); }}>×</button>
        </div>
        <div className="rv-rs-body">
          {!view ? message : (
            <>
              {view.problem ? <p className="rv-rs-warn">{view.problem}</p> : null}
              <Where v={view} />
              <Who key={`who:${view.reviewer}`} v={view} leave={leave} />
              {view.root && view.reviewer && view.reviewers.indexOf(view.reviewer) < 0 ? (
                <p className="rv-rs-note">{`${view.reviewer} has no folder in the reviewers folder yet. Use creates one, with a profile to fill in.`}</p>
              ) : null}
              {hasEditor ? <Profile key={`profile:${view.reviewer}`} v={view} /> : null}
              {view.root && view.reviewer ? <Calibration v={view} /> : null}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
