import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

function resolveBuildMetadata(): { versionLabel: string; buildDate: string } {
  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as {
      version?: string;
    };
    if (pkg.version) {
      pkgVersion = pkg.version;
    }
  } catch {
    // Ignore missing package.json
  }

  let sha =
    (
      process.env.WORKERS_CI_COMMIT_SHA ||
      process.env.CF_PAGES_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      ''
    )
      .trim()
      .slice(0, 7);

  if (!sha) {
    try {
      sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      sha = '';
    }
  }

  const now = new Date();
  const buildDate = `${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const versionLabel = sha ? `v${pkgVersion} (${sha})` : `v${pkgVersion}`;
  return { versionLabel, buildDate };
}

function stampImpressumPlugin(): Plugin {
  let outDir = 'dist';
  let publicDir = 'public';

  const applyTokens = (html: string): string => {
    const { versionLabel, buildDate } = resolveBuildMetadata();
    return html
      .replace(/__APP_VERSION__/g, versionLabel)
      .replace(/__BUILD_DATE__/g, buildDate);
  };

  return {
    name: 'stamp-impressum-build-info',
    configResolved(config) {
      outDir = config.build.outDir;
      publicDir = config.publicDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? '').split('?')[0];
        if (cleanUrl === '/impressum.html') {
          const srcPath = path.resolve(publicDir, 'impressum.html');
          if (fs.existsSync(srcPath)) {
            const stamped = applyTokens(fs.readFileSync(srcPath, 'utf8'));
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(stamped);
            return;
          }
        }
        next();
      });
    },
    closeBundle() {
      const target = path.resolve(outDir, 'impressum.html');
      if (fs.existsSync(target)) {
        const raw = fs.readFileSync(target, 'utf8');
        fs.writeFileSync(target, applyTokens(raw), 'utf8');
      }
    },
  };
}

export default defineConfig({
  // Relative base so the build works under any hosting path (e.g. GitHub Pages /<repo>/).
  base: './',
  plugins: [stampImpressumPlugin()],
  server: {
    host: true,
    port: 5173
  },
  test: {
    environment: 'node'
  }
});
