// A ReviewDoc for the tests of the page's behaviours (and a look in a real
// browser): a map whose boxes link to and preview items in a reference
// section, prose with {references}, a note badge previewing a note, and
// items folded by level and by brief.
const comp = (id, level, over = {}) => ({
  id, kind: 'component', title: id, code: true, dom: `component-${id}`, level, target: { on: `components.${id}` },
  tags: [{ text: 'service' }], brief: { text: `What ${id} does.`, counts: '2 fields' }, body: `${id} in full, with {db}.`,
  fields: [{ label: 'Owns', value: [`the ${id} records`] }], ...over,
});
const layers = [
  [{ id: 'web', shape: 'build', kind: 'ui', title: 'The page' }, { id: 'api', shape: 'modify', kind: 'service', title: 'The API', notes: { count: 1, href: '#note-n1' }, }],
  [{ id: 'db', shape: 'reuse', kind: 'store' }, { id: 'mail', shape: 'external', kind: 'service' }],
];
const conns = [
  { key: 'c1', from: 'web', to: 'api', label: 'asks' },
  { key: 'c2', from: 'api', to: 'db', label: 'keeps' },
  { key: 'c3', from: 'api', to: 'mail', label: 'sends' },
];
const para = (n) => Array.from({ length: n }, (_, i) => `Paragraph ${i + 1} of the story, to give the page some length. It says what the parts do together and why.`).join('\n\n');

export const pageDoc = {
  title: 'Behaviours',
  summary: 'A page for the behaviours: {web} talks to {api}, which keeps things in {db}.',
  sections: [
    { key: 'story', title: 'Story', blocks: [
      { block: 'prose', text: para(3) },
      { block: 'diagram', dom: 's1-map', target: 'story.map-1', diagram: { kind: 'map', layers, conns, peek: true, label: 'The parts' } },
      { block: 'prose', text: `${para(6)}\n\nThe mail goes out through {mail}.` },
      { block: 'items', items: [{ id: 'n1', kind: 'note', title: 'Retries', dom: 'note-n1', level: 'normal', body: 'Who retries a failed mail?', target: { note: 'n1' } }] },
    ] },
    { key: 'ref', title: 'Reference', blocks: [{ block: 'items', group: 'level', items: [comp('web', 'high'), comp('api'), comp('db', 'low'), comp('mail', 'low')] }] },
  ],
};
