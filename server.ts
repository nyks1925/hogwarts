import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_BOOK_BYTES = 10 * 1024 * 1024; // 10 MB safety limit
const MAX_COVER_BYTES = 2 * 1024 * 1024; // 2 MB safety limit
const FETCH_TIMEOUT_MS = 15000;

function isValidBookId(raw: string): boolean {
  return /^\d{1,7}$/.test(raw) && Number(raw) > 0;
}

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SayfaReader/1.0 (+public-domain-ebook-reader)',
      },
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

function stripGutenbergBoilerplate(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const startMatch = normalized.match(
    /\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i,
  );
  const endMatch = normalized.match(
    /\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i,
  );

  let body = normalized;
  if (startMatch && startMatch.index !== undefined) {
    body = body.slice(startMatch.index + startMatch[0].length);
  }
  if (endMatch && endMatch.index !== undefined) {
    const endIdx = body.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
    if (endIdx > 0) {
      body = body.slice(0, endIdx);
    }
  }

  return body.trim();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Safely proxy public-domain Project Gutenberg plain text by numeric book ID (no arbitrary URLs)
  app.get('/api/gutenberg/text/:id', async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!isValidBookId(id)) {
      res.status(400).json({error: 'Geçersiz kitap kimliği.'});
      return;
    }

    const candidates = [
      `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
      `https://www.gutenberg.org/files/${id}/${id}-0.txt`,
      `https://www.gutenberg.org/files/${id}/${id}.txt`,
    ];

    try {
      for (const candidateUrl of candidates) {
        const upstream = await fetchWithTimeout(candidateUrl);
        if (!upstream.ok) continue;

        const contentLength = Number(upstream.headers.get('content-length') || 0);
        if (contentLength > MAX_BOOK_BYTES) {
          res.status(413).json({error: 'Kitap dosyası çok büyük.'});
          return;
        }

        const rawBytes = await upstream.arrayBuffer();
        if (rawBytes.byteLength > MAX_BOOK_BYTES) {
          res.status(413).json({error: 'Kitap dosyası çok büyük.'});
          return;
        }

        const decoder = new TextDecoder('utf-8', {fatal: false});
        const decoded = decoder.decode(rawBytes);
        const cleaned = stripGutenbergBoilerplate(decoded);

        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.json({id: Number(id), text: cleaned || decoded.trim()});
        return;
      }

      res.status(404).json({error: 'Bu kitabın okunabilir düz metin sürümü bulunamadı.'});
    } catch {
      res.status(502).json({error: 'Kitap içeriği indirilirken bağlantı hatası oluştu.'});
    }
  });

  // Safely proxy Project Gutenberg cover JPEG by numeric book ID so covers can be cached offline
  app.get('/api/gutenberg/cover/:id', async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!isValidBookId(id)) {
      res.status(400).end();
      return;
    }

    const coverUrl = `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`;
    try {
      const upstream = await fetchWithTimeout(coverUrl, 10000);
      if (!upstream.ok) {
        res.status(404).end();
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(404).end();
        return;
      }
      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength > MAX_COVER_BYTES) {
        res.status(413).end();
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(Buffer.from(bytes));
    } catch {
      res.status(502).end();
    }
  });

  // Safely resolve and stream a real public PDF from Internet Archive via full metadata JSON
  app.get('/api/archive/pdf/:identifier', async (req, res) => {
    const identifier = String(req.params.identifier ?? '');
    if (!/^[a-zA-Z0-9._-]{1,180}$/.test(identifier)) {
      res.status(400).json({error: 'Geçersiz kitap tanımlayıcısı.'});
      return;
    }

    const PROTECTED_MSG =
      'Bu kitap telif korumalı olduğu için PDF olarak indirilemiyor, başka bir kitap seçin';
    const MAX_PDF_BYTES = 200 * 1024 * 1024; // 200 MB limit for browser IndexedDB storage
    const MIN_PREFERRED_PDF_BYTES = 1 * 1024 * 1024; // Prefer readable PDFs over 1 MB

    try {
      // 1. Fetch full metadata JSON: https://archive.org/metadata/{identifier}
      const metaRes = await fetchWithTimeout(
        `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
        8000,
      );

      if (!metaRes.ok) {
        res.status(404).json({error: PROTECTED_MSG});
        return;
      }

      const metaJson = (await metaRes.json()) as {
        metadata?: {
          'access-restricted-item'?: boolean | string;
          collection?: string | string[];
        };
        files?: Array<{
          name?: string;
          source?: string;
          format?: string;
          size?: string;
          private?: boolean | string;
        }>;
      };

      const isRestricted =
        metaJson.metadata?.['access-restricted-item'] === true ||
        metaJson.metadata?.['access-restricted-item'] === 'true';

      const collections = Array.isArray(metaJson.metadata?.collection)
        ? metaJson.metadata.collection
        : typeof metaJson.metadata?.collection === 'string'
          ? [metaJson.metadata.collection]
          : [];
      const inLibraryOnly = collections.some((c) => c.toLowerCase() === 'inlibrary');

      const allPdfFiles = (metaJson.files ?? []).filter(
        (f): f is {name: string; source?: string; format?: string; size?: string; private?: boolean | string} =>
          typeof f.name === 'string' && f.name.toLowerCase().endsWith('.pdf'),
      );

      const publicPdfFiles = allPdfFiles.filter(
        (f) => f.private !== true && f.private !== 'true',
      );

      if (isRestricted && publicPdfFiles.length === 0) {
        res.status(403).json({error: PROTECTED_MSG});
        return;
      }

      if (publicPdfFiles.length === 0) {
        res.status(inLibraryOnly || allPdfFiles.length > 0 ? 403 : 404).json({
          error: PROTECTED_MSG,
        });
        return;
      }

      // Selection priority:
      // 1. Smallest readable public PDF with size >= 1 MB and <= 200 MB
      // 2. Smallest public PDF with size > 0 and <= 200 MB (when no >= 1 MB file exists)
      // 3. Any remaining public PDF
      // Tie-breaker: prefer non-_text.pdf, then source === "original"
      publicPdfFiles.sort((a, b) => {
        const getBucket = (file: typeof a) => {
          const size = Number(file.size || 0);
          if (size >= MIN_PREFERRED_PDF_BYTES && size <= MAX_PDF_BYTES) return 3;
          if (size > 0 && size <= MAX_PDF_BYTES) return 2;
          return 1;
        };
        const bucketDiff = getBucket(b) - getBucket(a);
        if (bucketDiff !== 0) return bucketDiff;

        const sizeA = Number(a.size || Infinity);
        const sizeB = Number(b.size || Infinity);
        if (sizeA !== sizeB) return sizeA - sizeB;

        const tieScore = (file: typeof a) => {
          const notTextDerived = !file.name.toLowerCase().includes('_text.pdf') ? 2 : 0;
          const isOriginal = file.source === 'original' ? 1 : 0;
          return notTextDerived + isOriginal;
        };
        return tieScore(b) - tieScore(a);
      });

      const selectedFile = publicPdfFiles[0];
      const targetFile = selectedFile.name;
      const encodedFile = targetFile
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
      const downloadUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedFile}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000);
      req.on('close', () => controller.abort());

      let pdfRes: Response;
      try {
        pdfRes = await fetch(downloadUrl, {
          signal: controller.signal,
          headers: {'User-Agent': 'SayfaReader/1.0 (+public-domain-pdf-reader)'},
          redirect: 'follow',
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (pdfRes.status === 401 || pdfRes.status === 403) {
        res.status(403).json({error: PROTECTED_MSG});
        return;
      }

      if (!pdfRes.ok || !pdfRes.body) {
        res.status(404).json({error: PROTECTED_MSG});
        return;
      }

      const contentType = (pdfRes.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        res.status(403).json({error: PROTECTED_MSG});
        return;
      }

      const declaredLength =
        Number(pdfRes.headers.get('content-length') || 0) ||
        Number(selectedFile.size || 0);

      if (declaredLength > MAX_PDF_BYTES) {
        res.status(413).json({
          error: 'Bu PDF dosyası çok büyük (200 MB üzeri). Daha küçük boyutlu bir kitap seçin.',
        });
        return;
      }

      const reader = pdfRes.body.getReader();
      const firstRead = await reader.read();
      if (firstRead.done || !firstRead.value || firstRead.value.byteLength === 0) {
        res.status(404).json({error: PROTECTED_MSG});
        return;
      }

      const magic = new TextDecoder('ascii').decode(firstRead.value.slice(0, 5));
      if (!magic.startsWith('%PDF')) {
        await reader.cancel().catch(() => {});
        res.status(403).json({error: PROTECTED_MSG});
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Archive-Filename', encodeURIComponent(targetFile));
      if (declaredLength > 0) {
        res.setHeader('Content-Length', String(declaredLength));
        res.setHeader('X-File-Size', String(declaredLength));
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');

      let totalWritten = firstRead.value.byteLength;
      res.write(Buffer.from(firstRead.value));

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        totalWritten += value.byteLength;
        if (totalWritten > MAX_PDF_BYTES) {
          await reader.cancel().catch(() => {});
          res.destroy();
          return;
        }
        res.write(Buffer.from(value));
      }

      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({
          error: 'PDF indirilirken bağlantı zaman aşımına uğradı veya sunucuya ulaşılamadı.',
        });
      } else {
        res.destroy();
      }
    }
  });

  // Proxy arbitrary PDF URL to bypass CORS and download up to 200 MB
  app.get('/api/proxy-pdf', async (req, res) => {
    const targetUrl = String(req.query.url ?? '');
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      res.status(400).json({error: 'Geçersiz PDF bağlantısı.'});
      return;
    }

    const MAX_PROXY_BYTES = 200 * 1024 * 1024;

    try {
      const pdfRes = await fetchWithTimeout(targetUrl, 45000);
      if (!pdfRes.ok || !pdfRes.body) {
        res.status(404).json({error: 'PDF dosyasına bu adresten ulaşılamadı.'});
        return;
      }

      const reader = pdfRes.body.getReader();
      const firstRead = await reader.read();
      if (firstRead.done || !firstRead.value || firstRead.value.byteLength === 0) {
        res.status(404).json({error: 'PDF dosyası boş döndü.'});
        return;
      }

      const magic = new TextDecoder('ascii').decode(firstRead.value.slice(0, 5));
      if (!magic.startsWith('%PDF')) {
        await reader.cancel().catch(() => {});
        res.status(403).json({error: 'Bu bağlantı geçerli bir PDF dosyası içermiyor.'});
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'public, max-age=86400');

      let totalWritten = firstRead.value.byteLength;
      res.write(Buffer.from(firstRead.value));

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        totalWritten += value.byteLength;
        if (totalWritten > MAX_PROXY_BYTES) {
          await reader.cancel().catch(() => {});
          res.destroy();
          return;
        }
        res.write(Buffer.from(value));
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({error: 'PDF indirilirken zaman aşımı oluştu.'});
      } else {
        res.destroy();
      }
    }
  });

  // Safely proxy Internet Archive book cover image
  app.get('/api/archive/cover/:identifier', async (req, res) => {
    const identifier = String(req.params.identifier ?? '');
    if (!/^[a-zA-Z0-9._-]{1,180}$/.test(identifier)) {
      res.status(400).end();
      return;
    }

    try {
      const upstream = await fetchWithTimeout(
        `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
        8000,
      );
      if (!upstream.ok) {
        res.status(404).end();
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(404).end();
        return;
      }
      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength > MAX_COVER_BYTES) {
        res.status(413).end();
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(Buffer.from(bytes));
    } catch {
      res.status(502).end();
    }
  });

  if (!IS_PROD) {
    // Gracefully unregister any legacy service workers in dev without client reloads
    const devKillSwHandler = (_req: express.Request, res: express.Response) => {
      res.type('application/javascript');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(`
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return caches.delete(k); }));
    }).then(function () {
      return self.registration.unregister();
    })
  );
});
`);
    };
    app.get('/dev-sw.js', devKillSwHandler);
    app.get('/sw.js', devKillSwHandler);

    process.env.DISABLE_HMR = 'true';
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Serve Vite's genuine client module with HMR WebSocket transport disabled
    // so proxy previews do not throw "WebSocket closed without opened." errors.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          /transport\.connect\(createHMRHandler\(handleMessage\)\);/g,
          '/* HMR WebSocket disabled in preview proxy */',
        );
        res.type('application/javascript');
        res.setHeader('Cache-Control', 'no-store');
        res.send(safeCode);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sayfa server listening on http://localhost:${PORT}`);
  });
}

void startServer();
