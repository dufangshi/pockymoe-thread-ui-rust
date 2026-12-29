// @vitest-environment jsdom
import { act, useRef } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComposerLayout } from "./useComposerLayout";

let root: Root;
let host: HTMLDivElement;
let portal: HTMLDivElement;

function Fixture() {
  const ref = useRef<HTMLFormElement>(null);
  const { expanded, mode, focusOwner, ...events } = useComposerLayout(ref, true);
  return (
    <>
      <form
        ref={ref}
        data-composer-focus-owner={focusOwner}
        data-mode={mode}
        data-composer-layout={expanded ? 'expanded' : 'collapsed'}
        data-expanded={expanded}
        {...events}
      >
        <div data-slot="input-group">
          <div contentEditable role="textbox" suppressContentEditableWarning>
            {"one\ntwo"}
          </div>
          <div data-slot="input-group-addon">
            <button type="button">Tool</button>
          </div>
        </div>
        {createPortal(<button type="button">Portal action</button>, portal)}
      </form>
      <button type="button">Outside</button>
      <div data-thread-transcript=""><p>Conversation</p></div>
    </>
  );
}

async function settle(action: () => void) {
  await act(async () => {
    action();
    await vi.runOnlyPendingTimersAsync();
  });
}

function button(text: string) {
  return Array.from(document.querySelectorAll("button")).find(
    (node) => node.textContent === text,
  )!;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(0), 0),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  host = document.createElement("div");
  portal = document.createElement("div");
  document.body.append(host, portal);
  root = createRoot(host);
  await settle(() => root.render(<Fixture />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  portal.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tap = (target: Element) => {
  target.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
};

describe("composer interaction scope", () => {
  it("reserves scroll space until composition input arrives and releases it on user navigation", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    Object.defineProperties(editor, {
      clientHeight: { value: 101 },
      scrollHeight: { value: 408 },
    });
    editor.style.lineHeight = "24px";
    await settle(() => editor.focus());
    editor.dataset.imeComposing = "true";
    const reserved = () => editor.style.getPropertyValue("--prompt-edit-height");
    for (const event of ["input", "compositionend", "touchstart", "wheel"]) {
      editor.scrollTop = 307;
      await settle(() => editor.dispatchEvent(new Event("compositionupdate")));
      expect(reserved()).toBe("408px");
      await settle(() => editor.dispatchEvent(new Event(event)));
      expect(reserved()).toBe("");
    }
    editor.scrollTop = 120;
    await settle(() => editor.dispatchEvent(new Event("beforeinput")));
    expect(reserved()).toBe("");
    editor.scrollTop = 307;
    await settle(() => editor.dispatchEvent(new Event("compositionstart")));
    await settle(() => editor.blur());
    expect(reserved()).toBe("");
  });

  it("keeps the last line steady across keyboard replacements and releases it on real height changes and touches", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    let height = 408;
    Object.defineProperties(editor, {
      clientHeight: { value: 101 },
      scrollHeight: { get: () => height },
    });
    editor.style.lineHeight = "24px";
    await settle(() => editor.focus());
    const selection = window.getSelection()!;
    selection.collapse(editor.firstChild, editor.firstChild!.textContent!.length);
    const replace = (event: string, nextHeight: number, touch = false) => settle(() => {
      editor.scrollTop = 307;
      editor.dispatchEvent(new Event(event, { bubbles: true }));
      editor.scrollTop = 283;
      height = nextHeight;
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      if (touch) editor.dispatchEvent(new Event("touchstart", { bubbles: true }));
    });
    await replace("beforeinput", 408);
    expect(editor.scrollTop).toBe(307);
    await replace("compositionupdate", 408);
    expect(editor.scrollTop).toBe(307);
    await replace("beforeinput", 408, true);
    expect(editor.scrollTop).toBe(283);
    selection.collapse(editor.firstChild, 2);
    await replace("beforeinput", 408);
    expect(editor.scrollTop).toBe(283);
    selection.collapse(editor.firstChild, editor.firstChild!.textContent!.length);
    await replace("beforeinput", 384);
    expect(editor.scrollTop).toBe(283);
  });

  it("follows the last line across delayed dictation scrolls until navigation or a move to earlier text", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    Object.defineProperties(editor, {
      clientHeight: { value: 101 },
      scrollHeight: { value: 408 },
    });
    await settle(() => editor.focus());
    const selection = window.getSelection()!;
    const lateScroll = () => {
      editor.scrollTop = 259;
      editor.dispatchEvent(new Event("scroll"));
    };
    for (const event of [new Event("touchstart"), new Event("wheel"), new KeyboardEvent("keydown", { key: "ArrowUp" })]) {
      editor.scrollTop = 307;
      selection.collapse(editor.firstChild, 7);
      await settle(() => editor.dispatchEvent(new InputEvent("input", { inputType: "insertReplacementText" })));
      lateScroll();
      expect(editor.scrollTop).toBe(307);
      selection.collapse(editor.firstChild, 1);
      lateScroll();
      expect(editor.scrollTop).toBe(259);
      selection.collapse(editor.firstChild, 7);
      editor.dispatchEvent(event);
      lateScroll();
      expect(editor.scrollTop).toBe(259);
    }
  });

  it("opens with focus on overflowing text and stays open through other controls, outside focus and outside presses", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    await settle(() => editor.focus());
    expect(form.dataset.expanded).toBe("true");
    await settle(() => button("Tool").focus());
    await settle(() => button("Portal action").focus());
    expect(form.dataset.expanded).toBe("true");
    await settle(() => { tap(button("Outside")); button("Outside").focus(); });
    expect(form.dataset.expanded).toBe("true");
    await settle(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(form.dataset.expanded).toBe("true");
  });

  it("folds only when the conversation is tapped, and opens again from the composer", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    const conversation = host.querySelector("[data-thread-transcript] p")!;
    await settle(() => editor.focus());
    expect(form.dataset.expanded).toBe("true");
    // A drag that scrolls the conversation has no click.
    await settle(() => conversation.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(form.dataset.expanded).toBe("true");
    await settle(() => { tap(conversation); editor.blur(); });
    expect(form.dataset.expanded).toBe("false");
    await settle(() => tap(button("Tool")));
    expect(form.dataset.expanded).toBe("true");
  });

  it("a tap that opens the folded composer never presses the tool that moved under the finger", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    const tool = button("Tool");
    const pressed = vi.fn();
    tool.addEventListener("click", pressed);
    expect(form.dataset.expanded).toBe("false");
    await settle(() => editor.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(form.dataset.expanded).toBe("true");
    // The open layout put the tool where the finger was: the rest of the tap lands on it.
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await settle(() => { tool.dispatchEvent(down); tool.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    expect(down.defaultPrevented).toBe(true);
    expect(pressed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor);
    // Once open, the tool works.
    await settle(() => tap(tool));
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("opens as soon as the reader edits, and a composition keeps it open", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    await settle(() => {
      editor.textContent = "";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(form.dataset.expanded).toBe("false");
    await settle(() => editor.focus());
    expect(form.dataset.expanded).toBe("true");
    await settle(() => {
      editor.dataset.imeComposing = "true";
      editor.textContent = "a long dictated sentence\nthat runs past one line";
      editor.dispatchEvent(new Event("compositionupdate", { bubbles: true }));
    });
    expect(form.dataset.expanded).toBe("true");
  });

  it("keeps an empty composer open when focus just drops, and folds on a real move away", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    await settle(() => editor.focus());
    await settle(() => {
      editor.textContent = "";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(form.dataset.expanded).toBe("true");
    // iOS Safari: pressing a button drops focus to the page. That is no move.
    await settle(() => editor.blur());
    expect(form.dataset.expanded).toBe("true");
    // Focus landing on another control outside it is.
    await settle(() => button("Outside").focus());
    expect(form.dataset.expanded).toBe("false");
  });

  it("stays open while one of its menus is open, whatever focus does", async () => {
    const editor = host.querySelector<HTMLDivElement>('[role="textbox"]')!;
    const form = host.querySelector("form")!;
    await settle(() => editor.focus());
    await settle(() => {
      editor.textContent = "";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const menu = document.createElement("div");
    menu.dataset.composerMenuSurface = "true";
    const item = document.createElement("button");
    item.textContent = "/debug";
    menu.append(item);
    form.querySelector('[data-slot="input-group-addon"]')!.append(menu);
    // Focus moves out (the menu's item takes the page) and the conversation is tapped.
    await settle(() => button("Outside").focus());
    await settle(() => host.querySelector("[data-thread-transcript] p")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(form.dataset.expanded).toBe("true");
    menu.remove();
    await settle(() => host.querySelector("[data-thread-transcript] p")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(form.dataset.expanded).toBe("false");
  });
});
