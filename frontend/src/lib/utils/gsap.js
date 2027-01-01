import { browser } from '$app/environment';

export function reducedMotion() {
  return browser && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export async function initGSAP() {
  if (!browser) return {};
  return import('gsap');
}
