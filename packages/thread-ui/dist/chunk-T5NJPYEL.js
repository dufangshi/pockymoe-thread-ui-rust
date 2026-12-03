import {
  shellThemeProps,
  surfaceBehind
} from "./chunk-74VWBO2R.js";
import {
  translate,
  useI18n
} from "./chunk-KPQ6M4OX.js";

// src/components/copy/ErrorMark.tsx
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, RotateCw } from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
function ErrorMark({
  message,
  detail,
  kind = "error",
  label,
  onRetry,
  retryLabel,
  retryDisabled = false,
  secondaryAction,
  children,
  className = "",
  announce = true,
  tabIndex
}) {
  useI18n();
  const id = useId();
  const trigger = useRef(null);
  const bubble = useRef(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ left: -9999, top: -9999 });
  const name = label ?? translate(kind === "unavailable" ? "common.whyUnavailable" : "common.whyFailed");
  const placeBubble = useCallback(() => {
    const button = trigger.current?.getBoundingClientRect();
    const box = bubble.current?.getBoundingClientRect();
    if (!button || !box) return;
    const width = Math.min(box.width, window.innerWidth - 16);
    const left = Math.max(8, Math.min(button.left + button.width / 2 - width / 2, window.innerWidth - width - 8));
    const below = button.bottom + 6 + box.height <= window.innerHeight - 8 || button.top - 6 - box.height < 8;
    setPlace((current) => ({ ...current, left, top: below ? button.bottom + 6 : button.top - 6 - box.height }));
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const host = trigger.current?.parentElement ?? trigger.current;
    const ink = host ? getComputedStyle(host).color : void 0;
    setPlace((current) => ({
      ...current,
      ...ink ? { color: ink, borderColor: `color-mix(in srgb, ${ink} 22%, transparent)` } : {},
      // The mark's hover tint may be translucent; the popup needs its parent surface.
      background: surfaceBehind(trigger.current?.parentElement)
    }));
    placeBubble();
  }, [open, message, detail, placeBubble]);
  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      const target = event.target;
      if (!bubble.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const key = (event) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    const follow = (event) => {
      if (event.target instanceof Node && bubble.current?.contains(event.target)) return;
      const button = trigger.current?.getBoundingClientRect();
      if (!button || button.bottom < 0 || button.top > window.innerHeight) setOpen(false);
      else placeBubble();
    };
    const own = bubble.current;
    const keep = (event) => event.stopPropagation();
    own?.addEventListener("pointerdown", keep);
    own?.addEventListener("mousedown", keep);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
      own?.removeEventListener("pointerdown", keep);
      own?.removeEventListener("mousedown", keep);
    };
  }, [open, placeBubble]);
  const theme = shellThemeProps(trigger.current);
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx(
      "button",
      {
        ref: trigger,
        type: "button",
        className: `error-mark ${className}`.trim(),
        "data-kind": kind,
        "aria-label": name,
        title: name,
        "aria-expanded": open,
        "aria-controls": open ? id : void 0,
        tabIndex,
        onClick: (event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        },
        children: /* @__PURE__ */ jsx(CircleAlert, { "aria-hidden": "true" })
      }
    ),
    kind === "error" && announce ? /* @__PURE__ */ jsx("span", { className: "sr-only", role: "alert", children: message }) : null,
    open ? createPortal(
      /* @__PURE__ */ jsxs(
        "div",
        {
          ref: bubble,
          id,
          role: "dialog",
          "aria-label": name,
          className: `thread-ui-shell error-mark-bubble ${theme.themeClass}`.trim(),
          "data-theme-effective": theme["data-theme-effective"],
          "data-kind": kind,
          style: place,
          onClick: (event) => {
            event.stopPropagation();
          },
          children: [
            /* @__PURE__ */ jsx("p", { className: "error-mark-message", children: message }),
            detail ? /* @__PURE__ */ jsx("pre", { className: "error-mark-detail", children: detail }) : null,
            children ? /* @__PURE__ */ jsx(
              "div",
              {
                className: "error-mark-extra",
                onClick: (event) => {
                  if (event.target.closest("a, button")) setOpen(false);
                },
                children
              }
            ) : null,
            onRetry ? /* @__PURE__ */ jsxs("button", { type: "button", className: "error-mark-retry", disabled: retryDisabled, onClick: () => {
              setOpen(false);
              onRetry();
            }, children: [
              /* @__PURE__ */ jsx(RotateCw, { "aria-hidden": "true" }),
              retryLabel ?? translate("common.retry")
            ] }) : null,
            secondaryAction ? /* @__PURE__ */ jsx("button", { type: "button", className: "error-mark-retry", onClick: () => {
              setOpen(false);
              secondaryAction.onClick();
            }, children: secondaryAction.label }) : null
          ]
        }
      ),
      // Inside a menu on the browser's top layer, the page's body would paint under it.
      trigger.current?.closest("[popover]") ?? document.body
    ) : null
  ] });
}

