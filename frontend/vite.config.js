import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// In production the API lives on the same origin. Locally these servers pass it on.
const proxy = { '/api': 'http://localhost:3717' };

// SvelteKit recognises Svelte 4 by the source text of an empty function, "() {}".
// The production build reformats that to "() {\n}", so every page would fail with
// "$state is not defined". This lets the check accept both. Remove it with Svelte 5.
const recogniseSvelte4 = {
  name: 'recognise-svelte-4',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/runtime/client/state.svelte.js'))
      return { code: code.replace(String.raw`\{\}/.test(`, () => String.raw`\{\s*\}/.test(`), map: null };
  },
};

export default defineConfig({
  plugins: [recogniseSvelte4, sveltekit()],
  server: { proxy },
  preview: { proxy },
});
