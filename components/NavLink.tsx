'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type Locale, routePath, splitLocalePath } from '@/lib/i18n/locales';

/** Main navigation link. Compares internal paths, because the server sees the rewritten address and the browser the public one. */
export function NavLink({ locale, address, children }: { locale: Locale; address: string; children: React.ReactNode }) {
  const current = splitLocalePath(usePathname() ?? '/').rest === address;
  return (
    <Link href={routePath(locale, address)} aria-current={current ? 'page' : undefined}>
      {children}
    </Link>
  );
}
