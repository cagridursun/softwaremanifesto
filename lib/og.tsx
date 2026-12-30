import fs from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { CLOTH_BOTTOM, CLOTH_TOP, MARKS } from './marks';

export const OG_SIZE = { width: 1200, height: 630 };

const COLOR = { ground: '#EDF1F4', ink: '#14256B', cloth: '#FF9FBC', edge: '#6474A6' };

type FontSpec = { name: string; data: Buffer; weight: 400 | 600; style: 'normal' };

let cache: Promise<FontSpec[]> | null = null;

/**
 * Fonts are read from the @fontsource packages in node_modules; no external request is made.
 * The latin-ext files get their own family names, because the renderer keeps one file per name.
 */
function fontSpecs(): Promise<FontSpec[]> {
  cache ??= (async () => {
    const root = path.join(process.cwd(), 'node_modules', '@fontsource');
    const definitions: [string, string, 400 | 600][] = [
      ['Display', 'special-gothic-condensed-one/files/special-gothic-condensed-one-latin-400-normal.woff', 400],
      ['DisplayExt', 'special-gothic-condensed-one/files/special-gothic-condensed-one-latin-ext-400-normal.woff', 400],
      ['Text', 'special-gothic/files/special-gothic-latin-600-normal.woff', 600],
      ['TextExt', 'special-gothic/files/special-gothic-latin-ext-600-normal.woff', 600],
    ];
    const result: FontSpec[] = [];
    for (const [name, file, weight] of definitions) {
      try {
        result.push({ name, data: await fs.readFile(path.join(root, file)), weight, style: 'normal' });
      } catch {
        /* without the file the default font is used */
      }
    }
    return result;
  })();
  return cache;
}

type Card = {
  title: string;
  /** Small line above the title on principle pages. */
  kicker?: string;
  /** Highlights the mark of this principle; without it all twelve stand in full ink. */
  principleNo?: number;
  label: string;
  domainName: string | null;
  siteName: string;
};

/** Open Graph card (1200×630) for the home page and principle pages: the banner and its front row. */
export async function ogCard({ title, kicker, principleNo, label, domainName, siteName }: Card): Promise<ImageResponse> {
  const fonts = await fontSpecs();
  const long = title.length > 60;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '36px 48px', background: COLOR.ground, color: COLOR.ink, fontFamily: 'Text, TextExt', fontWeight: 600 }}>
        <svg width="1104" height="14" viewBox="0 0 1200 12" preserveAspectRatio="none">
          <polygon points={CLOTH_TOP} fill={COLOR.cloth} />
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: 336, padding: '0 44px', marginTop: -1, background: COLOR.cloth }}>
          {kicker ? <div style={{ display: 'flex', fontSize: 30, marginBottom: 14 }}>{kicker}</div> : null}
          <div style={{ display: 'flex', fontFamily: 'Display, DisplayExt', fontWeight: 400, fontSize: long ? 82 : 100, lineHeight: 1.02, letterSpacing: -1 }}>{title}</div>
        </div>
        <svg width="1104" height="14" viewBox="0 0 1200 12" preserveAspectRatio="none" style={{ marginTop: -1 }}>
          <polygon points={CLOTH_BOTTOM} fill={COLOR.cloth} />
        </svg>
        <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: -8, borderBottom: `5px solid ${COLOR.ink}` }}>
          {MARKS.map((d, i) => (
            <svg key={i} width="62" height="124" viewBox="0 0 48 96">
              <path d={d} fill={!principleNo || principleNo === i + 1 ? COLOR.ink : COLOR.edge} fillRule="evenodd" />
            </svg>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18, fontSize: 26 }}>
          <div style={{ display: 'flex' }}>{domainName ?? siteName}</div>
          <div style={{ display: 'flex' }}>{label}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: fonts.length ? fonts : undefined },
  );
}
