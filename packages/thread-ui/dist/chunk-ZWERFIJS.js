import {
  ErrorMark,
  translate,
  useI18n
} from "./chunk-5Y7I5ZIP.js";

// src/components/menu/useModalFocus.ts
import { useEffect, useRef } from "react";
var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function useModalFocus(windowRef, open, onClose, initial) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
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
import { useRef as useRef2 } from "react";
import { createPortal } from "react-dom";
import { jsx, jsxs } from "react/jsx-runtime";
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
  const windowRef = useRef2(null);
  useModalFocus(windowRef, open, busy ? void 0 : onCancel, "[data-initial-focus]");
  if (!open) {
    return null;
  }
  return createPortal(
    /* @__PURE__ */ jsx(DialogPrimitive.Root, { open, modal: false, children: /* @__PURE__ */ jsxs(
      "div",
      {
        "data-confirm-dialog": "true",
        className: "fixed inset-0 z-[250] pointer-events-auto flex items-end justify-center p-0 sm:items-center sm:p-6",
        style: { zIndex: 250, pointerEvents: "auto" },
        children: [
          /* @__PURE__ */ jsx(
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
          /* @__PURE__ */ jsx(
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
              children: /* @__PURE__ */ jsxs(
                "div",
                {
                  ref: windowRef,
                  role: "dialog",
                  "aria-modal": "true",
                  "aria-label": title,
                  className: "relative z-[1] w-full max-w-md rounded-t-2xl border border-b-0 border-[var(--theme-border)] bg-[var(--theme-panel)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[var(--theme-fg)] shadow-[var(--theme-shadow)] sm:rounded-xl sm:border-b sm:p-6",
                  children: [
                    /* @__PURE__ */ jsxs("div", { className: "flex items-start justify-between gap-3", children: [
                      /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsx(DialogPrimitive.Title, { asChild: true, children: /* @__PURE__ */ jsx("p", { className: "text-sm font-medium", children: title }) }),
                        /* @__PURE__ */ jsx(DialogPrimitive.Description, { asChild: true, children: /* @__PURE__ */ jsx("p", { tabIndex: 0, className: "mt-2 max-h-[min(45dvh,20rem)] overflow-y-auto whitespace-pre-line text-sm leading-6 text-[var(--theme-fg-muted)]", style: { overflowWrap: "anywhere" }, children: description }) })
                      ] }),
                      /* @__PURE__ */ jsx(
                        "button",
                        {
                          type: "button",
                          "aria-label": translate("workbench.closeDialog"),
                          onClick: onCancel,
                          disabled: busy,
                          className: "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[var(--theme-border)] text-[var(--theme-fg-muted)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                          children: /* @__PURE__ */ jsx("svg", { "aria-hidden": "true", viewBox: "0 0 16 16", className: "h-4 w-4 fill-current", children: /* @__PURE__ */ jsx("path", { d: "M3.22 2.47 8 7.25l4.78-4.78 1.06 1.06L9.06 8.31l4.78 4.78-1.06 1.06L8 9.37l-4.78 4.78-1.06-1.06 4.78-4.78-4.78-4.78 1.06-1.06Z" }) })
                        }
                      )
                    ] }),
                    /* @__PURE__ */ jsxs("div", { className: "mt-5 flex flex-wrap items-center justify-end gap-2", children: [
                      /* @__PURE__ */ jsx(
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
                      secondaryLabel && onSecondary ? /* @__PURE__ */ jsx(
                        "button",
                        {
                          type: "button",
                          onClick: () => void onSecondary(),
                          disabled: busy,
                          className: "min-h-10 rounded-md border border-[var(--theme-border)] px-4 py-2 text-sm font-medium text-[var(--theme-fg)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                          children: secondaryLabel
                        }
                      ) : null,
                      /* @__PURE__ */ jsx(
                        "button",
                        {
                          type: "button",
                          onClick: () => void onConfirm(),
                          disabled: busy,
                          className: `${tone === "primary" ? "ui-action-primary" : "ui-action-danger"} min-h-10 rounded-full px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed`,
                          children: busy ? busyLabel : confirmLabel
                        }
                      ),
                      error ? /* @__PURE__ */ jsx(ErrorMark, { message: error }) : null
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
import { jsx as jsx2 } from "react/jsx-runtime";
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
      /* @__PURE__ */ jsx2(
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
import { useEffect as useEffect2, useRef as useRef3, useState } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function useCopy() {
  const [state2, setState] = useState("idle");
  const timer = useRef3(void 0);
  useEffect2(() => () => window.clearTimeout(timer.current), []);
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
  return /* @__PURE__ */ jsxs2(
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
        state2 === "copied" ? /* @__PURE__ */ jsx3(Check, { "aria-hidden": "true" }) : state2 === "failed" ? /* @__PURE__ */ jsx3(TriangleAlert, { "aria-hidden": "true" }) : /* @__PURE__ */ jsx3(Copy, { "aria-hidden": "true" }),
        state2 === "failed" ? /* @__PURE__ */ jsx3("span", { className: "copy-button-note", "aria-hidden": "true", children: text }) : null,
        /* @__PURE__ */ jsx3("span", { className: "copy-button-status", role: "status", children: state2 === "idle" ? "" : text })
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
