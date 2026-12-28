const PDFJS_VERSION = '3.11.174';
const PDFJS_WORKER_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.js`;
const PDFJS_SCRIPT_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.js`;

export interface PdfViewport {
  width: number;
  height: number;
  scale: number;
}

export interface PdfRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfTextLayerTask {
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfPageProxy {
  getViewport: (params: {scale: number; rotation?: number}) => PdfViewport;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
    transform?: number[];
  }) => PdfRenderTask;
  getTextContent: () => Promise<unknown>;
  cleanup?: () => void;
}

export interface PdfDocumentMetadata {
  info?: {
    Title?: string;
    Author?: string;
  };
}

export interface PdfDocumentProxy {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxy>;
  getMetadata: () => Promise<PdfDocumentMetadata>;
  destroy: () => Promise<void>;
}

export interface PdfLoadingTask {
  promise: Promise<PdfDocumentProxy>;
  destroy: () => Promise<void>;
}

export interface PdfJsLib {
  GlobalWorkerOptions: {
    workerSrc: string;
  };
  getDocument: (src: {data: ArrayBuffer | Uint8Array}) => PdfLoadingTask;
  renderTextLayer: (params: {
    textContentSource?: unknown;
    textContent?: unknown;
    container: HTMLElement;
    viewport: PdfViewport;
    textDivs?: HTMLElement[];
  }) => PdfTextLayerTask;
}

declare global {
  interface Window {
    pdfjsLib?: PdfJsLib;
  }
}

let pdfJsLoadPromise: Promise<PdfJsLib> | null = null;

export function getPdfJs(): Promise<PdfJsLib> {
  if (typeof window !== 'undefined' && window.pdfjsLib) {
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    }
    return Promise.resolve(window.pdfjsLib);
  }

  if (pdfJsLoadPromise) return pdfJsLoadPromise;

  pdfJsLoadPromise = new Promise<PdfJsLib>((resolve, reject) => {
    const startTime = Date.now();
    const timeoutMs = 15000;

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="pdf.min.js"]',
    );

    const finalize = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        resolve(window.pdfjsLib);
        return true;
      }
      return false;
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = PDFJS_SCRIPT_URL;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        if (!finalize()) {
          pdfJsLoadPromise = null;
          reject(new Error('PDF.js kütüphanesi başlatılamadı.'));
        }
      };
      script.onerror = () => {
        pdfJsLoadPromise = null;
        reject(new Error('PDF.js CDN üzerinden yüklenemedi. İnternet bağlantınızı kontrol edin.'));
      };
      document.head.appendChild(script);
      return;
    }

    const timer = window.setInterval(() => {
      if (finalize()) {
        window.clearInterval(timer);
      } else if (Date.now() - startTime > timeoutMs) {
        window.clearInterval(timer);
        pdfJsLoadPromise = null;
        reject(new Error('PDF.js CDN üzerinden yüklenemedi. İnternet bağlantınızı kontrol edin.'));
      }
    }, 80);
  });

  return pdfJsLoadPromise;
}

export function formatTitleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'Adsız Kitap';
}

function isUsefulPdfTitle(rawTitle: string | undefined): rawTitle is string {
  if (!rawTitle) return false;
  const trimmed = rawTitle.trim();
  if (trimmed.length < 2 || trimmed.length > 140) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'untitled' ||
    lower.startsWith('microsoft word') ||
    lower.startsWith('document') ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.indd')
  ) {
    return false;
  }
  return true;
}

/**
 * Checks whether a rendered canvas or image data consists mostly of a white/off-white
 * background with monochrome text (no colored illustration cover).
 */
export function isPlainWhiteOrTextPixels(data: Uint8ClampedArray, stride = 4): boolean {
  const totalPixels = Math.floor(data.length / 4);
  if (totalPixels === 0) return true;

  let samples = 0;
  let whiteOrPaperPixels = 0;
  let coloredPixels = 0;

  for (let i = 0; i < data.length; i += 4 * stride) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);

    samples += 1;
    if (r >= 228 && g >= 228 && b >= 222) {
      whiteOrPaperPixels += 1;
    }
    if (maxCh - minCh > 24) {
      coloredPixels += 1;
    }
  }

  if (samples === 0) return true;
  const whiteRatio = whiteOrPaperPixels / samples;
  const colorRatio = coloredPixels / samples;

  // Blank white page OR plain black/gray text on a bright white page
  return whiteRatio > 0.96 || (whiteRatio > 0.72 && colorRatio < 0.045);
}

export function isPlainWhiteOrTextImageElement(img: HTMLImageElement): boolean {
  try {
    const w = 48;
    const h = 72;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    return isPlainWhiteOrTextPixels(imageData.data, 1);
  } catch {
    return false;
  }
}

export async function extractPdfInfoAndCover(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{title: string; totalPages: number; coverDataUrl: string | null}> {
  const pdfjsLib = await getPdfJs();
  // Clone the buffer so PDF.js worker transfer cannot detach our IndexedDB copy
  const bytes = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({data: bytes});
  const pdfDoc = await loadingTask.promise;

  try {
    const totalPages = Math.max(1, pdfDoc.numPages);

    let title = formatTitleFromFileName(fileName);
    try {
      const meta = await pdfDoc.getMetadata();
      if (isUsefulPdfTitle(meta?.info?.Title)) {
        title = meta.info.Title.trim();
      }
    } catch {
      // Fallback gracefully to cleaned filename
    }

    let coverDataUrl: string | null = null;
    try {
      const page = await pdfDoc.getPage(1);
      const baseViewport = page.getViewport({scale: 1});
      const targetWidth = 480;
      const scale = Math.min(2, targetWidth / Math.max(baseViewport.width, 1));
      const viewport = page.getViewport({scale});

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const renderTask = page.render({
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;

        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        if (!isPlainWhiteOrTextPixels(imageData.data, 4)) {
          coverDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
      }

      page.cleanup?.();
    } catch {
      coverDataUrl = null;
    }

    return {title, totalPages, coverDataUrl};
  } finally {
    await pdfDoc.destroy().catch(() => {});
  }
}

export function calculateProgressPercent(currentPage: number, totalPages: number): number {
  if (totalPages <= 0) return 0;
  const clamped = Math.max(1, Math.min(totalPages, currentPage));
  if (clamped <= 1 && totalPages > 1) return Math.round((1 / totalPages) * 100);
  return Math.min(100, Math.round((clamped / totalPages) * 100));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
