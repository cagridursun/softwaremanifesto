import { rankLayout } from '@/lib/ranks';

/** One stroke per signature. Decorative: the exact count is always written next to it. */
export function Ranks({ count, trial, own }: { count: number; trial?: boolean; own?: boolean }) {
  const layout = rankLayout(count);
  // Nobody yet: twelve empty places, the first one waiting.
  if (!layout) {
    return (
      <div className="empty-rank" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    );
  }
  return (
    <svg
      className={`ranks ranks-${layout.density} ${trial ? 'ranks-trial' : ''}`.trim()}
      viewBox={`0 0 1200 ${layout.height}`}
      preserveAspectRatio="none"
      style={{ height: layout.height }}
      aria-hidden="true"
      focusable="false"
    >
      {layout.path ? <path d={layout.path} vectorEffect="non-scaling-stroke" /> : null}
      <path key={count} d={layout.last} vectorEffect="non-scaling-stroke" className={own ? 'ranks-own' : undefined} />
    </svg>
  );
}
