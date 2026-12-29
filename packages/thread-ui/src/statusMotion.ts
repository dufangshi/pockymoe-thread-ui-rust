let installed = false;

const isStatus = (animation: Animation) => !!(animation as CSSAnimation).animationName?.startsWith('status-');

/** Starting at the timeline's origin puts every mark on one clock: rings turn
 * together, and thirty marks draw the same frames as one. It also resumes a
 * paused animation, and one still about to pause: a hidden page draws no frame
 * to complete the pause, and until then the mark keeps its start time. */
function set(mark: Animation) {
  if (document.hidden) mark.pause();
  else if (mark.startTime !== 0 || mark.playState !== 'running') mark.startTime = 0;
}

/** Keeps status marks (styles/status-motion.css) on one clock, and pauses them
 * while the page is hidden so that they cost nothing there. It sets no timer. */
export function installStatusMotion() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('animationstart', event => {
    if (!event.animationName.startsWith('status-') || !(event.target instanceof Element)) return;
    // `subtree` includes the element's own ::before and ::after.
    for (const animation of event.target.getAnimations?.({ subtree: event.pseudoElement !== '' }) ?? []) if (isStatus(animation)) set(animation);
  }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    for (const animation of document.getAnimations?.() ?? []) if (isStatus(animation)) set(animation);
  });
}
