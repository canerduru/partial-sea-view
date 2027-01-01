import { defineConfig } from 'vitest/config';

const crazyGamesSdkPlugin = {
  name: 'psv-crazygames-sdk-inject',
  transformIndexHtml(html: string) {
    if (process.env.VITE_PLATFORM !== 'crazygames') {
      return html;
    }
    const tag =
      '    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js" defer></script>\n';
    return html.replace('</head>', `${tag}  </head>`);
  },
};

export default defineConfig({
  base: './',
  plugins: [crazyGamesSdkPlugin],
  build: {
    target: 'es2022',
    assetsDir: 'assets',
  },
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/bots/**/*.test.ts'],
    environment: 'node',
  },
});
