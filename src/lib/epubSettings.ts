import type {ThemeMode} from '../types';

export type EpubFontId = 'bookerly' | 'ember' | 'georgia' | 'merriweather' | 'opendyslexic';
export type EpubMarginId = 'narrow' | 'medium' | 'wide';
export type EpubAlignId = 'justify' | 'left';
export type EpubLineHeight = 1.2 | 1.5 | 1.8;

export interface EpubSettings {
  fontFamily: EpubFontId;
  fontSize: number; // 12 to 32
  lineHeight: EpubLineHeight;
  margin: EpubMarginId;
  textAlign: EpubAlignId;
}

export const EPUB_SETTINGS_STORAGE_KEY = 'sayfa_epub_settings_v1';

export const DEFAULT_EPUB_SETTINGS: EpubSettings = {
  fontFamily: 'bookerly',
  fontSize: 18,
  lineHeight: 1.5,
  margin: 'medium',
  textAlign: 'justify',
};

export interface EpubFontOption {
  id: EpubFontId;
  label: string;
  category: string;
  cssStack: string;
  previewStack: string;
}

export const EPUB_FONT_OPTIONS: EpubFontOption[] = [
  {
    id: 'bookerly',
    label: 'Bookerly',
    category: 'Serif',
    cssStack: '"Bookerly", "Literata", Georgia, "Times New Roman", serif',
    previewStack: '"Bookerly", "Literata", Georgia, serif',
  },
  {
    id: 'ember',
    label: 'Amazon Ember',
    category: 'Sans',
    cssStack: '"Amazon Ember", "Inter", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    previewStack: '"Amazon Ember", "Inter", "Plus Jakarta Sans", sans-serif',
  },
  {
    id: 'georgia',
    label: 'Georgia',
    category: 'Klasik',
    cssStack: 'Georgia, "Times New Roman", serif',
    previewStack: 'Georgia, serif',
  },
  {
    id: 'merriweather',
    label: 'Merriweather',
    category: 'Serif',
    cssStack: '"Merriweather", Georgia, "Times New Roman", serif',
    previewStack: '"Merriweather", Georgia, serif',
  },
  {
    id: 'opendyslexic',
    label: 'OpenDyslexic',
    category: 'Erişim',
    cssStack: '"OpenDyslexic", "OpenDyslexic3", "Comic Sans MS", "Inter", sans-serif',
    previewStack: '"OpenDyslexic", "OpenDyslexic3", "Inter", sans-serif',
  },
];

export const EPUB_LINE_HEIGHT_OPTIONS: Array<{label: string; value: EpubLineHeight}> = [
  {label: 'Sıkı', value: 1.2},
  {label: 'Normal', value: 1.5},
  {label: 'Geniş', value: 1.8},
];

export const EPUB_MARGIN_OPTIONS: Array<{
  id: EpubMarginId;
  label: string;
  paddingHorizontal: string;
  paddingVertical: string;
}> = [
  {id: 'narrow', label: 'Dar', paddingHorizontal: '14px', paddingVertical: '18px'},
  {id: 'medium', label: 'Orta', paddingHorizontal: '36px', paddingVertical: '24px'},
  {id: 'wide', label: 'Geniş', paddingHorizontal: '64px', paddingVertical: '28px'},
];

export const EPUB_ALIGN_OPTIONS: Array<{id: EpubAlignId; label: string}> = [
  {id: 'justify', label: 'İki Yana Yaslı'},
  {id: 'left', label: 'Sola Dayalı'},
];

export interface KindleThemePalette {
  bg: string;
  fg: string;
  link: string;
}