// src/components/menu/useModalFocus.ts
import { useEffect as useEffect2, useRef as useRef2 } from "react";
var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function useModalFocus(windowRef, open, onClose, initial) {
  const close = useRef2(onClose);
  close.current = onClose;
  useEffect2(() => {
    if (!open) return;
    const root = windowRef.current;
    if (!root) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const visible = (element) => element.offsetParent !== null || element.getClientRects().length > 0;
    const focusables = () => [...root.querySelectorAll(FOCUSABLE)].filter(visible);
    const moveInitialFocus = () => {
      if (root.contains(document.activeElement)) return;
      const target = (initial ? root.querySelector(initial) : null) ?? focusables()[0] ?? root;
      target.focus();
    };
    moveInitialFocus();
    const frame = requestAnimationFrame(moveInitialFocus);
    const key = (event) => {
      const active = document.activeElement;
      const activeLayer = active && !root.contains(active) ? active.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') : null;
      if (activeLayer) {
        const rootIsConfirm = Boolean(root.closest("[data-confirm-dialog]"));
        const activeIsConfirm = Boolean(activeLayer.closest("[data-confirm-dialog]"));
        const activeIsAbove = activeIsConfirm && !rootIsConfirm || rootIsConfirm === activeIsConfirm && Boolean(root.compareDocumentPosition(activeLayer) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (activeIsAbove) return;
      }
      if (event.key === "Escape" && document.querySelector(".error-mark-bubble")) return;
      if (event.key === "Escape" && close.current) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const list = focusables();
      if (!list.length) {
        event.preventDefault();
        return;
      }
      const first = list[0], last = list[list.length - 1];
      const inside = root.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", key, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [windowRef, open, initial]);
}

// src/components/ConfirmDialog.tsx
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRef as useRef3 } from "react";
import { createPortal as createPortal2 } from "react-dom";
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = translate("workbench.delete"),
  busyLabel = translate("workbench.deleting"),
  busy = false,
  error,
  onCancel,
  onConfirm,
  secondaryLabel,
  onSecondary,
  cancelLabel,
  tone = "danger"
}) {
  useI18n();
  const windowRef = useRef3(null);
  useModalFocus(windowRef, open, busy ? void 0 : onCancel, "[data-initial-focus]");
  if (!open) {
    return null;
  }
  return createPortal2(
    /* @__PURE__ */ jsx2(DialogPrimitive.Root, { open, modal: false, children: /* @__PURE__ */ jsxs2(
      "div",
      {
        "data-confirm-dialog": "true",
        className: "fixed inset-0 z-[250] pointer-events-auto flex items-end justify-center p-0 sm:items-center sm:p-6",
        style: { zIndex: 250, pointerEvents: "auto" },
        children: [
          /* @__PURE__ */ jsx2(
            "button",
            {
              type: "button",
              tabIndex: -1,
              "aria-label": translate("workbench.closeConfirmationDialog"),
              onClick: onCancel,
              disabled: busy,
              className: "absolute inset-0 bg-[var(--overlay-scrim)] backdrop-blur-sm disabled:cursor-not-allowed"
            }
          ),
          /* @__PURE__ */ jsx2(
            DialogPrimitive.Content,
            {
              asChild: true,
              onOpenAutoFocus: (event) => {
                event.preventDefault();
                const target = windowRef.current?.querySelector("[data-initial-focus]:not(:disabled)");
                (target ?? windowRef.current)?.focus();
              },
              onCloseAutoFocus: (event) => event.preventDefault(),
              onPointerDownOutside: (event) => event.preventDefault(),
              onFocusOutside: (event) => event.preventDefault(),
              onInteractOutside: (event) => event.preventDefault(),
              onEscapeKeyDown: (event) => event.preventDefault(),
              children: /* @__PURE__ */ jsxs2(
                "div",
                {
                  ref: windowRef,
                  role: "dialog",
                  "aria-modal": "true",
                  "aria-label": title,
                  className: "relative z-[1] w-full max-w-md rounded-t-2xl border border-b-0 border-[var(--theme-border)] bg-[var(--theme-panel)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[var(--theme-fg)] shadow-[var(--theme-shadow)] sm:rounded-xl sm:border-b sm:p-6",
                  children: [
                    /* @__PURE__ */ jsxs2("div", { className: "flex items-start justify-between gap-3", children: [
                      /* @__PURE__ */ jsxs2("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsx2(DialogPrimitive.Title, { asChild: true, children: /* @__PURE__ */ jsx2("p", { className: "text-sm font-medium", children: title }) }),
                        /* @__PURE__ */ jsx2(DialogPrimitive.Description, { asChild: true, children: /* @__PURE__ */ jsx2("p", { tabIndex: 0, className: "mt-2 max-h-[min(45dvh,20rem)] overflow-y-auto whitespace-pre-line text-sm leading-6 text-[var(--theme-fg-muted)]", style: { overflowWrap: "anywhere" }, children: description }) })
                      ] }),
                      /* @__PURE__ */ jsx2(
                        "button",
                        {
                          type: "button",
                          "aria-label": translate("workbench.closeDialog"),
                          onClick: onCancel,
                          disabled: busy,
                          className: "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[var(--theme-border)] text-[var(--theme-fg-muted)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                          children: /* @__PURE__ */ jsx2("svg", { "aria-hidden": "true", viewBox: "0 0 16 16", className: "h-4 w-4 fill-current", children: /* @__PURE__ */ jsx2("path", { d: "M3.22 2.47 8 7.25l4.78-4.78 1.06 1.06L9.06 8.31l4.78 4.78-1.06 1.06L8 9.37l-4.78 4.78-1.06-1.06 4.78-4.78-4.78-4.78 1.06-1.06Z" }) })
                        }
                      )
                    ] }),
                    /* @__PURE__ */ jsxs2("div", { className: "mt-5 flex flex-wrap items-center justify-end gap-2", children: [
                      /* @__PURE__ */ jsx2(
                        "button",
                        {
                          type: "button",
                          "data-initial-focus": "",
                          onClick: onCancel,
                          disabled: busy,
                          className: "min-h-10 rounded-md border border-[var(--theme-border)] px-4 py-2 text-sm font-medium text-[var(--theme-fg-soft)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                          children: cancelLabel ?? translate("workbench.cancel")
                        }
                      ),
                      secondaryLabel && onSecondary ? /* @__PURE__ */ jsx2(
                        "button",
                        {
                          type: "button",
                          onClick: () => void onSecondary(),
                          disabled: busy,
                          className: "min-h-10 rounded-md border border-[var(--theme-border)] px-4 py-2 text-sm font-medium text-[var(--theme-fg)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                          children: secondaryLabel
                        }
                      ) : null,
                      /* @__PURE__ */ jsx2(
                        "button",
                        {
                          type: "button",
                          onClick: () => void onConfirm(),
                          disabled: busy,
                          className: `${tone === "primary" ? "ui-action-primary" : "ui-action-danger"} min-h-10 rounded-full px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed`,
                          children: busy ? busyLabel : confirmLabel
                        }
                      ),
                      error ? /* @__PURE__ */ jsx2(ErrorMark, { message: error }) : null
                    ] })
                  ]
                }
              )
            }
          )
        ]
      }
    ) }),
    document.body
  );
}

