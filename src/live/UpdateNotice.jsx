// What the out-of-date notice holds: its message and its buttons. The page
// never reloads by itself; the buttons are the only way (`actions`:
// [{ label, onClick, className?, hidden?, ariaLabel? }]); `messageClass` and
// `buttonClass` are the classes of the message and of every button.
export function UpdateNotice({ text, actions, messageClass, buttonClass }) {
  return (
    <>
      <span className={messageClass}>{text}</span>
      {actions.map((a) => (
        <button key={a.label} type="button" className={`${buttonClass}${a.className ? ` ${a.className}` : ''}`} hidden={a.hidden} aria-label={a.ariaLabel} onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </>
  );
}
