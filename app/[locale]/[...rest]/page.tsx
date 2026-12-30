import { notFound } from 'next/navigation';

/** Unmatched addresses render the 404 page inside the locale's own layout. */
export default function UnmatchedPage() {
  notFound();
}