// src/components/menu/confirmAsync.tsx
import { createRoot } from "react-dom/client";
import { jsx as jsx3 } from "react/jsx-runtime";
function confirmAsync({ title, description, confirmLabel, cancelLabel, tone, signal }) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    let settled = false;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const finish = (value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", abort);
      root.unmount();
      host.remove();
      resolve(value);
    };
    const abort = () => finish(false);
    signal?.addEventListener("abort", abort, { once: true });
    root.render(
      /* @__PURE__ */ jsx3(
        ConfirmDialog,
        {
          open: true,
          title,
          description,
          confirmLabel,
          ...cancelLabel ? { cancelLabel } : {},
          ...tone ? { tone } : {},
          onCancel: () => finish(false),
          onConfirm: () => finish(true)
        }
      )
    );
  });
}

// src/components/shell/terminalClipboard.ts
async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  Object.assign(field.style, { position: "fixed", top: "0", left: "0", opacity: "0", pointerEvents: "none" });
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  field.remove();
  active?.focus({ preventScroll: true });
  return copied;
}
async function readClipboardText() {
  try {
    if (!navigator.clipboard?.readText) return null;
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
function isRiskyPaste(text, bracketed) {
  return !bracketed && /[\r\n]/.test(text.replace(/[\r\n]+$/, ""));
}
function pastedLineCount(text) {
  return text.replace(/[\r\n]+$/, "").split(/\r\n|\r|\n/).length;
}

// src/components/copy/CopyButton.tsx
import { useEffect as useEffect3, useRef as useRef4, useState as useState2 } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
function useCopy() {
  const [state2, setState] = useState2("idle");
  const timer = useRef4(void 0);
  useEffect3(() => () => window.clearTimeout(timer.current), []);
  const copy = async (value) => {
    const ok = await copyText(value);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), ok ? 1500 : 3e3);
    return ok;
  };
  return { state: state2, copy };
}
function CopyButton({ value, label, className, onCopied }) {
  useI18n();
  const { state: state2, copy } = useCopy();
  const text = state2 === "copied" ? translate("common.copied") : state2 === "failed" ? translate("common.copyFailed") : label;
  return /* @__PURE__ */ jsxs3(
    "button",
    {
      type: "button",
      className: `copy-button${className ? ` ${className}` : ""}`,
      "data-state": state2,
      "aria-label": label,
      title: text,
      onClick: async (event) => {
        event.stopPropagation();
        if (await copy(typeof value === "function" ? value() : value)) onCopied?.();
      },
      children: [
        state2 === "copied" ? /* @__PURE__ */ jsx4(Check, { "aria-hidden": "true" }) : state2 === "failed" ? /* @__PURE__ */ jsx4(TriangleAlert, { "aria-hidden": "true" }) : /* @__PURE__ */ jsx4(Copy, { "aria-hidden": "true" }),
        state2 === "failed" ? /* @__PURE__ */ jsx4("span", { className: "copy-button-note", "aria-hidden": "true", children: text }) : null,
        /* @__PURE__ */ jsx4("span", { className: "copy-button-status", role: "status", children: state2 === "idle" ? "" : text })
      ]
    }
  );
}

