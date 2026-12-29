import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { translate } from "../../i18n";
import { type PromptEditor, serializeEditorPrompt } from "./contentEditablePrompt";

function measurementCopy(editor: PromptEditor) {
  if (!(editor instanceof HTMLTextAreaElement)) return editor.cloneNode(true) as HTMLDivElement;
  const copy = document.createElement('div');
  copy.className = editor.className;
  copy.setAttribute('role', 'textbox');
  copy.textContent = editor.value + '\u200b';
  return copy;
}

/** Measure the rendered font and attachment chips against the *collapsed*
 * budget. The editor's current width/caret never decides the layout, avoiding
 * an expand/collapse feedback loop when the wide editor gains another row. */
export function promptExceedsCompactLine(
  editor: PromptEditor,
  group: HTMLElement,
  toolbar: HTMLElement,
) {
  const text = serializeEditorPrompt(editor);
  if (!text.trim() && !editor.querySelector('[data-segment-type="attachment"]'))
    return false;
  if (/[\r\n]/.test(text)) return true;
  const groupStyle = getComputedStyle(group);
  const scale = group.offsetWidth
    ? group.getBoundingClientRect().width / group.offsetWidth
    : 1;
  const gap = Number.parseFloat(groupStyle.columnGap) || 0;
  const padding =
    (Number.parseFloat(groupStyle.paddingLeft) || 0) +
    (Number.parseFloat(groupStyle.paddingRight) || 0);
  const available =
    group.getBoundingClientRect().width -
    toolbar.getBoundingClientRect().width -
    (gap + padding) * scale;
  // Hidden panes have no layout. Wait for ResizeObserver when they become visible.
  if (group.getBoundingClientRect().width <= 0) return false;
  const style = getComputedStyle(editor);
  const measurement = measurementCopy(editor);
  measurement.removeAttribute("role");
  measurement.removeAttribute("contenteditable");
  measurement.removeAttribute("id");
  measurement.setAttribute("aria-hidden", "true");
  measurement.inert = true;
  Object.assign(measurement.style, {
    position: "absolute",
    visibility: "hidden",
    pointerEvents: "none",
    width: "max-content",
    minWidth: "0",
    maxWidth: "none",
    height: "auto",
    minHeight: "0",
    maxHeight: "none",
    overflow: "visible",
    whiteSpace: "pre",
    padding: "0",
    margin: "0",
    border: "0",
    font: style.font,
    letterSpacing: style.letterSpacing,
    wordSpacing: style.wordSpacing,
    textTransform: style.textTransform,
    // The prompt is zoomed by the Text size setting; measure its line the same way.
    zoom: style.zoom || "1",
  });
  group.append(measurement);
  const width = measurement.getBoundingClientRect().width;
  measurement.remove();
  return width > Math.max(0, available) + 0.5 * scale;
}

/** The editor's own scale: rendered size over layout size (Text size zooms it). */
function editorScale(editor: HTMLElement) {
  return editor.offsetWidth ? editor.getBoundingClientRect().width / editor.offsetWidth : 1;
}

/** Lines the prompt takes once open, where it has the whole width of the group:
 *  a hidden copy of the editor laid out at that width. */
export function openPromptLines(editor: PromptEditor, group: HTMLElement) {
  const frame = editor.parentElement;
  const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight) || 0;
  if (!frame || !lineHeight) return 0;
  const scale = editorScale(editor);
  const groupStyle = getComputedStyle(group);
  const groupScale = group.offsetWidth ? group.getBoundingClientRect().width / group.offsetWidth : 1;
  const padding = (Number.parseFloat(groupStyle.paddingLeft) || 0) + (Number.parseFloat(groupStyle.paddingRight) || 0);
  const width = (group.getBoundingClientRect().width - padding * groupScale) / scale;
  if (width <= 0) return 0;
  const copy = measurementCopy(editor);
  copy.removeAttribute("contenteditable");
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "absolute", visibility: "hidden", pointerEvents: "none", left: "0", top: "0",
    width: `${width}px`, height: "auto", maxHeight: "none", overflow: "visible",
  });
  frame.append(copy);
  const lines = Math.round(copy.offsetHeight / lineHeight);
  copy.remove();
  return lines;
}

