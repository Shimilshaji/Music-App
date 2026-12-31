/** Scroll-in and tap animations. Content stays visible if any of this is unsupported. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!calm && 'IntersectionObserver' in window && Element.prototype.animate) {
  const ITEMS = '.track-card, .quick-tile, .track-row, .section-header';
  const TAPPABLE = '.track-card, .quick-tile, .track-row, .chip, .lang-chip, .nav-item, .play-btn, .icon-btn';
  const shown = new Set(); // items already animated, so re-renders do not flash
  const watched = new WeakSet();

  const reveal = new IntersectionObserver((entries) => {
    entries.filter((en) => en.isIntersecting).forEach((en, i) => {
      reveal.unobserve(en.target);
      en.target.animate(
        [{ opacity: 0, transform: 'translateY(28px) scale(0.94)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, delay: Math.min(i, 6) * 55, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
      );
    });
  }, { threshold: 0.12 });

  const watch = () => document.querySelectorAll(ITEMS).forEach((el) => {
    if (watched.has(el)) return;
    watched.add(el);
    const key = `${el.className.split(' ')[0]}:${el.dataset.trackId || el.textContent.trim().slice(0, 60)}`;
    if (shown.has(key)) return;
    shown.add(key);
    reveal.observe(el);
  });

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; watch(); });
  }).observe(document.body, { childList: true, subtree: true });
  watch();

  // Ripple where the finger taps
  document.addEventListener('click', (e) => {
    if (!e.target.closest(TAPPABLE) || (!e.clientX && !e.clientY)) return;
    const dot = document.createElement('span');
    dot.className = 'tap-ripple';
    dot.style.left = `${e.clientX}px`;
    dot.style.top = `${e.clientY}px`;
    document.body.appendChild(dot);
    dot.animate(
      [{ opacity: 0.45, transform: 'scale(0.2)' }, { opacity: 0, transform: 'scale(1.8)' }],
      { duration: 480, easing: 'ease-out' },
    ).onfinish = () => dot.remove();
  }, true);
}
