import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://visualize.techbyanurag.me',
  vite: {
    plugins: [tailwindcss()],
  },
});
