import type { ReactNode } from 'react';

type Handler = (content: string) => ReactNode;

/**
 * Turns the simple markers used in dictionary strings into elements: <b>bold</b>, <c>code</c> and
 * <a>, <a1>, <a2> for links. The caller decides where a link points; the text is never rendered as HTML.
 */
export function RichText({ text, a, a1, a2 }: { text: string; a?: Handler; a1?: Handler; a2?: Handler }) {
  const handlers: Record<string, Handler | undefined> = { a, a1, a2 };
  const parts: ReactNode[] = [];
  const pattern = /<(b|c|a|a1|a2)>(.*?)<\/\1>/g;
  let end = 0;
  let order = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > end) parts.push(text.slice(end, start));
    const [, label, content] = match;
    if (label === 'b') parts.push(<strong key={order}>{content}</strong>);
    else if (label === 'c') parts.push(<code key={order}>{content}</code>);
    else parts.push(<span key={order}>{handlers[label]?.(content) ?? content}</span>);
    end = start + match[0].length;
    order += 1;
  }
  if (end < text.length) parts.push(text.slice(end));
  return <>{parts}</>;
}
