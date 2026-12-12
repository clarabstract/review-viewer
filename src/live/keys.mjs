// Sending from the keyboard: Ctrl+Enter (Cmd+Enter on a Mac) sends from any
// text box; in a one-line box plain Enter does too. Never while an input
// method is still composing (Enter then picks the word), nor from a key held
// down.
export function isSendKey(e, single) {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.repeat) return false;
  return Boolean(single || e.ctrlKey || e.metaKey);
}

// Said beside the box being typed in (`verb`: what Enter does there).
export function keyHint(single, verb, platform = (typeof navigator !== 'undefined' && navigator.platform) || '') {
  const mod = /Mac|iPhone|iPad/.test(platform) ? 'Cmd' : 'Ctrl';
  return `${single ? 'Enter' : `${mod}+Enter`} to ${verb}`;
}