// src/components/shortcuts.ts
var storeKey = /* @__PURE__ */ Symbol.for("pockymoe.shortcut-platform");
var store = globalThis;
var state = store[storeKey] ??= { host: null };
function setHostPlatform(platform) {
  state.host = platform || null;
}
function isMacPlatform() {
  if (state.host) return state.host === "darwin" || state.host === "ios";
  if (typeof navigator === "undefined") return false;
  const hinted = navigator.userAgentData?.platform;
  return /^(?:mac|iphone|ipad|ipod|ios)/i.test(hinted || navigator.platform || "");
}
function matchesModKey(event) {
  return isMacPlatform() ? Boolean(event.metaKey) && !event.ctrlKey : Boolean(event.ctrlKey) && !event.metaKey;
}
function matchesSendModKey(event) {
  return Boolean(event.metaKey || event.ctrlKey);
}
var MAC_SYMBOLS = { ctrl: "\u2303", alt: "\u2325", shift: "\u21E7", mod: "\u2318" };
var MAC_ORDER = ["ctrl", "alt", "shift", "mod"];
var NAMES = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", mod: "Ctrl" };
function formatShortcut(shortcut) {
  const parts = shortcut.split("+").map((part) => part.trim());
  const last = parts.pop() ?? "";
  const key = last.length === 1 ? last.toUpperCase() : last;
  const modifiers = parts.map((part) => part.toLowerCase());
  if (!isMacPlatform()) return [...modifiers.map((name) => NAMES[name] ?? name), key].join("+");
  return MAC_ORDER.filter((name) => modifiers.includes(name)).map((name) => MAC_SYMBOLS[name]).join("") + key;
}

export {
  ErrorMark,
  useModalFocus,
  ConfirmDialog,
  confirmAsync,
  copyText,
  readClipboardText,
  isRiskyPaste,
  pastedLineCount,
  useCopy,
  CopyButton,
  setHostPlatform,
  isMacPlatform,
  matchesModKey,
  matchesSendModKey,
  formatShortcut
};
