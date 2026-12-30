'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { b } from '@/lib/i18n/format';
import { CLOTH_X, CLOTH_BOTTOM, CLOTH_TOP, MARKS } from '@/lib/marks';
import { useParticipation } from './ParticipationProvider';
import { ShareButtons } from './ShareButtons';

type Props = {
  /** Top line of the card, e.g. "Principle 3 · Productivity targets…", or empty for the whole manifesto. */
  kicker: string;
  /** Short form of the kicker for the ready-made post, e.g. "Principle 3". */
  shortKicker?: string;
  /** Highlights the mark of this principle on the card. */
  principleNo?: number;
  manifestoTitle: string;
  /** Quote options derived from the text (its sentences). */
  quotes: string[];
  defaultQuote?: number;
  /** Internal path of the shared page: "/" or "/principles/<slug>". */
  routePath: string;
  /** The real HTTPS origin when PUBLIC_SITE_URL is set; otherwise null. */
  publicSiteUrl: string | null;
  domainName: string | null;
  /** Status label shown on the card and in the text, e.g. "Draft · 0.1-draft". */
  versionLabel: string;
  fileName: string;
};

const CARD_FORMATS = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
} as const;
type CardFormat = keyof typeof CARD_FORMATS;

const COLOR = { ground: '#EDF1F4', ink: '#14256B', cloth: '#FF9FBC', edge: '#6474A6' };
const DISPLAY = '"Special Gothic Condensed One", Impact, "Arial Narrow", sans-serif';
const TEXT = '"Special Gothic Variable", system-ui, Arial, sans-serif';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let row = '';
  for (const word of text.split(/\s+/)) {
    const candidate = row ? `${row} ${word}` : word;
    if (ctx.measureText(candidate).width <= max || !row) row = candidate;
    else {
      lines.push(row);
      row = word;
    }
  }
  if (row) lines.push(row);
  return lines;
}

type CardData = { quote: string; kicker: string; principleNo?: number; manifestoTitle: string; versionLabel: string; domainName: string | null };

const points = (list: string) => list.split(' ').map((p) => p.split(',').map(Number));

/** Draws the banner: the quote on the cloth, the twelve figures under it. The type shrinks until the quote fits. */
function drawCard(canvas: HTMLCanvasElement, format: CardFormat, data: CardData) {
  const { width, height } = CARD_FORMATS[format];
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (!c) return;
  const margin = 64;
  const inner = width - margin * 2;
  // Stories get wider top and bottom insets because the app interface can cover those areas.
  const top = format === 'story' ? 260 : 72;
  const bottom = height - (format === 'story' ? 300 : 72);
  c.textBaseline = 'alphabetic';
  c.fillStyle = COLOR.ground;
  c.fillRect(0, 0, width, height);

  // Credit, measured from the bottom up
  c.font = `600 38px ${TEXT}`;
  const credit = [...wrapLines(c, data.manifestoTitle, inner), [data.versionLabel, data.domainName].filter(Boolean).join(' · ')];
  const creditTop = bottom - credit.length * 50;
  const groundLine = creditTop - 44;
  const markHeight = 250;
  const clothBottom = groundLine - markHeight + 26;

  // Twelve figures
  const unit = inner / MARKS.length;
  const scale = markHeight / 96;
  MARKS.forEach((path, i) => {
    c.save();
    c.translate(margin + unit * (i + 0.5) - 24 * scale * 0.62, groundLine - markHeight);
    c.scale(scale * 0.62, scale);
    c.fillStyle = !data.principleNo || data.principleNo === i + 1 ? COLOR.ink : COLOR.edge;
    c.fill(new Path2D(path), 'evenodd');
    c.restore();
  });
  c.fillStyle = COLOR.ink;
  c.fillRect(margin, groundLine, inner, 6);

  // Cloth with uneven edges
  const k = inner / CLOTH_X[CLOTH_X.length - 1];
  const upper = points(CLOTH_TOP).slice(0, 12);
  const lower = points(CLOTH_BOTTOM).slice(2);
  c.fillStyle = COLOR.cloth;
  c.beginPath();
  upper.forEach(([x, y]) => c.lineTo(margin + x * k, top + y * 2));
  lower.forEach(([x, y]) => c.lineTo(margin + x * k, clothBottom - 24 + y * 2));
  c.closePath();
  c.fill();

  // Text on the cloth
  const pad = 52;
  const box = inner - pad * 2;
  c.fillStyle = COLOR.ink;
  let y = top + 24 + pad;
  if (data.kicker) {
    c.font = `600 34px ${TEXT}`;
    for (const row of wrapLines(c, data.kicker, box)) {
      y += 34;
      c.fillText(row, margin + pad, y);
      y += 10;
    }
    y += 22;
  }
  const available = clothBottom - 24 - pad - y;
  let size = 128;
  let lines: string[] = [];
  for (; size >= 30; size -= 2) {
    c.font = `400 ${size}px ${DISPLAY}`;
    lines = wrapLines(c, data.quote, box);
    if (lines.length * size * 1.08 <= available && lines.every((l) => c.measureText(l).width <= box)) break;
  }
  y += Math.max(0, (available - lines.length * size * 1.08) / 2);
  for (const row of lines) {
    c.fillText(row, margin + pad, y + size * 0.86);
    y += size * 1.08;
  }

  c.font = `600 38px ${TEXT}`;
  credit.forEach((row, i) => {
    if (i === credit.length - 1) c.font = `400 34px ${TEXT}`;
    c.fillText(row, margin, creditTop + 38 + i * 50);
  });
}

