let observer: IntersectionObserver | undefined;
let preference: MediaQueryList | undefined;

function revealAll() {
  observer?.disconnect();
  observer = undefined;
  document.querySelectorAll('[data-about-pending]').forEach((node) => {
    node.removeAttribute('data-about-pending');
  });
}

/** Only offscreen content is hidden, and only when the observer is available. */
export function initializeAboutMotion() {
  revealAll();
  preference?.removeEventListener('change', initializeAboutMotion);
  if (!document.querySelector('[data-about-page]')) return;
  preference = window.matchMedia('(prefers-reduced-motion: no-preference)');
  preference.addEventListener('change', initializeAboutMotion);
  if (!preference.matches || !('IntersectionObserver' in window)) return;
  observer = new IntersectionObserver(
    (entries, current) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.removeAttribute('data-about-pending');
        entry.target.setAttribute('data-about-revealed', '');
        current.unobserve(entry.target);
      });
    },
    { threshold: 0, rootMargin: '0px 0px 24px 0px' }
  );
  document
    .querySelectorAll<HTMLElement>('[data-about-page] [data-about-reveal]')
    .forEach((node) => {
      if (node.hasAttribute('data-about-revealed')) return;
      if (node.getBoundingClientRect().top <= window.innerHeight + 24) {
        node.setAttribute('data-about-revealed', '');
        return;
      }
      node.setAttribute('data-about-pending', '');
      observer?.observe(node);
    });
}

document.addEventListener('astro:before-swap', revealAll);
