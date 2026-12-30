'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useParticipation } from './ParticipationProvider';
import { Mark } from './Mark';

export type BarItem = { anchor: string; label: string; no?: number };

type Props = {
  items: BarItem[];
  /** Accessible name of the list of marks. */
  marksLabel: string;
  contentsLabel: string;
  openLabel: string;
  /** "Principle {no}: " for screen readers. */
  prefixes: Record<number, string>;
  /** The version that can be signed on this page; without it no sign button is shown. */
  signVersion: string | null;
  signAnchor: string;
};

/** Sticky reading bar: where am I among the twelve, jump anywhere, sign from anywhere. */
export function PrincipleBar({ items, marksLabel, contentsLabel, openLabel, prefixes, signVersion, signAnchor }: Props) {
  const { status, s } = useParticipation();
  const [active, setActive] = useState<string | null>(null);
  const [signVisible, setSignVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const targets = items.map((item) => document.getElementById(item.anchor)).filter((el): el is HTMLElement => !!el);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    targets.forEach((el) => observer.observe(el));
    const signSection = document.getElementById(signAnchor);
    const signObserver = new IntersectionObserver((entries) => setSignVisible(entries[0].isIntersecting));
    if (signSection) signObserver.observe(signSection);
    return () => {
      observer.disconnect();
      signObserver.disconnect();
    };
  }, [items, signAnchor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open]);

  const current = items.find((item) => item.anchor === active);
  const showSign = signVersion !== null && status.loaded && !status.signatures.includes(signVersion) && !signVisible;

  return (
    <div className="bar" ref={container}>
      <div className="bar-inner shell">
        <nav className="bar-marks" aria-label={marksLabel}>
          <ol>
            {items
              .filter((item) => item.no)
              .map((item) => (
                <li key={item.anchor}>
                  <a href={`#${item.anchor}`} aria-label={`${prefixes[item.no!]}${item.label}`} aria-current={active === item.anchor ? 'location' : undefined}>
                    <Mark no={item.no!} />
                  </a>
                </li>
              ))}
          </ol>
        </nav>
        <button ref={button} type="button" className="bar-title" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
          <span className="bar-current">{current ? `${current.no ? `${current.no}. ` : ''}${current.label}` : contentsLabel}</span>
          <span className="visually-hidden">, {openLabel}</span>
          <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
            <path d={open ? 'M1 7l5-5 5 5' : 'M1 1l5 5 5-5'} fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        {showSign ? (
          <a className="button bar-sign" href={`#${signAnchor}`}>
            {s.site.sign}
          </a>
        ) : null}
      </div>
      <nav id={id} className="bar-panel" aria-label={contentsLabel} hidden={!open}>
        <ol className="shell">
          {items.map((item) => (
            <li key={item.anchor}>
              <a href={`#${item.anchor}`} aria-current={active === item.anchor ? 'location' : undefined} onClick={() => setOpen(false)}>
                {item.no ? <span className="bar-number">{item.no}</span> : <span className="bar-number" aria-hidden="true" />}
                <span>{item.label}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
