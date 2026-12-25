// Keep the actual text in the document for selection, find, and accessibility.
// Only skip layout after a settled history has real sizes to reserve.
const MIN_VIEWPORTS = 8;
const SETTLE_MS = 200;

export function observeTurnRendering(
  container: HTMLElement,
  content: HTMLElement,
  canRestore: () => boolean,
) {
  if (typeof ResizeObserver === 'undefined' || typeof CSS === 'undefined' ||
      !CSS.supports?.('content-visibility', 'auto') ||
      !CSS.supports('contain-intrinsic-block-size', 'auto 1px')) return;

  let timer: number | undefined;
  let width = content.clientWidth;
  let marker: { row: HTMLElement; offset: number } | undefined;
  const rows = () => content.querySelectorAll<HTMLElement>('.thread-graph-message-list > [data-timeline-turn]');
  const reset = (row: HTMLElement) => {
    row.removeAttribute('data-measured-turn');
    row.style.removeProperty('contain-intrinsic-block-size');
  };
  const clear = () => content.querySelectorAll<HTMLElement>('[data-measured-turn]').forEach(reset);

  function remember() {
    if (!width || width !== content.clientWidth) return;
    marker = undefined;
    if (!canRestore()) return;
    const rect = container.getBoundingClientRect();
    const row = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 24)
      ?.closest<HTMLElement>('[data-timeline-turn]');
    if (row && content.contains(row)) {
      marker = { row, offset: row.getBoundingClientRect().top - rect.top };
    }
  }

  function measure() {
    if (!width || !container.clientHeight) return;
    if (container.scrollHeight < MIN_VIEWPORTS * container.clientHeight) {
      clear();
      return;
    }
    const sizes = new Map<HTMLElement, string>();
    for (const row of rows()) {
      if (!row.hasAttribute('data-settled-turn') || row.hasAttribute('data-measured-turn')) continue;
      // CSS height is unscaled even when Settings applies chat zoom.
      const height = getComputedStyle(row).height;
      if (parseFloat(height) > 0) sizes.set(row, height);
    }
    for (const [row, height] of sizes) {
      row.style.setProperty('contain-intrinsic-block-size', `auto ${height}`);
      row.setAttribute('data-measured-turn', '');
    }
    remember();
  }

  function invalidate(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const row = target.closest<HTMLElement>('[data-measured-turn]');
    if (!row || !content.contains(row)) return;
    reset(row);
    window.clearTimeout(timer);
    timer = window.setTimeout(measure, SETTLE_MS);
  }
  // A skipped turn cannot report its new size when expanded, replaced with
  // details, or when an image finishes loading. Unskip only that turn.
  const mutations = new MutationObserver(records => {
    for (const record of records) invalidate(record.target);
  });
  mutations.observe(content, { childList: true, subtree: true, attributeFilter: ['aria-expanded'] });
  const loaded = (event: Event) => invalidate(event.target);
  content.addEventListener('load', loaded, true);
  const moving = () => { if (marker && width === content.clientWidth) marker = undefined; };
  container.addEventListener('scroll', moving);
  const observer = new ResizeObserver(() => {
    window.clearTimeout(timer);
    const next = content.clientWidth;
    if (next !== width) {
      width = next;
      const saved = marker;
      marker = undefined;
      // Reflow at the new width, including offscreen turns. Leave follow-tail,
      // search, ongoing scrolling and explicit anchor restoration to the timeline.
      clear();
      if (width && saved && content.contains(saved.row) && canRestore()) {
        const delta = saved.row.getBoundingClientRect().top - container.getBoundingClientRect().top - saved.offset;
        container.scrollTop += delta;
      }
    }
    if (width) timer = window.setTimeout(measure, SETTLE_MS);
  });
  observer.observe(content);
  container.addEventListener('scrollend', remember);
  return () => {
    observer.disconnect();
    mutations.disconnect();
    content.removeEventListener('load', loaded, true);
    container.removeEventListener('scroll', moving);
    window.clearTimeout(timer);
    container.removeEventListener('scrollend', remember);
    clear();
  };
}
