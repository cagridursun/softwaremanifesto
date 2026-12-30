import type { Block, Inline } from '@/lib/markdown';

function InlineContent({ content }: { content: Inline[] }) {
  return (
    <>
      {content.map((part, i) => {
        if (part.kind === 'text') return <span key={i}>{part.value}</span>;
        if (part.kind === 'bold') {
          return (
            <strong key={i}>
              <InlineContent content={part.content} />
            </strong>
          );
        }
        return (
          <a key={i} href={part.address} rel="noopener noreferrer">
            <InlineContent content={part.content} />
          </a>
        );
      })}
    </>
  );
}

/** Renders manifesto text from the Markdown tree; the text is never copied into components or rendered as HTML. */
export function Blocks({ blocks, firstParagraphClass }: { blocks: Block[]; firstParagraphClass?: string }) {
  let paragraphCount = 0;
  return (
    <>
      {blocks.map((block, i) => {
        if (block.kind === 'paragraph') {
          paragraphCount += 1;
          return (
            <p key={i} className={paragraphCount === 1 ? firstParagraphClass : undefined}>
              <InlineContent content={block.content} />
            </p>
          );
        }
        if (block.kind === 'list') {
          return (
            <ul key={i}>
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineContent content={item} />
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'heading') return <h3 key={i}>{block.text}</h3>;
        return <hr key={i} />;
      })}
    </>
  );
}