export const EPUB_THEME_PALETTES: Record<ThemeMode, KindleThemePalette> = {
  day: {bg: '#FFFFFF', fg: '#111111', link: '#1D4ED8'},
  sepia: {bg: '#FBF0D9', fg: '#5F4B32', link: '#7A4F1E'},
  night: {bg: '#121212', fg: '#E0E0E0', link: '#7FB5CC'},
  lowcontrast: {bg: '#E5E5E5', fg: '#222222', link: '#2A4D57'},
  cream: {bg: '#F4EFE6', fg: '#2A241D', link: '#2A4D57'},
  amoled: {bg: '#000000', fg: '#B0ACA4', link: '#8DAAB4'},
  rednight: {bg: '#140C08', fg: '#D99B66', link: '#E6AE7D'},
};

export const KINDLE_QUICK_THEMES: Array<{
  id: ThemeMode;
  label: string;
  shortLabel: string;
  bg: string;
  fg: string;
}> = [
  {id: 'day', label: 'Gündüz (Beyaz)', shortLabel: 'Gündüz', bg: '#FFFFFF', fg: '#111111'},
  {id: 'sepia', label: 'Sepya (Kindle)', shortLabel: 'Sepya', bg: '#FBF0D9', fg: '#5F4B32'},
  {id: 'night', label: 'Gece (Karanlık)', shortLabel: 'Gece', bg: '#121212', fg: '#E0E0E0'},
  {
    id: 'lowcontrast',
    label: 'Düşük Kontrast',
    shortLabel: 'Açık Gri',
    bg: '#E5E5E5',
    fg: '#222222',
  },
];