export function useCompactComposer(
  formRef: RefObject<HTMLFormElement | null>,
  enabled: boolean,
) {
  const [expanded, setExpanded] = useState(false);
  const focusOwner = useId();
  // React capture also reaches portals rendered by composer descendants.
  const ownedEvents = useRef(new WeakSet<Event>());
  const captureOwnedEvent = (event: FocusEvent | ReactPointerEvent) => {
    ownedEvents.current.add(event.nativeEvent);
  };
  useLayoutEffect(() => {
    const form = formRef.current;
    const editor = form?.querySelector<PromptEditor>(
      '[role="textbox"]:is(textarea, [contenteditable])',
    );
    const group = form?.querySelector<HTMLElement>('[data-slot="input-group"]');
    const toolbar = form?.querySelector<HTMLElement>(
      '[data-slot="input-group-addon"]',
    );
    if (!enabled || !form || !editor || !group || !toolbar) {
      setExpanded(false);
      return;
    }
    let frame = 0;
    let alive = true;
    const ownsTarget = (target: EventTarget | null) =>
      target instanceof Node &&
      (form.contains(target) ||
        (target instanceof Element &&
          target
            .closest("[data-composer-focus-owner]")
            ?.getAttribute("data-composer-focus-owner") === focusOwner));
    const ownsEvent = (event: Event) =>
      ownedEvents.current.has(event) || ownsTarget(event.target);
    let focusWithin = ownsTarget(document.activeElement);
    // Editing opens the composer: the text takes the whole width and the tools a
    // row along its foot. Folded, it is one line with only stop and send beside it.
    // It folds only on a deliberate move away: a tap on the conversation, or focus
    // landing on another control outside it while the prompt is empty. Losing focus
    // alone never folds it: pressing a button in its menus drops focus to the page
    // on iOS Safari, and folding then would hide the menu under the finger. While
    // one of its menus or panels is open it stays open; they are part of it.
    let opened = false;
    let pendingPointerEvent: PointerEvent | null = null;
    let followLastLine = false;
    let editPosition: { viewport: number; pending: boolean } | null = null;
    const releaseEditPosition = () => {
      editPosition = null;
      editor.style.removeProperty("--prompt-edit-height");
    };
    const stopFollowing = () => {
      followLastLine = false;
      releaseEditPosition();
    };
    const onNavigation = (event: Event) => {
      if (event instanceof KeyboardEvent && !event.isComposing && /^(Arrow|Home|End|Page)/.test(event.key)) stopFollowing();
    };
    const revealLastLine = () => {
      if (!followLastLine || !opened || document.activeElement !== editor) return;
      const bottom = editor.scrollHeight - editor.clientHeight;
      if (bottom <= 0 || bottom - editor.scrollTop <= 1) return;
      if (editor instanceof HTMLTextAreaElement) {
        const { selectionStart, selectionEnd, value } = editor;
        if (selectionStart === selectionEnd && (selectionEnd === value.length || value.slice(selectionEnd) === ' ')) {
          editor.scrollTop = bottom;
        }
        return;
      }
      const selection = window.getSelection();
      if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.focusNode)) return;
      const caret = selection.getRangeAt(0);
      const tail = caret.cloneRange();
      tail.setEnd(editor, editor.childNodes.length);
      if (tail.toString()) {
        const rect = caret.getBoundingClientRect?.();
        if (!rect?.height) return;
        const line = Number.parseFloat(getComputedStyle(editor).lineHeight);
        const offset = (rect.bottom - editor.getBoundingClientRect().top) / editorScale(editor);
        if (editor.scrollHeight - editor.scrollTop - offset > line / 2) return;
      }
      editor.scrollTop = bottom;
    };
    const rememberEditPosition = () => {
      if (!opened || document.activeElement !== editor) return;
      if (editPosition) {
        editPosition.pending = true;
        return;
      }
      const top = editor.scrollTop;
      if (top <= 0) return;
      const height = editor.scrollHeight;
      const viewport = editor.clientHeight;
      const line = Number.parseFloat(getComputedStyle(editor).lineHeight);
      if (height - viewport - top > line / 2) return;
      followLastLine = true;
      editor.style.setProperty("--prompt-edit-height", `${height}px`);
      editPosition = { viewport: editor.clientHeight, pending: true };
      schedule();
    };
    const onEditInput = (event: Event) => {
      followLastLine = true;
      if (editPosition) {
        editPosition.pending = event instanceof InputEvent && event.isComposing && !event.data;
      }
      schedule();
    };
    const restoreEditPosition = () => {
      const position = editPosition;
      if (position && !(position.pending && editor.dataset.imeComposing === "true" && editor.clientHeight === position.viewport)) {
        releaseEditPosition();
      }
      revealLastLine();
    };
    const measure = () => {
      if (!alive) return;
      if (editor instanceof HTMLTextAreaElement && !CSS.supports('field-sizing', 'content')) {
        const top = editor.scrollTop;
        editor.style.height = 'auto';
        editor.style.height = `${editor.scrollHeight}px`;
        editor.scrollTop = top;
      }
      restoreEditPosition();
      if (pendingPointerEvent) {
        if (ownsEvent(pendingPointerEvent)) focusWithin = true;
        pendingPointerEvent = null;
      }
      if (focusWithin || menuOpen()) opened = true;
      const next = opened;
      // Overflow only shows on the folded composer. While it is open (someone is
      // typing or dictating) nothing is measured: measuring lays out a copy of
      // the prompt beside it, on every keystroke, in the middle of whatever the
      // keyboard is doing.
      const overflowing = next
        ? form.hasAttribute("data-composer-overflow")
        : promptExceedsCompactLine(editor, group, toolbar);
      // Apply the fade only when real content exceeds the compact budget.
      form.toggleAttribute("data-composer-overflow", overflowing);
      // A composition (dictation, an IME's underlined candidates) only ever opens
      // the composer: folding it mid-word could cancel the composition.
      const composing = editor.dataset.imeComposing === "true";
      setExpanded((current) => (current === next || (composing && current) ? current : next));
      // A folded draft says how many more lines it has when open: wrapped lines
      // of a long paragraph count as well as new lines.
      const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight) || 0;
      const folded = form.dataset.composerLayout !== "expanded";
      const hiddenLines = overflowing && !next && folded && lineHeight > 0
        ? Math.max(0, openPromptLines(editor, group) - Math.max(1, Math.round(editor.clientHeight / lineHeight)))
        : 0;
      const inputFrame = editor.parentElement;
      if (inputFrame) {
        if (hiddenLines > 0) inputFrame.dataset.moreLines = translate("chat.moreLines", { value1: hiddenLines });
        else delete inputFrame.dataset.moreLines;
      }
      if (!next && !composing) {
        editor.scrollTop = 0;
        if (editor.parentElement) editor.parentElement.scrollTop = 0;
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // A tap on the folded composer opens it, and the open layout puts its tools
    // (send, the model) where the finger is. The rest of that tap (pointerup, the
    // phone's mousedown and click) lands after the layout changed, so it must not
    // press whatever is under the finger now: it only opens, and the prompt gets focus.
    let openingTap: { target: Node; until: number } | null = null;
    const onTapRest = (event: Event) => {
      const tap = openingTap;
      if (!tap) return;
      if (performance.now() > tap.until) {
        openingTap = null;
        return;
      }
      const target = event.target instanceof Node ? event.target : null;
      if (!target || !form.contains(target) || tap.target.contains(target) || target.contains(tap.target)) {
        if (event.type === "click") openingTap = null;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "click") return;
      openingTap = null;
      if (!(tap.target instanceof Element && tap.target.closest("button, [role='button'], a, input, select"))) editor.focus();
    };
    // A press inside the composer (its buttons, owned portals) counts as being in it.
    const onPointerDown = (event: PointerEvent) => {
      stopFollowing();
      openingTap = !opened && event.target instanceof Node && form.contains(event.target)
        ? { target: event.target, until: performance.now() + 1000 }
        : null;
      // Read after React capture has marked portal events, even if a menu
      // stops native propagation before it can reach document's bubble phase.
      pendingPointerEvent = event;
      schedule();
    };
    const menuOpen = () => Boolean(form.querySelector("[data-composer-menu-surface]"));
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest("[data-thread-transcript]") || ownsEvent(event) || menuOpen()) return;
      opened = false;
      focusWithin = ownsTarget(document.activeElement);
      schedule();
    };
    const onFocusIn = (event: globalThis.FocusEvent) => {
      focusWithin = ownsEvent(event);
      // Focus went to another control (Tab, a click in the sidebar): an empty
      // composer folds. Focus dropping to the page is not a move and keeps it.
      if (!focusWithin && !menuOpen() && !serializeEditorPrompt(editor).trim()) opened = false;
      schedule();
    };
    const onFocusOut = (event: globalThis.FocusEvent) => {
      if (!ownsEvent(event)) return;
      stopFollowing();
      focusWithin = ownsTarget(event.relatedTarget);
      schedule();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    for (const type of ["pointerup", "mousedown", "mouseup", "click"]) document.addEventListener(type, onTapRest, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    editor.addEventListener("beforeinput", rememberEditPosition);
    editor.addEventListener("compositionstart", rememberEditPosition);
    editor.addEventListener("compositionupdate", rememberEditPosition);
    editor.addEventListener("touchstart", stopFollowing);
    editor.addEventListener("wheel", stopFollowing);
    editor.addEventListener("keydown", onNavigation);
    editor.addEventListener("scroll", revealLastLine);
    editor.addEventListener("paste", onEditInput);
    editor.addEventListener("input", onEditInput);
    editor.addEventListener("prompt-sync", schedule);
    editor.addEventListener("compositionupdate", schedule);
    editor.addEventListener("compositionend", onEditInput);
    editor.addEventListener("load", schedule, true);
    const mutation = new MutationObserver(schedule);
    mutation.observe(editor, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-ime-composing"],
    });
    const resize =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    resize?.observe(group);
    resize?.observe(toolbar);
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    measure();
    return () => {
      alive = false;
      releaseEditPosition();
      cancelAnimationFrame(frame);
      form.removeAttribute("data-composer-overflow");
      if (editor.parentElement) delete editor.parentElement.dataset.moreLines;
      mutation.disconnect();
      resize?.disconnect();
      document.removeEventListener("pointerdown", onPointerDown, true);
      for (const type of ["pointerup", "mousedown", "mouseup", "click"]) document.removeEventListener(type, onTapRest, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      editor.removeEventListener("beforeinput", rememberEditPosition);
      editor.removeEventListener("compositionstart", rememberEditPosition);
      editor.removeEventListener("compositionupdate", rememberEditPosition);
      editor.removeEventListener("touchstart", stopFollowing);
      editor.removeEventListener("wheel", stopFollowing);
      editor.removeEventListener("keydown", onNavigation);
      editor.removeEventListener("scroll", revealLastLine);
      editor.removeEventListener("paste", onEditInput);
      editor.removeEventListener("input", onEditInput);
      editor.removeEventListener("prompt-sync", schedule);
      editor.removeEventListener("compositionupdate", schedule);
      editor.removeEventListener("compositionend", onEditInput);
      editor.removeEventListener("load", schedule, true);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [enabled, focusOwner, formRef]);
  return {
    expanded,
    focusOwner,
    onFocusCapture: captureOwnedEvent,
    onBlurCapture: captureOwnedEvent,
    onPointerDownCapture: captureOwnedEvent,
  };
}
