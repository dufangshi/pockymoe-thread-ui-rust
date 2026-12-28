/** Status marks (styles/status-motion.css) appear at different moments, and each
 * would then draw its frames at its own times: thirty marks cost thirty times the
 * frames of one. Moving every start to the timeline's origin makes them share
 * frames. It runs once when a mark appears; there is no timer or observer. */
let installed = false;
export function installStatusMotion() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('animationstart', event => {
    if (!event.animationName.startsWith('status-') || !(event.target instanceof Element)) return;
    // `subtree` includes the element's own ::before and ::after.
    for (const animation of event.target.getAnimations?.({ subtree: event.pseudoElement !== '' }) ?? []) {
      if ((animation as CSSAnimation).animationName?.startsWith('status-') && animation.startTime !== 0) animation.startTime = 0;
    }
  }, { capture: true, passive: true });
}
