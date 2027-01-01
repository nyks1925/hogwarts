import JSZip from 'jszip';

declare global {
  interface Window {
    JSZip?: any;
  }
}

type EpubFactory = (bookData: ArrayBuffer | string, options?: any) => any;

let epubLoaderPromise: Promise<EpubFactory> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function loadBundledEpubLib(): Promise<EpubFactory> {
  if (typeof window !== 'undefined' && !window.JSZip) {
    window.JSZip = JSZip;
  }

  const mod: any = await import('epubjs');
  const candidate = mod?.default ?? mod?.ePub ?? mod;
  const globalEpub = typeof window !== 'undefined' ? (window as any).ePub : undefined;
  const factory: EpubFactory | undefined =
    typeof candidate === 'function'
      ? candidate
      : typeof candidate?.default === 'function'
        ? candidate.default
        : typeof globalEpub === 'function'
          ? globalEpub
          : undefined;

  if (!factory) {
    throw new Error('EPUB okuyucu motoru başlatılamadı.');
  }

  if (typeof window !== 'undefined' && typeof (window as any).ePub !== 'function') {
    (window as any).ePub = factory;
  }

  return factory;
}

export function getEpubLib(): Promise<EpubFactory> {
  if (typeof window !== 'undefined' && typeof (window as any).ePub === 'function') {
    if (!window.JSZip) window.JSZip = JSZip;
    return Promise.resolve((window as any).ePub as EpubFactory);
  }

  if (!epubLoaderPromise) {
    epubLoaderPromise = withTimeout(
      loadBundledEpubLib(),
      15000,
      'EPUB okuyucu motoru yüklenirken zaman aşımına uğradı.',
    ).catch((err) => {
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

function resolveZipPath(baseDir: string, relativePath: string): string {
  const cleaned = relativePath.split('#')[0].split('?')[0].trim();
  const decoded = (() => {
    try {
      return decodeURIComponent(cleaned);
    } catch {
      return cleaned;
    }
  })();

  if (decoded.startsWith('/')) {
    return decoded.replace(/^\/+/, '');
  }

  const combined = baseDir ? `${baseDir}/${decoded}` : decoded;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function findZipEntry(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;

  const normalized = targetPath.replace(/^\/+/, '').toLowerCase();
  let matched: JSZip.JSZipObject | null = null;
  zip.forEach((relativePath, file) => {
    if (matched || file.dir) return;
    if (relativePath.replace(/^\/+/, '').toLowerCase() === normalized) {
      matched = file;
    }
  });
  return matched;
}

function getFirstText(doc: Document, localName: string): string | null {
  const nodes = doc.getElementsByTagName('*');
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (el.localName === localName || el.nodeName.toLowerCase().endsWith(`:${localName}`)) {
      const text = el.textContent?.trim();
      if (text) return text;
    }
  }
  return null;
}

function guessImageMime(path: string, declaredType?: string | null): string {
  if (declaredType && declaredType.startsWith('image/')) return declaredType;
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

async function parseEpubArchive(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{title: string; author?: string; totalPages: number; coverDataUrl: string | null}> {
  const defaultTitle =
    fileName.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ').trim() || 'Adsız EPUB Kitap';

  const zip = await JSZip.loadAsync(buffer.slice(0));
  const parser = new DOMParser();

  // 1) Locate OPF package file via META-INF/container.xml
  let opfPath: string | null = null;
  const containerEntry = findZipEntry(zip, 'META-INF/container.xml');
  if (containerEntry) {
    const containerXml = await containerEntry.async('text');
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootfiles = containerDoc.getElementsByTagName('*');
    for (let i = 0; i < rootfiles.length; i += 1) {
      const el = rootfiles[i];
      if (el.localName === 'rootfile') {
        const candidate = el.getAttribute('full-path');
        if (candidate) {
          opfPath = candidate.replace(/^\/+/, '');
          break;
        }
      }
    }
  }

  // Fallback: pick first .opf file anywhere in the archive
  if (!opfPath) {
    zip.forEach((relativePath, file) => {
      if (!opfPath && !file.dir && relativePath.toLowerCase().endsWith('.opf')) {
        opfPath = relativePath;
      }
    });
  }

  let title = defaultTitle;
  let author = 'Bilinmeyen Yazar';
  let totalPages = 40;
  let coverDataUrl: string | null = null;

  const opfEntry = opfPath ? findZipEntry(zip, opfPath) : null;
  if (opfEntry && opfPath) {
    const opfXml = await opfEntry.async('text');
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');

    const parsedTitle = getFirstText(opfDoc, 'title');
    if (parsedTitle) title = parsedTitle;

    const parsedAuthor = getFirstText(opfDoc, 'creator');
    if (parsedAuthor) author = parsedAuthor;

    // Count spine items for approximate page estimate
    let spineCount = 0;
    const allEls = opfDoc.getElementsByTagName('*');
    let coverMetaId: string | null = null;

    interface ManifestItem {
      id: string;
      href: string;
      mediaType: string;
      properties: string;
    }
    const manifestItems: ManifestItem[] = [];

    for (let i = 0; i < allEls.length; i += 1) {
      const el = allEls[i];
      const name = el.localName;
      if (name === 'itemref') {
        spineCount += 1;
      } else if (name === 'meta' && el.getAttribute('name') === 'cover') {
        coverMetaId = el.getAttribute('content');
      } else if (name === 'item') {
        const id = el.getAttribute('id') ?? '';
        const href = el.getAttribute('href') ?? '';
        const mediaType = el.getAttribute('media-type') ?? '';
        const properties = el.getAttribute('properties') ?? '';
        if (href) {
          manifestItems.push({id, href, mediaType, properties});
        }
      }
    }

    if (spineCount > 0) {
      totalPages = Math.max(25, spineCount * 6);
    }

    // Locate cover manifest item (EPUB 2 meta[name=cover], EPUB 3 properties=cover-image, or heuristic)
    const coverItem =
      (coverMetaId
        ? manifestItems.find(
            (item) => item.id === coverMetaId && item.mediaType.startsWith('image/'),
          )
        : undefined) ??
      manifestItems.find(
        (item) =>
          item.properties.split(/\s+/).includes('cover-image') &&
          item.mediaType.startsWith('image/'),
      ) ??
      manifestItems.find(
        (item) =>
          item.mediaType.startsWith('image/') &&
          (item.id.toLowerCase().includes('cover') || item.href.toLowerCase().includes('cover')),
      );

    if (coverItem) {
      const slashIdx = opfPath.lastIndexOf('/');
      const baseDir = slashIdx >= 0 ? opfPath.slice(0, slashIdx) : '';
      const coverPath = resolveZipPath(baseDir, coverItem.href);
      const coverEntry = findZipEntry(zip, coverPath);
      if (coverEntry) {
        try {
          const base64 = await coverEntry.async('base64');
          // Skip excessively large raw covers so IndexedDB metadata stays lightweight
          if (base64 && base64.length < 3_500_000) {
            const mime = guessImageMime(coverPath, coverItem.mediaType);
            coverDataUrl = `data:${mime};base64,${base64}`;
          }
        } catch {}
      }
    }
  } else {
    // Minimal fallback count if OPF is missing
    let htmlCount = 0;
    zip.forEach((relativePath, file) => {
      if (!file.dir && /\.(xhtml|html|htm)$/i.test(relativePath)) {
        htmlCount += 1;
      }
    });
    totalPages = Math.max(25, (htmlCount || 10) * 6);
  }

  return {title, author, totalPages, coverDataUrl};
}

/**
 * Extracts EPUB metadata, approximate page count, and embedded cover directly from the local ZIP archive
 * using bundled JSZip — zero external CDN dependency, fast, and immune to epub.js hanging on book.ready.
 */
export async function extractEpubInfoAndCover(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{title: string; author?: string; totalPages: number; coverDataUrl: string | null}> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Seçilen EPUB dosyası boş.');
  }

  return withTimeout(
    parseEpubArchive(buffer, fileName),
    15000,
    'EPUB dosyası ayrıştırılırken zaman aşımına uğradı. Dosya bozuk veya şifreli olabilir.',
  );
}
