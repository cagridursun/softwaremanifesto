/**
 * A small Markdown parser for the manifesto text. It only knows the constructs the text uses:
 * headings, paragraphs, bullet lists, rules, links and bold. The output is a plain data tree;
 * no HTML is produced and raw HTML is never rendered.
 */

export type Inline =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; content: Inline[] }
  | { kind: 'link'; address: string; content: Inline[] };

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; content: Inline[] }
  | { kind: 'list'; items: Inline[][] }
  | { kind: 'rule' };

const INLINE_PATTERN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

export function parseInline(text: string): Inline[] {
  const result: Inline[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;
    if (start > end) result.push({ kind: 'text', value: text.slice(end, start) });
    if (match[1] !== undefined && match[2] !== undefined) {
      const address = match[2];
      if (/^https?:\/\//i.test(address)) {
        result.push({ kind: 'link', address, content: parseInline(match[1]) });
      } else {
        result.push({ kind: 'text', value: match[1] });
      }
    } else if (match[3] !== undefined) {
      result.push({ kind: 'bold', content: parseInline(match[3]) });
    }
    end = start + match[0].length;
  }
  if (end < text.length) result.push({ kind: 'text', value: text.slice(end) });
  return result;
}

export function parseBlocks(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;

  const closeParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', content: parseInline(paragraph.join(' ')) });
      paragraph = [];
    }
  };
  const closeList = () => {
    if (list) {
      blocks.push({ kind: 'list', items: list.map((item) => parseInline(item)) });
      list = null;
    }
  };

  for (const raw of lines) {
    const row = raw.trim();
    if (!row) {
      closeParagraph();
      closeList();
      continue;
    }
    const title = /^(#{1,3})\s+(.+)$/.exec(row);
    if (title) {
      closeParagraph();
      closeList();
      blocks.push({ kind: 'heading', level: title[1].length as 1 | 2 | 3, text: title[2].trim() });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(row)) {
      closeParagraph();
      closeList();
      blocks.push({ kind: 'rule' });
      continue;
    }
    const item = /^[-*]\s+(.+)$/.exec(row);
    if (item) {
      closeParagraph();
      (list ??= []).push(item[1]);
      continue;
    }
    if (list) {
      list[list.length - 1] += ` ${row}`;
      continue;
    }
    paragraph.push(row);
  }
  closeParagraph();
  closeList();
  return blocks;
}

export function plainText(content: Inline[]): string {
  return content.map((part) => (part.kind === 'text' ? part.value : plainText(part.content))).join('');
}

export function blockPlainText(block: Block): string {
  if (block.kind === 'paragraph') return plainText(block.content);
  if (block.kind === 'list') return block.items.map((item) => plainText(item)).join(' ');
  if (block.kind === 'heading') return block.text;
  return '';
}