export function getStoredEpubSettings(): EpubSettings {
  try {
    const raw = window.localStorage.getItem(EPUB_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_EPUB_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EpubSettings>;

    const fontFamily: EpubFontId =
      parsed.fontFamily === 'bookerly' ||
      parsed.fontFamily === 'ember' ||
      parsed.fontFamily === 'georgia' ||
      parsed.fontFamily === 'merriweather' ||
      parsed.fontFamily === 'opendyslexic'
        ? parsed.fontFamily
        : DEFAULT_EPUB_SETTINGS.fontFamily;

    const rawSize = Number(parsed.fontSize);
    const fontSize = Number.isFinite(rawSize)
      ? Math.max(12, Math.min(32, Math.round(rawSize)))
      : DEFAULT_EPUB_SETTINGS.fontSize;

    const lineHeight: EpubLineHeight =
      parsed.lineHeight === 1.2 || parsed.lineHeight === 1.5 || parsed.lineHeight === 1.8
        ? parsed.lineHeight
        : DEFAULT_EPUB_SETTINGS.lineHeight;

    const margin: EpubMarginId =
      parsed.margin === 'narrow' || parsed.margin === 'medium' || parsed.margin === 'wide'
        ? parsed.margin
        : DEFAULT_EPUB_SETTINGS.margin;

    const textAlign: EpubAlignId =
      parsed.textAlign === 'justify' || parsed.textAlign === 'left'
        ? parsed.textAlign
        : DEFAULT_EPUB_SETTINGS.textAlign;

    return {fontFamily, fontSize, lineHeight, margin, textAlign};
  } catch {
    return DEFAULT_EPUB_SETTINGS;
  }
}

export function saveEpubSettings(settings: EpubSettings): void {
  try {
    window.localStorage.setItem(EPUB_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export function getEpubFontOption(id: EpubFontId): EpubFontOption {
  return EPUB_FONT_OPTIONS.find((f) => f.id === id) ?? EPUB_FONT_OPTIONS[0];
}

export function getEpubMarginSpec(id: EpubMarginId) {
  return EPUB_MARGIN_OPTIONS.find((m) => m.id === id) ?? EPUB_MARGIN_OPTIONS[1];
}

/**
 * Generates CSS injected directly into each EPUB iframe document so selected
 * Kindle typography, font size, line height, margins, alignment and theme
 * override embedded book styles immediately with !important without reloading.
 */
export function buildEpubIframeOverrideCss(theme: ThemeMode, settings: EpubSettings): string {
  const palette = EPUB_THEME_PALETTES[theme] ?? EPUB_THEME_PALETTES.sepia;
  const font = getEpubFontOption(settings.fontFamily);
  const margin = getEpubMarginSpec(settings.margin);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400&family=Merriweather:ital,wght@0,400;0,700;1,400&display=swap');

@font-face {
  font-family: "Bookerly";
  src: local("Bookerly"), local("Bookerly Regular"),
       url("${origin}/fonts/Bookerly-Regular.woff2") format("woff2"),
       url("${origin}/fonts/Bookerly-Regular.ttf") format("truetype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "Bookerly";
  src: local("Bookerly Bold"),
       url("${origin}/fonts/Bookerly-Bold.woff2") format("woff2"),
       url("${origin}/fonts/Bookerly-Bold.ttf") format("truetype");
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "Amazon Ember";
  src: local("Amazon Ember"), local("Amazon Ember Regular"),
       url("${origin}/fonts/AmazonEmber-Regular.woff2") format("woff2"),
       url("${origin}/fonts/AmazonEmber-Regular.ttf") format("truetype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "Amazon Ember";
  src: local("Amazon Ember Bold"),
       url("${origin}/fonts/AmazonEmber-Bold.woff2") format("woff2"),
       url("${origin}/fonts/AmazonEmber-Bold.ttf") format("truetype");
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "OpenDyslexic";
  src: local("OpenDyslexic"), local("OpenDyslexic3"),
       url("${origin}/fonts/OpenDyslexic-Regular.woff2") format("woff2"),
       url("https://cdn.jsdelivr.net/gh/antijingoist/opendyslexic@master/compiled/OpenDyslexic-Regular.woff2") format("woff2"),
       url("https://cdn.jsdelivr.net/npm/open-dyslexic@1.0.3/otf/OpenDyslexic-Regular.otf") format("opentype");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "OpenDyslexic";
  src: local("OpenDyslexic Bold"), local("OpenDyslexic3 Bold"),
       url("${origin}/fonts/OpenDyslexic-Bold.woff2") format("woff2"),
       url("https://cdn.jsdelivr.net/gh/antijingoist/opendyslexic@master/compiled/OpenDyslexic-Bold.woff2") format("woff2"),
       url("https://cdn.jsdelivr.net/npm/open-dyslexic@1.0.3/otf/OpenDyslexic-Bold.otf") format("opentype");
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}

html {
  background: ${palette.bg} !important;
  color: ${palette.fg} !important;
}

body {
  background: ${palette.bg} !important;
  color: ${palette.fg} !important;
  font-family: ${font.cssStack} !important;
  font-size: ${settings.fontSize}px !important;
  line-height: ${settings.lineHeight} !important;
  text-align: ${settings.textAlign} !important;
  padding: ${margin.paddingVertical} ${margin.paddingHorizontal} !important;
  box-sizing: border-box !important;
  -webkit-font-smoothing: antialiased !important;
  text-rendering: optimizeLegibility !important;
  user-select: text !important;
  -webkit-user-select: text !important;
}

body *:not(svg):not(path):not(code):not(pre) {
  font-family: ${font.cssStack} !important;
  color: ${palette.fg} !important;
  line-height: ${settings.lineHeight} !important;
  user-select: text !important;
  -webkit-user-select: text !important;
}

p, div, li, blockquote, dd, dt {
  text-align: ${settings.textAlign} !important;
  font-size: inherit !important;
  background-color: transparent !important;
}

p {
  margin-bottom: 0.72em !important;
}

h1, h2, h3, h4, h5, h6 {
  font-family: ${font.cssStack} !important;
  color: ${palette.fg} !important;
  text-align: ${settings.textAlign === 'justify' ? 'left' : settings.textAlign} !important;
  line-height: 1.3 !important;
}

a, a * {
  color: ${palette.link} !important;
}

img {
  max-width: 100% !important;
  height: auto !important;
}
`;
}
