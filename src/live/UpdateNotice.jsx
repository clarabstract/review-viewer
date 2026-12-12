// What the out-of-date notice holds: its message and its buttons. The page
// never reloads by itself; the buttons are the only way (`actions`:
// [{ label, onClick, className?, hidden?, ariaLabel? }]).
export function UpdateNotice({ text, actions }) {
  return (
    <>
      <span className="rv-update-msg">{text}</span>
      {actions.map((a) => (
        <button key={a.label} type="button" className={`rv-btn${a.className ? ` ${a.className}` : ''}`} hidden={a.hidden} aria-label={a.ariaLabel} onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </>
  );
}
