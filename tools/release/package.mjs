#!/usr/bin/env node
/**
 * Release builder, ZIP packager, and automated portal checklist audit.
 * Usage:
 *   node tools/release/package.mjs web | itch | crazygames | all
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const RELEASE_DIR = path.join(ROOT, 'release');

const TARGET_OUT_DIR = {
  web: path.join(ROOT, 'dist'),
  itch: path.join(ROOT, 'dist-itch'),
  crazygames: path.join(ROOT, 'dist-crazygames'),
  ios: path.join(ROOT, 'dist-ios'),
};

const FORBIDDEN_STRINGS = [
  'apps.apple.com',
  'play.google.com',
  'requestFullscreen',
];

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results.sort();
}

function buildTarget(target) {
  const outDir = TARGET_OUT_DIR[target];
  if (!outDir) {
    throw new Error(`Unknown target: ${target}`);
  }

  console.log(`\n=== Building target: ${target} -> ${path.relative(ROOT, outDir)} ===`);
  fs.rmSync(outDir, { recursive: true, force: true });

  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'build', '--base=./', '--outDir', path.relative(ROOT, outDir)],
    {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        VITE_PLATFORM: target,
      },
    }
  );

  // Strip host-specific _headers and dev blockout GLB from portal/native bundles.
  if (target === 'itch' || target === 'crazygames' || target === 'ios') {
    for (const rel of ['_headers', path.join('assets', 'blockout.glb')]) {
      fs.rmSync(path.join(outDir, rel), { force: true });
    }
  }

  let zipPath = null;
  if (target === 'itch' || target === 'crazygames') {
    fs.mkdirSync(RELEASE_DIR, { recursive: true });
    zipPath = path.join(RELEASE_DIR, `partial-sea-view-${target}.zip`);
    fs.rmSync(zipPath, { force: true });
    execFileSync('/usr/bin/zip', ['-r', '-q', zipPath, '.'], {
      cwd: outDir,
      stdio: 'inherit',
    });
  }

  auditTarget(target, outDir, zipPath);
}

function auditTarget(target, outDir, zipPath) {
  const errors = [];
  const files = walkFiles(outDir);

  // 1. index.html at root.
  const indexHtmlPath = path.join(outDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    errors.push('Missing index.html at build root.');
  }

  // 2. File count <= 1500.
  if (files.length > 1500) {
    errors.push(`File count ${files.length} exceeds 1500 limit.`);
  }

  // 3. Size limits & gzip critical download calculation.
  let totalBytes = 0;
  let maxFileBytes = 0;
  let maxFileRel = '';
  let criticalGzBytes = 0;

  for (const filePath of files) {
    const rel = path.relative(outDir, filePath).replaceAll(path.sep, '/');
    const buf = fs.readFileSync(filePath);
    totalBytes += buf.length;
    if (buf.length > maxFileBytes) {
      maxFileBytes = buf.length;
      maxFileRel = rel;
    }

    // Critical initial download excludes lazy PostHog chunk, unused blockout, privacy page, and OG image.
    const isLazyOrAux =
      rel.startsWith('assets/module-') ||
      rel === 'assets/blockout.glb' ||
      rel === 'privacy.html' ||
      rel === 'og-image.png' ||
      rel === '_headers';
    if (!isLazyOrAux) {
      criticalGzBytes += zlib.gzipSync(buf).length;
    }

    // Scan text bundles for forbidden store/fullscreen references.
    if (
      rel.endsWith('.html') ||
      rel.endsWith('.js') ||
      rel.endsWith('.css')
    ) {
      const content = buf.toString('utf8');
      for (const token of FORBIDDEN_STRINGS) {
        if (content.includes(token)) {
          errors.push(`Forbidden string "${token}" found in ${rel}`);
        }
      }
    }
  }

  if (maxFileBytes > 25 * 1024 * 1024) {
    errors.push(
      `Largest file ${maxFileRel} (${(maxFileBytes / 1024 / 1024).toFixed(2)} MiB) exceeds 25 MiB limit.`
    );
  }
  if (totalBytes > 50 * 1024 * 1024) {
    errors.push(
      `Total uncompressed size ${(totalBytes / 1024 / 1024).toFixed(2)} MiB exceeds 50 MiB limit.`
    );
  }
  if (criticalGzBytes > 20 * 1024 * 1024) {
    errors.push(
      `Critical initial gzip ${(criticalGzBytes / 1024 / 1024).toFixed(2)} MiB exceeds 20 MiB hard limit.`
    );
  }

  // 4. Zero root-relative URLs in HTML files + SDK script checks.
  for (const htmlRel of ['index.html', 'privacy.html']) {
    const htmlPath = path.join(outDir, htmlRel);
    if (!fs.existsSync(htmlPath)) continue;
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (/(?:src|href)=["']\/(?!\/)/.test(html)) {
      errors.push(`Root-relative src/href found in ${htmlRel}`);
    }

    if (htmlRel === 'index.html') {
      const hasCgSdk = html.includes('sdk.crazygames.com/crazygames-sdk-v3.js');
      const externalScripts = [
        ...html.matchAll(/<script[^>]+src=["'](https?:\/\/[^"']+)["']/gi),
      ].map((m) => m[1]);

      if (target === 'crazygames' && !hasCgSdk) {
        errors.push('CrazyGames build is missing crazygames-sdk-v3.js script tag.');
      }
      if (target !== 'crazygames' && externalScripts.length > 0) {
        errors.push(
          `${target} build must not contain third-party <script> tags: ${externalScripts.join(', ')}`
        );
      }
    }
  }

  // 5. Verify ZIP root contains index.html.
  if (zipPath) {
    const listing = execFileSync('/usr/bin/unzip', ['-Z1', zipPath], {
      encoding: 'utf8',
    });
    const entries = listing
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!entries.includes('index.html')) {
      errors.push(`ZIP ${path.relative(ROOT, zipPath)} does not contain index.html at root.`);
    }
  }

  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
  const maxMb = (maxFileBytes / (1024 * 1024)).toFixed(2);
  const critGzMb = (criticalGzBytes / (1024 * 1024)).toFixed(2);
  const zipInfo = zipPath
    ? ` | zip=${(fs.statSync(zipPath).size / (1024 * 1024)).toFixed(2)} MiB`
    : '';
  console.log(
    `AUDIT[${target}] files=${files.length} total=${totalMb} MiB max=${maxFileRel}(${maxMb} MiB) critical_gz=${critGzMb} MiB${zipInfo}`
  );

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`AUDIT FAIL [${target}]: ${err}`);
    }
    process.exit(1);
  }
  console.log(`AUDIT PASS [${target}]`);
}

const arg = (process.argv[2] || 'all').trim().toLowerCase();
const targets = arg === 'all' ? ['web', 'itch', 'crazygames'] : [arg];
for (const target of targets) {
  buildTarget(target);
}
