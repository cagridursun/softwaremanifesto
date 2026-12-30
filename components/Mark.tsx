import { CLOTH_BOTTOM, CLOTH_TOP, markPath } from '@/lib/marks';

/** The figure of one principle. Decorative: the number and title next to it carry the meaning. */
export function Mark({ no, className = '' }: { no: number; className?: string }) {
  return (
    <svg className={`mark ${className}`.trim()} viewBox="0 0 48 96" aria-hidden="true" focusable="false">
      <path d={markPath(no)} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Banner cloth: a solid block between two uneven edges. The text on it stays straight. */
export function Cloth({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`cloth ${className}`.trim()}>
      <svg className="cloth-edge" viewBox="0 0 1200 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <polygon points={CLOTH_TOP} />
      </svg>
      <div className="cloth-body">{children}</div>
      <svg className="cloth-edge" viewBox="0 0 1200 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <polygon points={CLOTH_BOTTOM} />
      </svg>
    </div>
  );
}
