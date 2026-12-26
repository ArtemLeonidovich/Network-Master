import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { APP_NAME, APP_VERSION, UPDATE_CHECK_ENDPOINT } from './src/constants';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_DOWNLOAD_PREFIX =
  'https://github.com/ArtemLeonidovich/Network-Master/releases/download/';
const SAFE_SEMVER_RE = /^\d+\.\d+\.\d+$/;

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  assets?: GitHubAsset[];
}

function buildSafeExeFilename(version: string): string {
  const cleanApp = APP_NAME.replace(/\s+/g, '');
  const safeVer = SAFE_SEMVER_RE.test(version) ? version : APP_VERSION;
  return `${cleanApp} v${safeVer}.exe`;
}

async function createServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Same-origin download proxy so browsers strictly honor Content-Disposition
  // with the exact current version filename (e.g., "NetworkMaster v1.0.10.exe")
  // instead of falling back to GitHub's dot-sanitized asset name.
  app.get('/api/download-exe', async (req, res) => {
    try {
      const requestedRaw =
        typeof req.query.version === 'string' ? req.query.version.trim().replace(/^v/i, '') : '';
      const targetVersion = SAFE_SEMVER_RE.test(requestedRaw) ? requestedRaw : APP_VERSION;
      const downloadName = buildSafeExeFilename(targetVersion);

      if (req.method === 'HEAD') {
        const encoded = encodeURIComponent(downloadName);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${downloadName}"; filename*=UTF-8''${encoded}`
        );
        res.status(200).end();
        return;
      }

      const metaRes = await fetch(UPDATE_CHECK_ENDPOINT, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `NetworkMaster/${APP_VERSION}`,
        },
      });

      if (!metaRes.ok) {
        res.status(metaRes.status === 404 ? 404 : 502).json({
          error: 'No published EXE release found.',
        });
        return;
      }

      const release = (await metaRes.json()) as GitHubRelease;
      const exeAsset = (release.assets || []).find(
        (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe')
      );

      if (
        !exeAsset ||
        typeof exeAsset.browser_download_url !== 'string' ||
        !exeAsset.browser_download_url.startsWith(ALLOWED_DOWNLOAD_PREFIX)
      ) {
        res.status(404).json({ error: 'EXE asset is not available in the latest release.' });
        return;
      }

      const fileRes = await fetch(exeAsset.browser_download_url, {
        headers: {
          'User-Agent': `NetworkMaster/${APP_VERSION}`,
        },
        redirect: 'follow',
      });

      if (!fileRes.ok || !fileRes.body) {
        res.status(502).json({ error: 'Failed to retrieve release executable.' });
        return;
      }

      const encodedName = encodeURIComponent(downloadName);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${downloadName}"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader('Cache-Control', 'no-store');
      const contentLen = fileRes.headers.get('content-length');
      if (contentLen) {
        res.setHeader('Content-Length', contentLen);
      }

      const nodeStream = Readable.fromWeb(fileRes.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Download proxy error.' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void createServer();
