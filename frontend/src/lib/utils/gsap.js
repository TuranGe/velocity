import { browser } from '$app/environment';

let gsap;

export function reducedMotion() {
  return browser && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export async function initGSAP() {
  if (!browser) return {};
  const [core, { ScrollTrigger }] = await Promise.all([
    import('gsap'), import('gsap/ScrollTrigger')
  ]);
  gsap = core.gsap;
  gsap.registerPlugin(ScrollTrigger);
  return { gsap, ScrollTrigger };
}
