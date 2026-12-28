declare global {
  interface Window {
    JSZip?: any;
    ePub?: (bookData: ArrayBuffer | string, options?: any) => any;
  }
}

const JSZIP_CDNS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
];

const EPUBJS_CDNS = [
  'https://cdnjs.cloudflare.com/ajax/libs/epub.js/0.3.93/epub.min.js',
  'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js',
];

let epubLoaderPromise: Promise<NonNullable<Window['ePub']>> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), {once: true});
      existing.addEventListener('error', () => reject(new Error(`Script yüklenemedi: ${src}`)), {once: true});
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Script yüklenemedi: ${src}`));
    document.head.appendChild(script);
  });
}

async function ensureSequentialLibraries(): Promise<NonNullable<Window['ePub']>> {
  // 1) Guarantee JSZip is loaded BEFORE EPUB.js
  if (!window.JSZip) {
    for (const url of JSZIP_CDNS) {
      try {
        await loadScript(url);
        if (window.JSZip) break;
      } catch {}
    }
  }

  if (!window.JSZip) {
    throw new Error('JSZip kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.');
  }

  // 2) Load EPUB.js after JSZip is ready
  if (!window.ePub) {
    for (const url of EPUBJS_CDNS) {
      try {
        await loadScript(url);
        if (window.ePub) break;
      } catch {}
    }
  }

  if (!window.ePub) {
    throw new Error('EPUB.js kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.');
  }

  return window.ePub;
}

export function getEpubLib(): Promise<NonNullable<Window['ePub']>> {
  if (typeof window !== 'undefined' && window.JSZip && window.ePub) {
    return Promise.resolve(window.ePub);
  }

  if (!epubLoaderPromise) {
    epubLoaderPromise = ensureSequentialLibraries().catch((err) => {
      epubLoaderPromise = null;
      throw err;
    });
  }

  return epubLoaderPromise;
}

const COVER_PALETTES: Array<[string, string, string]> = [
  ['#1E3A5F', '#2B5B84', '#F8FAFC'],
  ['#4A2C3A', '#7A435B', '#FFF5F7'],
  ['#244238', '#3B6B5A', '#F2FAF6'],
  ['#4A3728', '#78583E', '#FDF7F0'],
  ['#2F2A54', '#504788', '#F5F3FF'],
  ['#5C2E2E', '#8F4747', '#FEF2F2'],
  ['#1F3F42', '#33686D', '#F0FDFA'],
];

/**
 * Generates a crisp modern editorial cover image when an EPUB has no embedded cover.
 */
export function generateEpubFallbackCover(title: string, author?: string): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let hash = 0;
    for (let i = 0; i < title.length; i += 1) {
      hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
    }
    const [topColor, bottomColor, textColor] = COVER_PALETTES[hash % COVER_PALETTES.length];

    const gradient = ctx.createLinearGradient(0, 0, 400, 600);
    gradient.addColorStop(0, topColor);
    gradient.addColorStop(1, bottomColor);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 400, 600);

    // Subtle book spine shadow + geometric accent
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, 0, 20, 600);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(20, 0, 3, 600);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 34, 326, 532);

    // Format tag
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('EPUB E-KİTAP', 62, 74);

    // Accent bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillRect(62, 92, 46, 3);

    // Wrapped book title
    ctx.fillStyle = textColor;
    ctx.font = '700 32px Fraunces, Georgia, serif';
    const words = title.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= 278) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
      if (lines.length >= 6) break;
    }
    if (currentLine && lines.length < 6) lines.push(currentLine);

    let y = 170;
    for (const line of lines) {
      ctx.fillText(line, 62, y, 280);
      y += 42;
    }

    if (author && author.trim()) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(author.trim(), 62, 526, 280);
    }

    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  }
}

export async function extractEpubInfoAndCover(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{title: string; author?: string; totalPages: number; coverDataUrl: string | null}> {
  const ePub = await getEpubLib();
  const book = ePub(buffer);

  try {
    await book.ready;

    let title = fileName.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ').trim() || 'Adsız EPUB Kitap';
    let author = 'Bilinmeyen Yazar';

    try {
      const meta = await book.loaded.metadata;
      if (meta?.title && String(meta.title).trim()) title = String(meta.title).trim();
      if (meta?.creator && String(meta.creator).trim()) author = String(meta.creator).trim();
    } catch {}

    let coverDataUrl: string | null = null;
    try {
      const coverUrl = await book.coverUrl();
      if (coverUrl) {
        const resp = await fetch(coverUrl);
        if (resp.ok) {
          const blob = await resp.blob();
          coverDataUrl = await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
        }
      }
    } catch {}

    const spineCount = book.spine?.length || 40;
    const totalPages = Math.max(25, spineCount * 6);

    return {title, author, totalPages, coverDataUrl};
  } finally {
    try {
      book.destroy?.();
    } catch {}
  }
}
