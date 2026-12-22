// Small helpers shared by every module.

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Escapes the text, then turns `code` spans into <code>. Nothing else is
// interpreted.
export function inlineCode(value) {
  const text = String(value ?? '');
  let out = '';
  let last = 0;
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    out += esc(text.slice(last, m.index)) + '<code>' + esc(m[1]) + '</code>';
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

// Paragraphs split on blank lines; each paragraph's lines are joined.
export function paragraphs(value, render = esc) {
  return String(value ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim().replace(/\s*\n\s*/g, ' '))
    .filter(Boolean)
    .map((p) => `<p>${render(p)}</p>`)
    .join('\n');
}

// A specialist as a profile, a rating or a decision names it, "Specialist
// agent: security, then me": who it is, and the key two names are compared by.
export const specialistName = (v) => String(v ?? '').replace(/^\s*specialist agent:\s*/i, '').split(',')[0].trim();
// `test-adequacy`, as the rater writes it, is `test adequacy`.
export const specialistKey = (v) => specialistName(v).toLowerCase().replace(/[-_\s]+/g, ' ').trim();

export const isObject =(v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function toList(v) {
  if (Array.isArray(v)) return v;
  return v === undefined || v === null ? [] : [v];
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
