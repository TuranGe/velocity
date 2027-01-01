import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // Pages become static HTML. Addresses that aren't known at build time
    // (/profile/<username>) start from 200.html and render in the browser.
    adapter: adapter({ fallback: '200.html' })
  }
};

export default config;
