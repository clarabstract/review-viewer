// An item folded away to its head opens on a click on the head or "show".
// What folds it is the detail view's style sheet, so a class opens it.

import { useEffect } from 'react';

export function OpenFolded() {
  useEffect(() => {
    const onClick = (e) => {
      const h = e.target.closest && e.target.closest('.doc-item > .doc-head');
      if (!h || e.target.closest('a, input, select, textarea') || (e.target.closest('button') && !e.target.closest('.doc-show'))) return;
      if (getComputedStyle(h).cursor === 'pointer') h.parentElement.classList.add('rv-open');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}
