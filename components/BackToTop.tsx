'use client';

import { useEffect, useState } from 'react';
import { useParticipation } from './ParticipationProvider';

/** Is the sign form under the corner where the button floats? The consent text must never be covered. */
function coversSignForm(): boolean {
  const form = document.querySelector('.sign-sheet')?.getBoundingClientRect();
  return !!form && form.right > window.innerWidth - 72 && form.top < window.innerHeight - 8 && form.bottom > window.innerHeight - 72;
}

/** Floating button on long pages. Appears once the reader is more than a screen down and leads back to the start. */
export function BackToTop() {
  const { s } = useParticipation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight && !coversSignForm());
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const toTop = () => {
    // The button disappears at the top, so keyboard focus moves along to the start of the content.
    document.getElementById('content')?.focus({ preventScroll: true });
    // Smooth or instant: decided by the stylesheet, which respects reduced motion.
    window.scrollTo({ top: 0 });
  };

  return (
    <button type="button" className="back-to-top" hidden={!visible} onClick={toTop} aria-label={s.site.backToTop} title={s.site.backToTop}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <path d="M12 21V4M4.5 11.5 12 4l7.5 7.5" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
    </button>
  );
}