async function loadFonts(text: string) {
  try {
    await Promise.all([document.fonts.load('400 60px "Special Gothic Condensed One"', text), document.fonts.load('600 30px "Special Gothic Variable"', text), document.fonts.load('400 30px "Special Gothic Variable"', text)]);
  } catch {
    /* if the font cannot be loaded the system font is used */
  }
}

export function SharePanel({ kicker, shortKicker = '', principleNo, manifestoTitle, quotes, defaultQuote = 0, routePath, publicSiteUrl, domainName, versionLabel, fileName }: Props) {
  const { s, y } = useParticipation();
  const t = s.sharing;
  const formatName: Record<CardFormat, string> = { story: t.story, post: t.post };
  const id = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [quoteIndex, setQuoteIndex] = useState(Math.min(defaultQuote, Math.max(0, quotes.length - 1)));
  const quote = quotes[quoteIndex] ?? manifestoTitle;
  const defaultText = useCallback(
    (a: string) => b(kicker ? t.templatePrinciple : t.templateManifesto, { quote: a, manifesto: s.site.name, top: shortKicker }),
    [kicker, shortKicker, s.site.name, t.templatePrinciple, t.templateManifesto],
  );
  const [text, setText] = useState(() => defaultText(quote));
  const [textEdited, setTextEdited] = useState(false);
  const [format, setFormat] = useState<CardFormat>('story');
  const [message, setMessage] = useState('');
  const [cardOpen, setCardOpen] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  // The shared URL carries the page's locale, e.g. /en/principles/...
  const localizedPath = y(routePath);
  const shareUrl = publicSiteUrl ? `${publicSiteUrl}${localizedPath}` : null;

  useEffect(() => {
    if (!textEdited) setText(defaultText(quote));
  }, [quote, textEdited, defaultText]);

  useEffect(() => {
    if (!cardOpen) return;
    let cancelled = false;
    const data = { quote, kicker, principleNo, manifestoTitle, versionLabel, domainName };
    void loadFonts(`${quote} ${kicker} ${manifestoTitle} ${versionLabel}`).then(() => {
      if (!cancelled && canvasRef.current) drawCard(canvasRef.current, format, data);
    });
    return () => {
      cancelled = true;
    };
  }, [cardOpen, quote, kicker, principleNo, manifestoTitle, versionLabel, domainName, format]);

  useEffect(() => {
    try {
      const trial = new File([new Blob(['x'], { type: 'image/png' })], 'test.png', { type: 'image/png' });
      setCanShareFiles(typeof navigator.canShare === 'function' && navigator.canShare({ files: [trial] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  const copyText = async (value: string, success: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(success);
      return true;
    } catch {
      setMessage(t.msgNoClipboard);
      return false;
    }
  };

  const makePng = (): Promise<Blob | null> => new Promise((resolve) => (canvasRef.current ? canvasRef.current.toBlob(resolve, 'image/png') : resolve(null)));
  const { width, height } = CARD_FORMATS[format];
  const pngName = `${fileName}-${format}-${width}x${height}.png`;

  const download = async () => {
    const blob = await makePng();
    if (!blob) {
      setMessage(t.msgCardFailed);
      return;
    }
    const address = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = address;
    a.download = pngName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(address), 2000);
    setMessage(b(t.msgDownloaded, { file: pngName, size: `${width}×${height}` }));
  };

  const shareOnDevice = async () => {
    const blob = await makePng();
    if (!blob) return;
    const file = new File([blob], pngName, { type: 'image/png' });
    try {
      if (!navigator.canShare?.({ files: [file] })) throw new Error('unsupported');
      await navigator.share({ files: [file], title: manifestoTitle, text: text });
      setMessage(t.msgMenu);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage(t.msgMenuFailed);
    }
  };

  const xLength = [...text].length + (shareUrl ? 24 : 0);

  return (
    <section className="share-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t.title}</h2>
      <p>{t.note}</p>
      <ShareButtons routePath={routePath} publicSiteUrl={publicSiteUrl} title={kicker || manifestoTitle} text={text} />

      <details onToggle={(event) => setCardOpen(event.currentTarget.open)}>
        <summary>{t.cardTitle}</summary>
        <div className="card-area">
          <div className="card-preview">
            <canvas ref={canvasRef} className={`card-canvas card-${format}`} role="img" aria-label={b(t.cardPreview, { format: formatName[format], quote })} />
          </div>
          <div className="card-controls">
            {quotes.length > 1 ? (
              <div className="field">
                <label htmlFor={`${id}-quote`}>{t.quote}</label>
                <select id={`${id}-quote`} value={quoteIndex} onChange={(o) => setQuoteIndex(Number(o.target.value))}>
                  {quotes.map((a, i) => (
                    <option key={i} value={i}>
                      {a.length > 90 ? `${a.slice(0, 88)}…` : a}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <fieldset className="choice-group horizontal">
              <legend>{t.cardSize}</legend>
              {(Object.keys(CARD_FORMATS) as CardFormat[]).map((formatKey) => (
                <label key={formatKey} className="choice">
                  <input type="radio" name={`${id}-format`} checked={format === formatKey} onChange={() => setFormat(formatKey)} />
                  <span>
                    {formatName[formatKey]} {CARD_FORMATS[formatKey].width}×{CARD_FORMATS[formatKey].height}
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="button-row">
              <button type="button" className="button" onClick={download}>
                {t.download}
              </button>
              {canShareFiles ? (
                <button type="button" className="button secondary" onClick={shareOnDevice}>
                  {t.shareOnDevice}
                </button>
              ) : null}
            </div>
            <p className="small">{canShareFiles ? t.deviceSupported : t.deviceUnsupported}</p>
          </div>
        </div>
      </details>

      <details>
        <summary>{t.textTitle}</summary>
        <div className="field">
          <label htmlFor={`${id}-text`}>{t.text}</label>
          <textarea
            id={`${id}-text`}
            rows={5}
            value={text}
            aria-describedby={`${id}-length`}
            onChange={(o) => {
              setText(o.target.value);
              setTextEdited(true);
            }}
          />
          <p id={`${id}-length`} className={`counter-row ${xLength > 280 ? 'counter-low' : ''}`}>
            {b(t.characters, { n: xLength })}
            {shareUrl ? t.linkIncluded : ''}
            {xLength > 280 ? t.shorten : ''}
          </p>
        </div>
        <button type="button" className="button secondary" onClick={() => copyText(text, t.msgText)}>
          {t.copyTextLabel}
        </button>
        <p className="small">{t.linkedinNote}</p>
      </details>
      <p className="status-message" role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}
