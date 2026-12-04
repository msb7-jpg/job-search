import path from 'node:path';
import { createRequire } from 'node:module';

const webRequire = createRequire(new URL('../web/package.json', import.meta.url));
const tailwindcss = webRequire('@tailwindcss/vite').default;

export default {
  root: path.resolve(import.meta.dirname, 'src'),
  publicDir: path.resolve(import.meta.dirname, 'public'),
  base: './',
  resolve: {
    alias: {
      tailwindcss: path.resolve(import.meta.dirname, '../web/node_modules/tailwindcss'),
    },
  },
  plugins: [tailwindcss()],
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(import.meta.dirname, 'src/popup.html'),
    },
  },
};
