import type { Locale } from '@/lib/i18n/locales';

/** Five-point star outline, used for the Turkish flag. */
function star(cx: number, cy: number, outer: number, rotation: number): string {
  const inner = outer * 0.382;
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (Math.PI * i) / 5;
    points.push(`${(cx + radius * Math.sin(angle)).toFixed(2)},${(cy - radius * Math.cos(angle)).toFixed(2)}`);
  }
  return points.join(' ');
}

/**
 * Small inline SVG flags (3:2). Inline SVG is used because flag emoji are not drawn on Windows.
 * Flags only decorate the language names, so they are hidden from assistive technology.
 * English uses the flag of the United Kingdom, a purely visual shorthand.
 */
export function Flag({ locale }: { locale: Locale }) {
  let shapes: React.ReactNode;
  switch (locale) {
    case 'tr':
      shapes = (
        <>
          <rect width="30" height="20" fill="#e30a17" />
          <circle cx="11" cy="10" r="5" fill="#fff" />
          <circle cx="12.4" cy="10" r="4" fill="#e30a17" />
          <polygon points={star(16.6, 10, 2.8, Math.PI / 2)} fill="#fff" />
        </>
      );
      break;
    case 'en':
      shapes = (
        <>
          <rect width="30" height="20" fill="#012169" />
          <path d="M0 0L30 20M30 0L0 20" stroke="#fff" strokeWidth="4" />
          <path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" strokeWidth="1.6" />
          <path d="M15 0V20M0 10H30" stroke="#fff" strokeWidth="6.5" />
          <path d="M15 0V20M0 10H30" stroke="#c8102e" strokeWidth="3.6" />
        </>
      );
      break;
    case 'es':
      shapes = (
        <>
          <rect width="30" height="20" fill="#c60b1e" />
          <rect y="5" width="30" height="10" fill="#ffc400" />
        </>
      );
      break;
    case 'fr':
      shapes = (
        <>
          <rect width="10" height="20" fill="#0055a4" />
          <rect x="10" width="10" height="20" fill="#fff" />
          <rect x="20" width="10" height="20" fill="#ef4135" />
        </>
      );
      break;
    case 'nl':
      shapes = (
        <>
          <rect width="30" height="7" fill="#ae1c28" />
          <rect y="6.67" width="30" height="6.67" fill="#fff" />
          <rect y="13.33" width="30" height="6.67" fill="#21468b" />
        </>
      );
      break;
    case 'de':
      shapes = (
        <>
          <rect width="30" height="7" fill="#000" />
          <rect y="6.67" width="30" height="6.67" fill="#dd0000" />
          <rect y="13.33" width="30" height="6.67" fill="#ffce00" />
        </>
      );
      break;
    default:
      return null;
  }
  return (
    <svg className="flag" viewBox="0 0 30 20" width="30" height="20" aria-hidden="true" focusable="false">
      {shapes}
    </svg>
  );
}
