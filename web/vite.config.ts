import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';

const repoResourcesDir = path.resolve(__dirname, '../resources');
const textures4kDir = path.resolve(__dirname, 'public/textures-4k');

const MIME: Record<string, string> = {
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.obj': 'text/plain; charset=utf-8',
  '.tab': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function serveFileWithRange(filePath: string, req: IncomingMessage, res: ServerResponse): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] ?? 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', total);
    res.statusCode = 200;
    res.end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : Math.max(0, total - Number.parseInt(match[2], 10));
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start > end || start >= total) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', end - start + 1);
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', total);
  fs.createReadStream(filePath).pipe(res);
}

const basePath = (process.env.VITE_BASE_PATH || '/').replace(/\/?$/, '/');

function resourcesMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const rawUrl = (req.url ?? '').split('?')[0];
  let rel: string | null = null;
  if (rawUrl.startsWith('/resources/')) {
    rel = decodeURIComponent(rawUrl.slice('/resources/'.length));
  } else if (basePath !== '/' && rawUrl.startsWith(`${basePath}resources/`)) {
    rel = decodeURIComponent(rawUrl.slice(`${basePath}resources/`.length));
  }
  if (rel === null) {
    next();
    return;
  }
  if (rel.includes('..') || path.isAbsolute(rel)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  // Prefer pre-downscaled 4K textures over 8K originals in ../resources/.
  if (!rel.includes('/')) {
    const candidate4k = path.resolve(textures4kDir, rel);
    if (candidate4k.startsWith(textures4kDir + path.sep) && fs.existsSync(candidate4k) && fs.statSync(candidate4k).isFile()) {
      serveFileWithRange(candidate4k, req, res);
      return;
    }
  }

  const target = path.resolve(repoResourcesDir, rel);
  if (!target.startsWith(repoResourcesDir + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }
  serveFileWithRange(target, req, res);
}

function solarResourcesPlugin(): Plugin {
  return {
    name: 'solar-resources-range',
    configureServer(server) {
      server.middlewares.use(resourcesMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(resourcesMiddleware);
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [solarResourcesPlugin()],
  server: {
    port: 5173,
    fs: { allow: ['..'] },
  },
  preview: {
    port: 4173,
  },
  test: {
    environment: 'node',
  },
});
