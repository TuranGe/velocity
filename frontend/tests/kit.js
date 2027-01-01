// Lets tests import stores: resolves what SvelteKit otherwise provides.
import { register } from 'node:module';

const lib = new URL('../src/lib/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(name, context, next) {
    if (name === '$app/environment') return { url: 'data:text/javascript,export const browser = false', shortCircuit: true };
    return next(name.startsWith('$lib/') ? ${JSON.stringify(lib)} + name.slice(5) + '.js' : name, context);
  }
`));
