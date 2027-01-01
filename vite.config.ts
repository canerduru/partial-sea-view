import { defineConfig } from 'vitest/config';

const htmlTransformPlugin = {
  name: 'psv-html-transform',
  transformIndexHtml(html: string) {
    let out = html;
    const siteUrl = (process.env.VITE_SITE_URL || '').trim().replace(/\/+$/, '');
    if (siteUrl) {
      out = out.replaceAll('./og-image.png', `${siteUrl}/og-image.png`);
    }
    if (process.env.VITE_PLATFORM === 'crazygames') {
      const tag =
        '    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js" defer></script>\n';
      out = out.replace('</head>', `${tag}  </head>`);
    }
    return out;
  },
};

export default defineConfig({
  base: './',
  plugins: [htmlTransformPlugin],
  build: {
    target: 'es2022',
    assetsDir: 'assets',
  },
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/bots/**/*.test.ts'],
    environment: 'node',
  },
});
