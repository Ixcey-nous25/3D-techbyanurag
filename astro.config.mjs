import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://labs.techbyanurag.me',
  vite: {
    plugins: [tailwindcss()],
  },
});
