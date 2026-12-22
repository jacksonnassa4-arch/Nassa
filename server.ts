import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import helmet from 'helmet';
import cors from 'cors';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: false,
  })
);

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
if (process.env.APP_URL) {
  configuredOrigins.push(process.env.APP_URL.trim());
}

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    let sameHost = false;
    if (origin && host) {
      try {
        sameHost = new URL(origin).host === host;
      } catch {
        // Ignore invalid origin URL
      }
    }

    const allowed =
      !origin ||
      process.env.NODE_ENV !== 'production' ||
      sameHost ||
      configuredOrigins.includes(origin);

    if (allowed) {
      callback(null, { origin: true, credentials: true });
    } else {
      callback(new Error('Kikoa hiki kimezuiwa na sera ya usalama ya CORS.'));
    }
  })
);

if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    const proto = req.headers['x-forwarded-proto'];
    if (proto && proto !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

let port = 3000;
const portArgIndex = process.argv.indexOf('--port');
if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
  port = Number(process.argv[portArgIndex + 1]);
} else if (process.env.DEFAULT_APP_PORT) {
  port = Number(process.env.DEFAULT_APP_PORT);
} else if (process.env.APP_PORT) {
  port = Number(process.env.APP_PORT);
} else if (process.env.PORT && process.env.PORT !== '8080') {
  port = Number(process.env.PORT);
}

app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, backend: 'firebase' });
});

async function start() {
  const distPath = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distPath, 'index.html');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(indexHtmlPath);

  if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Microfinance SaaS server listening on port ${port}`);
  });

  const cleanup = () => {
    server.close(() => process.exit(0));
  };

  process.on('SIGTERM', cleanup);
  process.on('SIGINT', cleanup);
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
