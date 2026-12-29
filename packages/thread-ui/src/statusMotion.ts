/** The beat of styles/status-motion.css: marks move for MOVE ms, then hold. */
const BEAT = 3000;
const MOVE = 300;
/** The last frame of a movement must be drawn before the marks are paused. */
const SETTLE = 30;

const marks = new Set<Animation>();
let timer: ReturnType<typeof setTimeout> | undefined;
let installed = false;

/** Time within the beat. Not `document.timeline.currentTime`: a page that draws
 * no frames may keep that at its last frame. Both count from the same origin. */
const phase = () => performance.now() % BEAT;
const moving = () => phase() < MOVE + SETTLE;

/** Starting at the timeline's origin puts every mark on one clock, so thirty
 * marks draw the same frames as one. It also resumes a paused animation. */
function set(mark: Animation, move: boolean) {
  if (!move) { if (mark.playState === 'running') mark.pause(); }
  else if (mark.startTime !== 0) mark.startTime = 0;
}

function step() {
  timer = undefined;
  if (document.hidden) return;
  const move = moving();
  for (const mark of marks) {
    // The mark left the page, or its status no longer moves.
    if (mark.playState === 'idle') marks.delete(mark);
    else set(mark, move);
  }
  // A timer may fire a moment early; 2 ms more keeps that from costing another round.
  if (marks.size) timer = setTimeout(step, (move ? MOVE + SETTLE : BEAT) - phase() + 2);
}

/** Lets the browser sleep between the movements of status marks. Two timers a
 * beat serve every mark; none is set while the page shows no moving mark. */
export function installStatusMotion() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('animationstart', event => {
    if (!event.animationName.startsWith('status-') || !(event.target instanceof Element)) return;
    // `subtree` includes the element's own ::before and ::after.
    for (const animation of event.target.getAnimations?.({ subtree: event.pseudoElement !== '' }) ?? []) {
      if (marks.has(animation) || !(animation as CSSAnimation).animationName?.startsWith('status-')) continue;
      marks.add(animation);
      animation.startTime = 0;
      set(animation, moving());
    }
    if (timer === undefined) step();
  }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (timer === undefined) step(); });
}
