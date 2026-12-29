import {
  ConfirmDialog,
  CopyButton,
  copyText,
  inPromptLayer,
  promptGeneration,
  promptLayerRoot,
  useModalFocus,
  usePromptGeneration
} from "./chunk-7UMODBTR.js";
import {
  ErrorMark,
  getLocale,
  shellThemeProps,
  surfaceBehind,
  translate,
  useI18n,
  useMenuKeyboard
} from "./chunk-AKVNUYYQ.js";

// src/components/copy/MiddleName.tsx
import { jsx, jsxs } from "react/jsx-runtime";
function MiddleName({ name, className, ranges }) {
  const part = (start, end) => {
    if (!ranges?.length) return name.slice(start, end);
    const out = [];
    let at = start;
    for (const range of ranges) {
      const from = Math.max(range.start, start), to = Math.min(range.end, end);
      if (to <= from) continue;
      if (from > at) out.push(name.slice(at, from));
      out.push(/* @__PURE__ */ jsx("mark", { className: "middle-name-match", children: name.slice(from, to) }, from));
      at = to;
    }
    if (at < end) out.push(name.slice(at, end));
    return out;
  };
  const trimmed = name.replace(/[\\/]+$/, "");
  const sep = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (name.length > 8 && sep > 0 && name.length - sep <= 24) {
    return /* @__PURE__ */ jsxs("span", { className: `middle-name${className ? ` ${className}` : ""}`, children: [
      /* @__PURE__ */ jsx("span", { className: "middle-name-head", children: part(0, sep) }),
      /* @__PURE__ */ jsx("span", { className: "middle-name-tail", children: part(sep, name.length) })
    ] });
  }
  const rawDot = name.lastIndexOf(".");
  const dot = rawDot > Math.max(0, sep) ? rawDot : -1;
  const keep = Math.min(name.length, dot > 0 && name.length - dot <= 12 ? Math.max(8, name.length - dot + 5) : 8);
  if (name.length <= keep + 2) {
    const split = dot > 0 && name.length > 8 && name.length - dot <= 12 ? dot : name.length;
    return /* @__PURE__ */ jsxs("span", { className: `middle-name${className ? ` ${className}` : ""}`, children: [
      /* @__PURE__ */ jsx("span", { className: "middle-name-head", children: part(0, split) }),
      split < name.length ? /* @__PURE__ */ jsx("span", { className: "middle-name-tail", children: part(split, name.length) }) : null
    ] });
  }
  return /* @__PURE__ */ jsxs("span", { className: `middle-name${className ? ` ${className}` : ""}`, children: [
    /* @__PURE__ */ jsx("span", { className: "middle-name-head", children: part(0, name.length - keep) }),
    /* @__PURE__ */ jsx("span", { className: "middle-name-tail", children: part(name.length - keep, name.length) })
  ] });
}

// src/components/copy/PathChip.tsx
import { useState } from "react";
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function splitPath(path) {
  const trimmed = path.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return cut < 0 ? { head: "", tail: path } : { head: path.slice(0, cut + 1), tail: path.slice(cut + 1) };
}
function PathChip({ path, display, copyValue, label, className }) {
  useI18n();
  const [whole, setWhole] = useState(false);
  const { head, tail } = splitPath(display ?? path);
  return /* @__PURE__ */ jsxs2("span", { className: `path-chip${whole ? " is-whole" : ""}${className ? ` ${className}` : ""}`, title: path, children: [
    /* @__PURE__ */ jsxs2(
      "button",
      {
        type: "button",
        className: "path-chip-text",
        "aria-expanded": whole,
        "aria-label": translate("common.pathShowWhole", { path }),
        onClick: () => setWhole((value) => !value),
        children: [
          head ? /* @__PURE__ */ jsx2("span", { className: "path-chip-head", children: head }) : null,
          /* @__PURE__ */ jsx2("span", { className: "path-chip-tail", children: whole ? tail : /* @__PURE__ */ jsx2(MiddleName, { name: tail }) })
        ]
      }
    ),
    /* @__PURE__ */ jsx2(CopyButton, { value: copyValue ?? path, label: label ?? translate("common.copyPath") })
  ] });
}

// src/components/menu/useLongPress.ts
import { useRef } from "react";
function useLongPress(onLongPress, delay = 500) {
  const timer = useRef(void 0);
  const start = useRef(null);
  const fired = useRef(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    start.current = null;
  };
  return {
    onTouchStart(event) {
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1) return;
      fired.current = false;
      start.current = { x: touch.clientX, y: touch.clientY };
      timer.current = window.setTimeout(() => {
        if (!start.current) return;
        fired.current = true;
        onLongPress(start.current);
      }, delay);
    },
    onTouchMove(event) {
      const touch = event.touches[0];
      if (start.current && touch && Math.hypot(touch.clientX - start.current.x, touch.clientY - start.current.y) > 10) cancel();
    },
    onTouchEnd(event) {
      if (fired.current && event.cancelable) event.preventDefault();
      cancel();
    },
    onTouchCancel: cancel,
    onClickCapture(event) {
      if (fired.current) {
        fired.current = false;
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };
}

// src/components/workspacePaths.ts
function normalizeFileSystemPath(value) {
  return value.trim().replace(/\\/g, "/").replace(/^\/([a-z]:\/)/i, "$1");
}
var APP_LOCAL_PATH_PREFIXES = [
  "/api/",
  "/assets/",
  "/control-plane",
  "/devices/",
  "/relay/",
  "/relay-account",
  "/relay-admin",
  "/relay-devices",
  "/relay-portal",
  "/threads",
  "/workspaces"
];
function localFileHref(value, origin) {
  let candidate = value.trim();
  if (!candidate || candidate.startsWith("#") || candidate.startsWith("//")) return null;
  if (/^(https?:|file:)/i.test(candidate)) {
    try {
      const url = new URL(candidate);
      if (url.protocol !== "file:" && url.origin !== origin) return null;
      candidate = (url.protocol === "file:" && url.hostname ? `//${url.hostname}` : "") + url.pathname + url.hash;
    } catch {
      return null;
    }
  } else {
    candidate = candidate.split("?")[0] ?? "";
  }
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
  }
  candidate = normalizeFileSystemPath(candidate);
  if (/^[a-z][a-z+.-]*:/i.test(candidate) && !/^[a-z]:\//i.test(candidate)) return null;
  if (APP_LOCAL_PATH_PREFIXES.some((prefix) => candidate === prefix || candidate.startsWith(prefix))) return null;
  return candidate || null;
}
function relativeWorkspacePath(value, workspaceRoot) {
  let path = normalizeFileSystemPath(value);
  const root = normalizeFileSystemPath(workspaceRoot).replace(/\/+$/, "");
  const absolute = path.startsWith("/") || /^[a-z]:\//i.test(path);
  if (absolute) {
    const windows = /^[a-z]:\//i.test(root) || root.startsWith("//");
    const comparePath = windows ? path.toLowerCase() : path;
    const compareRoot = windows ? root.toLowerCase() : root;
    if (comparePath === compareRoot) return "";
    if (!comparePath.startsWith(`${compareRoot}/`)) return null;
    path = path.slice(root.length + 1);
  }
  const segments = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!segments.length) return null;
      segments.pop();
    } else segments.push(part);
  }
  return segments.join("/");
}

// src/components/RecoverableImage.tsx
import { createContext, useContext, useEffect, useLayoutEffect, useRef as useRef2, useState as useState2 } from "react";
import { ImageOff } from "lucide-react";
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
import { createElement } from "react";
var ImageRecoveryContext = createContext((src) => src);
var ImageRecoveryProvider = ImageRecoveryContext.Provider;
var ImageBlobContext = createContext(void 0);
var ImageFallbackProvider = ImageBlobContext.Provider;
var ImageDiagnosisContext = createContext(void 0);
var ImageDiagnosisProvider = ImageDiagnosisContext.Provider;
function RecoverableImage(props) {
  return /* @__PURE__ */ jsx3(ImageAttempt, { ...props }, props.src);
}
function ImageUnavailable({ alt, labelled }) {
  useI18n();
  const name = alt ? translate("chat.imageAltUnavailable", { alt }) : translate("chat.imageUnavailable");
  return /* @__PURE__ */ jsxs3("span", { className: `image-unavailable${labelled ? " is-labelled" : ""}`, role: "img", "aria-label": name, children: [
    /* @__PURE__ */ jsx3(ImageOff, { "aria-hidden": "true" }),
    alt ? /* @__PURE__ */ jsx3("span", { className: "image-unavailable-caption", "aria-hidden": "true", children: translate("chat.imageAltUnavailable", { alt }) }) : labelled ? /* @__PURE__ */ jsx3("span", { className: "image-unavailable-caption", "aria-hidden": "true", children: translate("chat.imageUnavailable") }) : null
  ] });
}
var RETRY_DELAYS_MS = [300, 900, 2e3, 4e3, 8e3];
var DEFINITIVE_FAILURE_ATTEMPTS = 2;
function isDefinitiveHttpFailure(error) {
  if (!error || typeof error !== "object") return false;
  const status = "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : "status" in error && typeof error.status === "number" ? error.status : null;
  return status !== null && [400, 404, 410].includes(status);
}
function isHttpUrl(value) {
  if (!value || value.startsWith("blob:") || value.startsWith("data:")) return false;
  try {
    const parsed = new URL(value, typeof window !== "undefined" ? window.location.href : "http://localhost");
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
function ImageAttempt({ src, resolveSrc, resolveFallback, renderImage = (image) => image, labelledPlaceholder, ...props }) {
  useI18n();
  const refresh = useContext(ImageRecoveryContext);
  const diagnose = useContext(ImageDiagnosisContext);
  const readBlob = useContext(ImageBlobContext);
  const latest = useRef2({ resolveSrc, resolveFallback, refresh, diagnose, readBlob });
  latest.current = { resolveSrc, resolveFallback, refresh, diagnose, readBlob };
  const [state, setState] = useState2({
    url: src,
    attempt: 0,
    generation: 0,
    phase: "loading",
    immediate: false
  });
  const [cycle, setCycle] = useState2(0);
  const [reason, setReason] = useState2(null);
  const ownedUrl = useRef2(null);
  const lastHttpUrl = useRef2(isHttpUrl(src) ? src : "");
  const lastFailedResolved = useRef2(null);
  const releaseBlob = () => {
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
  };
  useEffect(() => releaseBlob, []);
  const failed = useRef2(false);
  failed.current = state.phase === "waiting" || state.phase === "failed";
  const retry = (immediate = false) => {
    if (!failed.current) return;
    setReason(null);
    lastFailedResolved.current = null;
    setCycle((value) => value + 1);
    setState((current) => ({ ...current, url: "", attempt: 0, phase: "waiting", immediate }));
  };
  useEffect(() => {
    const onRetry = () => retry(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") retry(false);
    };
    window.addEventListener("online", onRetry);
    window.addEventListener("pockymoe-images-reconnected", onRetry);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onRetry);
      window.removeEventListener("pockymoe-images-reconnected", onRetry);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const prevResolvers = useRef2({ resolveSrc, resolveFallback });
  useEffect(() => {
    const prev = prevResolvers.current;
    prevResolvers.current = { resolveSrc, resolveFallback };
    if (prev.resolveSrc === resolveSrc && prev.resolveFallback === resolveFallback) return;
    if (!failed.current) return;
    if (state.phase === "waiting") {
      retry(true);
      return;
    }
    const probe = resolveSrc ?? resolveFallback;
    if (!probe) return;
    let cancelled = false;
    void Promise.resolve().then(() => probe(src)).then((next) => {
      if (cancelled || !next) return;
      if (lastFailedResolved.current !== null && next === lastFailedResolved.current) return;
      retry(true);
    }).catch(() => {
    });
    return () => {
      cancelled = true;
    };
  }, [resolveSrc, resolveFallback, src, state.phase]);
  useEffect(() => {
    if (state.phase !== "waiting") return;
    if (state.attempt >= RETRY_DELAYS_MS.length) {
      setState((current) => ({ ...current, phase: "failed", immediate: false }));
      return;
    }
    let cancelled = false;
    const abort = new AbortController();
    const delay = state.attempt === 0 && state.immediate ? 0 : RETRY_DELAYS_MS[state.attempt];
    const run = async () => {
      try {
        const resolver = state.attempt > 0 ? latest.current.resolveFallback ?? latest.current.resolveSrc : latest.current.resolveSrc;
        const resolved = await (resolver?.(src) ?? src);
        if (!resolved) throw new Error("Image URL is not available yet");
        lastFailedResolved.current = resolved;
        if (isHttpUrl(resolved)) lastHttpUrl.current = resolved;
        let fresh = resolved;
        if (latest.current.readBlob) {
          void Promise.resolve().then(() => latest.current.refresh(resolved)).catch(() => {
          });
          const blob = await latest.current.readBlob(resolved, abort.signal);
          if (cancelled) return;
          if (blob) {
            releaseBlob();
            ownedUrl.current = URL.createObjectURL(blob);
            fresh = ownedUrl.current;
          } else fresh = await latest.current.refresh(resolved);
        } else fresh = await latest.current.refresh(resolved);
        if (fresh.startsWith("blob:") && fresh !== ownedUrl.current) throw new Error("Attachment URL is not available yet");
        let url = fresh;
        const parsed = new URL(fresh, window.location.href);
        if (["http:", "https:"].includes(parsed.protocol)) {
          parsed.searchParams.set("_imageRetry", `${Date.now()}-${cycle}-${state.attempt + 1}`);
          url = parsed.href;
          lastHttpUrl.current = url;
        }
        if (!cancelled) setState((current) => ({ url, attempt: state.attempt + 1, generation: current.generation + 1, phase: "loading", immediate: false }));
      } catch (caught) {
        if (cancelled) return;
        const nextAttempt = state.attempt + 1;
        if (isDefinitiveHttpFailure(caught) && nextAttempt >= DEFINITIVE_FAILURE_ATTEMPTS) {
          setState((current) => ({ ...current, attempt: RETRY_DELAYS_MS.length, phase: "failed", immediate: false }));
        } else {
          setState((current) => ({ ...current, attempt: nextAttempt, immediate: false }));
        }
      }
    };
    if (delay === 0) {
      void run();
      return () => {
        cancelled = true;
        abort.abort();
      };
    }
    const timer = window.setTimeout(() => {
      void run();
    }, delay);
    return () => {
      cancelled = true;
      abort.abort();
      clearTimeout(timer);
    };
  }, [src, state.phase, state.attempt, state.immediate, cycle]);
  useEffect(() => {
    if (state.phase !== "failed" || !latest.current.diagnose) return;
    let cancelled = false;
    const target = isHttpUrl(state.url) ? state.url : lastHttpUrl.current || src;
    void latest.current.diagnose(target).then((value) => {
      if (!cancelled) setReason(value);
    }).catch(() => {
    });
    return () => {
      cancelled = true;
    };
  }, [state.phase, state.url, src]);
  const imageRef = useRef2(null);
  useLayoutEffect(() => {
    const image = imageRef.current;
    if (state.phase === "loading" && image?.complete && image.naturalWidth > 0) {
      setState((current) => current.phase === "loading" ? { ...current, phase: "ready" } : current);
    }
  }, [state.phase, state.url, state.generation]);
  const unavailable = state.phase === "failed";
  return /* @__PURE__ */ jsxs3("span", { className: "recoverable-image", "data-image-state": state.phase, children: [
    renderImage(unavailable || !state.url ? /* @__PURE__ */ jsx3(ImageUnavailable, { alt: props.alt, labelled: labelledPlaceholder }) : /* @__PURE__ */ createElement(
      "img",
      {
        ...props,
        key: state.generation,
        ref: imageRef,
        src: state.url,
        style: { ...props.style, visibility: state.phase === "ready" ? props.style?.visibility : "hidden" },
        onLoad: () => setState((current) => ({ ...current, phase: "ready" })),
        onError: () => setState((current) => current.phase === "waiting" || current.phase === "failed" ? current : { ...current, phase: "waiting" })
      }
    )),
    unavailable ? /* @__PURE__ */ jsx3("span", { className: "image-recovery-error", onPointerDown: (event) => event.stopPropagation(), children: /* @__PURE__ */ jsx3(ErrorMark, { message: reason ?? translate("chat.imageUnavailable"), onRetry: () => retry(false) }) }) : null
  ] });
}

// src/components/graph-chat/graphChatShiki.ts
var CSS_VARIABLES_SYNTAX_THEME = "pockymoe-css-variables";
function syntaxThemeFor(dark, cssPalette) {
  if (cssPalette) return CSS_VARIABLES_SYNTAX_THEME;
  return dark ? "ayu-dark" : "github-light-default";
}
var GRAMMARS = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  csv: () => import("shiki/langs/csv.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  xml: () => import("shiki/langs/xml.mjs")
};
var ALIASES = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  py: "python",
  pyi: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  mdx: "markdown",
  htm: "html",
  scss: "css",
  less: "css",
  rb: "ruby",
  rs: "rust",
  golang: "go",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  h: "c",
  cs: "csharp",
  "c#": "csharp",
  svg: "xml",
  jsonc: "json",
  json5: "json"
};
var grammarForLanguage = (language) => {
  const name = language.trim().toLowerCase();
  const known = ALIASES[name] ?? name;
  return known in GRAMMARS ? known : null;
};
var grammarOf = grammarForLanguage;
var corePromise = null;
var loading = /* @__PURE__ */ new Map();
function core() {
  corePromise ??= Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
    import("shiki/themes/github-light-default.mjs"),
    import("shiki/themes/ayu-dark.mjs")
  ]).then(([{ createHighlighterCore, createCssVariablesTheme }, { createJavaScriptRegexEngine }, light, dark]) => createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [
      light.default,
      dark.default,
      createCssVariablesTheme({ name: CSS_VARIABLES_SYNTAX_THEME, variablePrefix: "--shiki-", fontStyle: true })
    ],
    langs: []
  }));
  return corePromise;
}
async function getGraphChatHighlighter(languages) {
  const highlighter = await core();
  const wanted = languages ? [...new Set(languages.map(grammarOf).filter((name) => name !== null))] : Object.keys(GRAMMARS);
  await Promise.all(wanted.map((name) => {
    let pending = loading.get(name);
    if (!pending) {
      pending = GRAMMARS[name]().then((grammar) => highlighter.loadLanguage(grammar.default)).catch(() => {
        loading.delete(name);
      });
      loading.set(name, pending);
    }
    return pending;
  }));
  return highlighter;
}
function fencedLanguages(markdown) {
  const names = /* @__PURE__ */ new Set();
  for (const match of markdown.matchAll(/^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*([\w#+.-]+)/gm)) names.add(match[1]);
  return [...names];
}
var hasFence = (markdown) => /^[ \t]{0,3}(?:`{3,}|~{3,})/m.test(markdown);
var highlighted = /* @__PURE__ */ new Map();
function highlightCode(highlighter, code, lang, theme) {
  const key = `${theme}
${lang}
${code}`;
  const known = highlighted.get(key);
  if (known !== void 0) {
    highlighted.delete(key);
    highlighted.set(key, known);
    return known;
  }
  let html;
  try {
    html = highlighter.codeToHtml(code, { lang, theme });
  } catch {
    html = highlighter.codeToHtml(code, { lang: "text", theme });
  }
  if (code.length < 2e5) {
    highlighted.set(key, html);
    if (highlighted.size > 300) highlighted.delete(highlighted.keys().next().value);
  }
  return html;
}

// src/components/graph-workspace/workspaceTree.ts
var MOLECULAR_EXTENSIONS = /* @__PURE__ */ new Set(["xyz", "extxyz", "cif", "pdb"]);
var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg"
]);
var PDF_EXTENSIONS = /* @__PURE__ */ new Set(["pdf"]);
function collectArtifacts(detail) {
  const artifacts = [];
  for (const turn of detail.turns) {
    for (const item of turn.items) {
      if (item.kind === "artifact" && item.artifact) {
        artifacts.push(item.artifact);
      }
    }
  }
  for (const item of detail.liveItems?.items ?? []) {
    if (item.kind === "artifact" && item.artifact) {
      artifacts.push(item.artifact);
    }
  }
  return artifacts;
}
function sanitizePathSegment(value) {
  return value.trim().replace(/^\/+|\/+$/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
}
function extensionOf(path) {
  return path.split(".").pop()?.toLowerCase() || "";
}
function fileNameFromPath(path) {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}
function workspaceTreeNodeToGraphNode(node) {
  const kind = node.kind === "directory" ? "directory" : "file";
  const normalized = normalizeFileSystemPath(node.path);
  const path = normalized.startsWith("/") || /^[a-z]:\//i.test(normalized) ? normalized : relativeWorkspacePath(normalized, "") ?? normalized;
  const children = (node.children ?? []).map(workspaceTreeNodeToGraphNode);
  return {
    id: `workspace:${path}`,
    name: node.name,
    path,
    kind,
    ...node.size !== void 0 ? { size: node.size } : {},
    ...node.hasChildren !== void 0 ? { hasChildren: node.hasChildren } : kind === "directory" ? { hasChildren: children.length > 0 } : {},
    ...node.childrenLoaded !== void 0 ? { childrenLoaded: node.childrenLoaded } : kind === "directory" ? { childrenLoaded: node.children !== void 0 } : {},
    ...node.truncated !== void 0 ? { truncated: node.truncated } : {},
    workspaceNode: { ...node, path },
    children
  };
}
function normalizeWorkspacePath(path) {
  return path.trim().replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+/, "");
}
function workspaceRelativeFocusPath(path, workspaceRootPath) {
  return relativeWorkspacePath(path, workspaceRootPath) ?? normalizeFileSystemPath(path);
}
function ancestorDirectoryPaths(path) {
  const normalized = normalizeWorkspacePath(path);
  const segments = normalized.split("/").filter(Boolean);
  segments.pop();
  const paths = [];
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    paths.push(current);
  }
  return paths;
}
function hasWorkspacePath(node, targetPath) {
  if (!node || !targetPath) {
    return false;
  }
  if (node.path === targetPath) {
    return true;
  }
  return node.children.some((child) => hasWorkspacePath(child, targetPath));
}
function buildMoleculePreviewSnapshot(file) {
  if (!file) {
    return null;
  }
  const extension = extensionOf(file.path);
  if (!MOLECULAR_EXTENSIONS.has(extension)) {
    return null;
  }
  return {
    content: [file.content.endsWith("\n") ? file.content : `${file.content}
`],
    format: extension === "extxyz" ? "xyz" : extension,
    name: file.name,
    uuid: file.path
  };
}
function languageForPath(path) {
  const extension = extensionOf(path);
  if (extension === "tsx" || extension === "jsx") {
    return "tsx";
  }
  if (extension === "yml") {
    return "yaml";
  }
  return extension || "text";
}
function ensureDirectory(root, segments) {
  let current = root;
  let path = "";
  for (const segment of segments) {
    path = path ? `${path}/${segment}` : segment;
    let child = current.children.find(
      (node) => node.kind === "directory" && node.name === segment
    );
    if (!child) {
      child = {
        id: `dir:${path}`,
        name: segment,
        path,
        kind: "directory",
        children: []
      };
      current.children.push(child);
    }
    current = child;
  }
  return current;
}
function addPathNode(root, path, node) {
  const segments = path.split("/").filter(Boolean);
  const fileName = segments.pop() ?? node.name;
  const parent = ensureDirectory(root, segments);
  parent.children.push({
    ...node,
    name: node.name || fileName,
    path
  });
}
function compareWorkspaceNodes(left, right) {
  if (left.kind === "directory" && right.kind !== "directory") {
    return -1;
  }
  if (left.kind !== "directory" && right.kind === "directory") {
    return 1;
  }
  return left.name.localeCompare(right.name);
}
function sortWorkspaceTree(node) {
  node.children.sort(compareWorkspaceNodes);
  for (const child of node.children) {
    sortWorkspaceTree(child);
  }
  return node;
}
function collectWorkspaceItems(detail, artifacts, status, activeView) {
  const root = {
    id: "root",
    name: detail.workspace.label ?? translate("files.workspace"),
    path: "",
    kind: "directory",
    children: []
  };
  const artifactRoot = {
    id: "artifacts",
    name: "artifacts",
    path: "artifacts",
    kind: "directory",
    children: []
  };
  for (const artifact of artifacts) {
    const title = artifact.title || artifact.id;
    const safeName = sanitizePathSegment(title) || artifact.id;
    artifactRoot.children.push({
      id: `artifact:${artifact.id}`,
      name: `${safeName}.artifact`,
      path: `artifacts/${safeName}.artifact`,
      kind: "artifact",
      artifact,
      preview: artifact.summaryText ?? artifact.type,
      detail: JSON.stringify(artifact.payload, null, 2),
      children: []
    });
  }
  const eventRoot = {
    id: "thread-events",
    name: "thread-events",
    path: "thread-events",
    kind: "directory",
    children: []
  };
  const liveRoot = {
    id: "live",
    name: "live",
    path: "live",
    kind: "directory",
    children: []
  };
  let sequence = 0;
  const addEventNode = (turnId, item, live = false) => {
    sequence += 1;
    const label = item.kind.replace(/([A-Z])/g, "-$1").toLowerCase();
    const eventPath = `${live ? "live" : `thread-events/${turnId}`}/${String(
      sequence
    ).padStart(3, "0")}-${label}.json`;
    const preview = "text" in item && typeof item.text === "string" ? item.text.slice(0, 160) : item.kind;
    const artifact = item.kind === "artifact" && item.artifact ? item.artifact : null;
    const node = artifact && live ? {
      id: `live-artifact:${artifact.id}`,
      name: artifact.title || artifact.id,
      path: eventPath,
      kind: "live-artifact",
      artifact,
      item,
      preview: artifact.summaryText ?? artifact.type,
      detail: JSON.stringify(artifact.payload, null, 2),
      children: []
    } : {
      id: `event:${item.id}`,
      name: fileNameFromPath(eventPath),
      path: eventPath,
      kind: "event",
      item,
      preview,
      detail: JSON.stringify(item, null, 2),
      children: []
    };
    if (live) {
      liveRoot.children.push(node);
      return;
    }
    addPathNode(eventRoot, eventPath.replace(/^thread-events\//, ""), node);
  };
  for (const turn of detail.turns) {
    for (const item of turn.items) {
      if (item.kind === "commandExecution" || item.kind === "webSearch" || item.kind === "fileRead" || item.kind === "fileChange" || item.kind === "agentToolCall" || item.kind === "skillToolCall" || item.kind === "toolCall" || item.kind === "hook" || item.kind === "plan" || item.kind === "reasoning") {
        addEventNode(turn.id, item);
      }
    }
  }
  for (const item of detail.liveItems?.items ?? []) {
    addEventNode(detail.thread.activeTurnId ?? "live", item, true);
  }
  void status;
  void activeView;
  root.children.push(artifactRoot, eventRoot, liveRoot);
  return sortWorkspaceTree(root);
}
function flattenWorkspaceNodes(root) {
  const map = /* @__PURE__ */ new Map();
  const visit = (node) => {
    map.set(node.id, node);
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return map;
}
function findFirstPreviewNode(node) {
  if (node.kind === "artifact" || node.kind === "live-artifact" || node.kind === "event" || node.kind === "file") {
    return node;
  }
  for (const child of node.children) {
    const found = findFirstPreviewNode(child);
    if (found) {
      return found;
    }
  }
  return null;
}
function collectAncestorPaths(path) {
  const segments = path.split("/").filter(Boolean);
  const paths = [];
  for (let index = 1; index <= segments.length; index += 1) {
    paths.push(segments.slice(0, index).join("/"));
  }
  return paths;
}

// src/components/graph-ui/Dialog.tsx
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { XIcon } from "lucide-react";
import { useState as useState3 } from "react";

// src/components/graph-ui/utils.ts
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// src/components/graph-ui/Dialog.tsx
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function Dialog({ ...props }) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(DialogPrimitive.Root, { "data-slot": "dialog", ...props });
}
function DialogTrigger({
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(DialogPrimitive.Trigger, { "data-slot": "dialog-trigger", ...props });
}
function DialogPortal({
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(DialogPrimitive.Portal, { "data-slot": "dialog-portal", ...props });
}
function DialogClose({
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(DialogPrimitive.Close, { "data-slot": "dialog-close", ...props });
}
function DialogOverlay({
  className,
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(
    DialogPrimitive.Overlay,
    {
      "data-slot": "dialog-overlay",
      className: cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      ),
      ...props
    }
  );
}
function hasOpenConfirmDialog(target) {
  return typeof document !== "undefined" && Boolean(
    document.querySelector("[data-confirm-dialog]") || target instanceof Element && target.closest("[data-confirm-dialog]") || inPromptLayer(target)
  );
}
function DialogContent({
  children,
  className,
  showCloseButton = true,
  overlayClassName,
  onPointerDownOutside,
  onFocusOutside,
  onInteractOutside,
  onEscapeKeyDown,
  onCloseAutoFocus,
  prompt = false,
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  const generation = usePromptGeneration(prompt);
  const [container] = useState3(() => prompt && typeof document !== "undefined" ? promptLayerRoot() : void 0);
  const guarded = (target) => !prompt && hasOpenConfirmDialog(target);
  return /* @__PURE__ */ jsxs4(DialogPortal, { "data-slot": "dialog-portal", ...container ? { container } : {}, children: [
    /* @__PURE__ */ jsx4(DialogOverlay, { className: overlayClassName }),
    /* @__PURE__ */ jsxs4(
      DialogPrimitive.Content,
      {
        "data-slot": "dialog-content",
        className: cn(
          "fixed left-[50%] top-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          className
        ),
        onPointerDownOutside: (event) => {
          if (guarded(event.target)) {
            event.preventDefault();
            return;
          }
          onPointerDownOutside?.(event);
        },
        onFocusOutside: (event) => {
          if (guarded(event.target)) {
            event.preventDefault();
            return;
          }
          onFocusOutside?.(event);
        },
        onInteractOutside: (event) => {
          if (guarded(event.target)) {
            event.preventDefault();
            return;
          }
          onInteractOutside?.(event);
        },
        onEscapeKeyDown: (event) => {
          if (guarded(event.target)) {
            event.preventDefault();
            return;
          }
          onEscapeKeyDown?.(event);
        },
        onCloseAutoFocus: (event) => {
          if (prompt && promptGeneration() !== generation) {
            event.preventDefault();
            return;
          }
          onCloseAutoFocus?.(event);
        },
        ...props,
        children: [
          children,
          showCloseButton ? /* @__PURE__ */ jsxs4(
            DialogPrimitive.Close,
            {
              "data-slot": "dialog-close",
              className: "absolute right-4 top-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
              children: [
                /* @__PURE__ */ jsx4(XIcon, { "data-icon": "close" }),
                /* @__PURE__ */ jsx4("span", { className: "sr-only", children: translate("workbench.close") })
              ]
            }
          ) : null
        ]
      },
      generation
    )
  ] });
}
function DialogHeader({ className, ...props }) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(
    "div",
    {
      "data-slot": "dialog-header",
      className: cn("flex flex-col gap-2 text-center sm:text-left", className),
      ...props
    }
  );
}
function DialogTitle({
  className,
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(
    DialogPrimitive.Title,
    {
      "data-slot": "dialog-title",
      className: cn("text-lg font-semibold leading-none", className),
      ...props
    }
  );
}
function DialogDescription({
  className,
  ...props
}) {
  const { locale: i18nLocale } = useI18n();
  return /* @__PURE__ */ jsx4(
    DialogPrimitive.Description,
    {
      "data-slot": "dialog-description",
      className: cn("text-sm text-muted-foreground", className),
      ...props
    }
  );
}

// src/components/changes/fileChanges.ts
import { createContext as createContext2, useContext as useContext2, useSyncExternalStore } from "react";
var CHANGE_LETTER = {
  untracked: "U",
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
  copied: "C",
  conflicted: "!",
  typeChanged: "T",
  changed: "\u2022"
};
function buildFileChanges(root, entries, additions = 0, deletions = 0) {
  const base = normalizeFileSystemPath(root).replace(/\/+$/, "");
  const files = /* @__PURE__ */ new Map();
  const folders = /* @__PURE__ */ new Map();
  for (const { path, change } of entries) {
    const file = `${base}/${path.replace(/\/+$/, "")}`;
    files.set(file, change);
    for (let end = file.lastIndexOf("/"); end > base.length; end = file.lastIndexOf("/", end - 1)) {
      const folder = file.slice(0, end);
      folders.set(folder, (folders.get(folder) ?? 0) + 1);
    }
  }
  return { root: base, files, folders, additions, deletions };
}
function changePath(path, root) {
  const name = normalizeFileSystemPath(path);
  return name.startsWith("/") || /^[a-z]:\//i.test(name) ? name : `${normalizeFileSystemPath(root).replace(/\/+$/, "")}/${name.replace(/^\.\//, "")}`;
}
var FileChangesContext = createContext2(null);
var never = () => () => {
};
var nothing = () => null;
function useFileChanges(given) {
  const nearest = useContext2(FileChangesContext);
  const source = given === void 0 ? nearest : given;
  return useSyncExternalStore(source?.subscribe ?? never, source?.get ?? nothing, nothing);
}

// src/components/changes/ChangeLetter.tsx
import { jsx as jsx5 } from "react/jsx-runtime";
function ChangeLetter({ change, letter }) {
  return /* @__PURE__ */ jsx5("span", { className: "change-letter", "data-change": change, "aria-hidden": "true", children: letter ?? CHANGE_LETTER[change] });
}

// src/components/graph-workspace/explorer/workspaceDocuments.ts
var storeKey = /* @__PURE__ */ Symbol.for("remote-codex.workspace-documents");
var documentGlobal = globalThis;
var memory = documentGlobal[storeKey] ??= {
  stores: /* @__PURE__ */ new Map(),
  listeners: /* @__PURE__ */ new Set()
};
var documentStores = memory.stores;
var documentListeners = memory.listeners;
if (typeof window !== "undefined" && !memory.unloadInstalled) {
  memory.unloadInstalled = true;
  window.addEventListener("beforeunload", (event) => {
    const protectedDocs = protectedWorkspaceDocuments();
    const approval = memory.unloadApproval;
    const approved = approval && approvalMatches(approval, protectedDocs);
    if (approved) {
      if (event.isTrusted) delete memory.unloadApproval;
      return;
    }
    if (protectedDocs.length) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}
function protectedWorkspaceDocuments() {
  return [...documentStores.values()].flatMap((store) => [...store.values()]).filter(isProtected);
}
function getDirtyWorkspaceDocumentCount() {
  return protectedWorkspaceDocuments().length;
}
function snapshotProtectedDocuments() {
  return protectedWorkspaceDocuments().map((doc) => ({ doc, revision: doc.revision, content: doc.content, baseContent: doc.baseContent, phase: doc.phase }));
}
function approvalMatches(approval, documents = protectedWorkspaceDocuments()) {
  return approval.length === documents.length && documents.every((doc) => approval.some((saved) => saved.doc === doc && saved.revision === doc.revision && saved.content === doc.content && saved.baseContent === doc.baseContent && saved.phase === doc.phase));
}
function approveWorkspaceDocumentUnloadOnce() {
  memory.unloadApproval = snapshotProtectedDocuments();
}
function prepareWorkspaceDocumentUnloadApproval() {
  const snapshot = snapshotProtectedDocuments();
  return () => {
    if (!approvalMatches(snapshot)) return false;
    memory.unloadApproval = snapshot;
    return true;
  };
}
function revokeWorkspaceDocumentUnloadApproval() {
  delete memory.unloadApproval;
}
function isProtected(doc) {
  return doc.content !== doc.baseContent || ["saving", "unknown", "conflict"].includes(doc.phase);
}
function newDraft(key, snapshot) {
  return {
    key,
    snapshot,
    content: snapshot.content ?? "",
    baseContent: snapshot.content ?? "",
    revision: 0,
    editing: false,
    phase: "clean",
    error: null
  };
}
function editDraft(doc, content) {
  return {
    ...doc,
    content,
    revision: doc.revision + 1,
    phase: ["saving", "conflict", "unknown"].includes(doc.phase) ? doc.phase : content === doc.baseContent ? "clean" : "dirty"
  };
}
function settleSave(doc, receipt) {
  const submitted = doc.submitted;
  if (!submitted || submitted.operationId !== receipt.operationId || submitted.revision !== receipt.draftRevision)
    return doc;
  if (receipt.status === "saved" && receipt.contentHash && receipt.fileIdentity) {
    return {
      ...doc,
      baseContent: submitted.content,
      snapshot: {
        ...doc.snapshot,
        content: submitted.content,
        contentHash: receipt.contentHash,
        fileIdentity: receipt.fileIdentity,
        size: receipt.size ?? doc.snapshot.size,
        workspaceRevision: receipt.workspaceRevision ?? doc.snapshot.workspaceRevision,
        encoding: receipt.encoding ?? doc.snapshot.encoding,
        bom: receipt.bom ?? doc.snapshot.bom,
        eol: receipt.eol ?? doc.snapshot.eol
      },
      phase: doc.content === submitted.content ? "clean" : "dirty",
      submitted: void 0,
      conflict: void 0,
      needsVerification: false,
      operationPending: false,
      error: null
    };
  }
  if (receipt.status === "conflict")
    return {
      ...doc,
      phase: "conflict",
      conflict: receipt.snapshot,
      conflictFrom: "save",
      submitted: void 0,
      error: receipt.snapshot ? null : translate("files.safeMissing")
    };
  if (receipt.status === "failedBeforeWrite")
    return {
      ...doc,
      phase: "error",
      submitted: void 0,
      snapshot: receipt.code === "forbidden" ? { ...doc.snapshot, readOnlyReason: "permissionDenied" } : doc.snapshot,
      error: receipt.message ?? translate("files.failedToSaveFile")
    };
  return {
    ...doc,
    phase: "unknown",
    operationPending: receipt.status === "pending",
    error: translate(
      receipt.status === "pending" ? "files.safeWaitBeforeLeave" : "files.safeUnknown"
    )
  };
}
function confirmWorkspaceDocumentLeave() {
  const protectedDocs = [...documentStores.values()].flatMap((store) => [...store.values()]).filter(isProtected);
  if (!protectedDocs.length) return true;
  if (protectedDocs.some(
    (doc) => doc.phase === "saving" || doc.phase === "unknown"
  )) {
    window.alert(translate("files.safeWaitBeforeLeave"));
    return false;
  }
  if (!window.confirm(translate("files.safeLeave"))) return false;
  for (const store of documentStores.values())
    for (const [path, doc] of store)
      if (isProtected(doc)) {
        store.delete(path);
        window.dispatchEvent(
          new CustomEvent("workspace-model-release", { detail: doc.key })
        );
      }
  for (const listener of documentListeners) listener();
  return true;
}
function downloadDraft(doc, disk = false) {
  const content = disk ? doc.conflict?.content : doc.content;
  if (content == null) return;
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${doc.snapshot.name}.${disk ? "disk-snapshot" : "draft"}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// src/components/graph-workspace/GraphHtmlPreview.tsx
import DOMPurify from "dompurify";
import { useEffect as useEffect2, useState as useState4 } from "react";
import { jsx as jsx6 } from "react/jsx-runtime";
var POLICY = "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";
var MAX_ASSETS = 32;
var MAX_ASSET_BYTES = 12 * 1024 * 1024;
function encodeAsset(blob, extension) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    if (extension === "css") {
      reader.readAsText(blob);
    } else {
      const type = extension === "svg" ? "svg+xml" : extension === "jpg" ? "jpeg" : extension;
      reader.readAsDataURL(blob.slice(0, blob.size, `image/${type}`));
    }
  });
}
async function previewDocument(content, path, read, signal) {
  const root = DOMPurify.sanitize(content, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    ADD_TAGS: ["link"],
    FORBID_TAGS: ["base", "meta", "form", "iframe", "object", "embed", "script", "template", "animate", "animatemotion", "animatetransform", "set"],
    FORBID_ATTR: ["autofocus", "ping", "srcset", "target", "xlink:href", "crossorigin", "integrity"]
  });
  if (!(root instanceof Element)) throw new Error("Missing HTML document");
  const head = root.querySelector("head");
  if (!head) throw new Error("Missing HTML head");
  const policy = root.ownerDocument.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = POLICY;
  head.prepend(policy);
  const directory = path?.slice(0, path.lastIndexOf("/") + 1);
  const assets = /* @__PURE__ */ new Map();
  let remaining = MAX_ASSET_BYTES;
  for (const node of root.querySelectorAll("link, [href], [src]")) {
    const stylesheet = node.matches('link[rel="stylesheet" i]');
    const resource = node.getAttribute(stylesheet ? "href" : "src")?.trim();
    node.removeAttribute("href");
    node.removeAttribute("src");
    if (node.matches("link") && !stylesheet) node.remove();
    if (!resource || !stylesheet && !node.matches("img")) continue;
    if (!stylesheet && /^data:image\//i.test(resource)) {
      node.setAttribute("src", resource);
      continue;
    }
    if (!read || directory === void 0 || signal.aborted || !remaining || /^(?:[a-z][\w+.-]*:|[/\\])/i.test(resource)) continue;
    const local = localFileHref(resource)?.split("#")[0];
    if (!local || local.startsWith("/") || local.includes(":")) continue;
    const asset = relativeWorkspacePath(directory + local, "");
    if (!asset) continue;
    const extension = extensionOf(asset);
    if (stylesheet ? extension !== "css" : !IMAGE_EXTENSIONS.has(extension)) continue;
    if (!assets.has(asset)) {
      if (assets.size >= MAX_ASSETS) continue;
      assets.set(asset, "");
      try {
        const blob = await read(asset, signal);
        if (signal.aborted || blob.size > remaining) continue;
        const encoded2 = await encodeAsset(blob, extension);
        if (encoded2.length <= remaining) assets.set(asset, encoded2);
      } catch {
        continue;
      }
    }
    const encoded = assets.get(asset);
    if (!encoded || encoded.length > remaining) continue;
    remaining -= encoded.length;
    if (stylesheet) {
      const style = root.ownerDocument.createElement("style");
      style.media = node.getAttribute("media") ?? "";
      style.textContent = encoded.replace(/<\/style/gi, "<\\/style");
      node.replaceWith(style);
    } else {
      node.setAttribute("src", encoded);
    }
  }
  return `<!doctype html>${root.outerHTML}`;
}
function GraphHtmlPreview({ content, name, path, truncated: truncated2, readAsset }) {
  useI18n();
  const [srcDoc, setSrcDoc] = useState4();
  useEffect2(() => {
    setSrcDoc(void 0);
    if (truncated2) return;
    const abort = new AbortController();
    void previewDocument(content, path, readAsset, abort.signal).then(
      (result) => {
        if (!abort.signal.aborted) setSrcDoc(result);
      },
      () => {
        if (!abort.signal.aborted) setSrcDoc(null);
      }
    );
    return () => abort.abort();
  }, [content, path, readAsset, truncated2]);
  if (truncated2 || !srcDoc) {
    return /* @__PURE__ */ jsx6("p", { role: "status", className: "p-5 text-sm", children: translate(truncated2 ? "files.htmlNeedsCompleteFile" : srcDoc === null ? "files.htmlUnavailable" : "files.loadingFilePreview") });
  }
  return /* @__PURE__ */ jsx6(
    "iframe",
    {
      title: translate("files.htmlPreview", { value1: name }),
      sandbox: "",
      referrerPolicy: "no-referrer",
      srcDoc,
      className: "min-h-0 w-full flex-1 border-0 bg-white"
    }
  );
}

// src/components/graph-ui/Tooltip.tsx
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
function TooltipProvider({
  delayDuration = 0,
  ...props
}) {
  return /* @__PURE__ */ jsx7(
    TooltipPrimitive.Provider,
    {
      "data-slot": "tooltip-provider",
      delayDuration,
      ...props
    }
  );
}
function Tooltip({ ...props }) {
  return /* @__PURE__ */ jsx7(TooltipProvider, { children: /* @__PURE__ */ jsx7(TooltipPrimitive.Root, { "data-slot": "tooltip", ...props }) });
}
function TooltipTrigger({
  ...props
}) {
  return /* @__PURE__ */ jsx7(TooltipPrimitive.Trigger, { "data-slot": "tooltip-trigger", ...props });
}
function TooltipContent({
  children,
  className,
  sideOffset = 0,
  arrowStyle,
  ...props
}) {
  return /* @__PURE__ */ jsx7(TooltipPrimitive.Portal, { children: /* @__PURE__ */ jsxs5(
    TooltipPrimitive.Content,
    {
      "data-slot": "tooltip-content",
      sideOffset,
      className: cn(
        "z-50 w-fit origin-(--radix-tooltip-content-transform-origin) rounded-md bg-foreground px-3 py-1.5 text-balance text-xs text-background animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
        className
      ),
      ...props,
      children: [
        children,
        /* @__PURE__ */ jsx7(TooltipPrimitive.Arrow, { "data-slot": "tooltip-arrow", width: 10, height: 5, className: "fill-foreground", style: arrowStyle })
      ]
    }
  ) });
}

// src/components/useTabScrollEdges.ts
import { useEffect as useEffect3, useLayoutEffect as useLayoutEffect2, useRef as useRef3, useState as useState5 } from "react";
function useTabScrollEdges(ref) {
  const [edges, setEdges] = useState5({ start: false, end: false });
  useLayoutEffect2(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const start = element.scrollLeft > 2;
      const end = element.scrollWidth - element.clientWidth - element.scrollLeft > 2;
      setEdges((current) => current.start === start && current.end === end ? current : { start, end });
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(element);
    const mutation = new MutationObserver(update);
    mutation.observe(element, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", update);
    return () => {
      element.removeEventListener("scroll", update);
      resize?.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [ref]);
  return { "data-overflow-start": edges.start, "data-overflow-end": edges.end };
}
function scrollIntoStrip(strip, item) {
  const box = strip.getBoundingClientRect(), at = item.getBoundingClientRect();
  const left = at.left - box.left - strip.clientLeft + strip.scrollLeft;
  const view = strip.clientWidth;
  let next = strip.scrollLeft;
  if (at.width >= view || left < next) next = left;
  else if (left + at.width > next + view) next = left + at.width - view;
  if (Math.abs(next - strip.scrollLeft) >= 1) strip.scrollLeft = next;
}
function useRevealSelectedTab(ref, edges, itemSelector, selectedSelector, selection) {
  const pending = useRef3(null);
  const selectors = useRef3({ itemSelector, selectedSelector });
  selectors.current = { itemSelector, selectedSelector };
  const reveal = useRef3(() => {
  });
  reveal.current = () => {
    const strip2 = ref.current, state = pending.current;
    if (!strip2 || !state) return;
    const item = state.item?.isConnected ? state.item : strip2.querySelector(selectors.current.selectedSelector)?.closest(selectors.current.itemSelector) ?? null;
    if (!item) {
      pending.current = null;
      return;
    }
    scrollIntoStrip(strip2, item);
    if (++state.passes >= 3) pending.current = null;
  };
  const [strip, setStrip] = useState5(null);
  useLayoutEffect2(() => {
    setStrip(ref.current);
    pending.current = { item: null, passes: 0 };
    reveal.current();
  }, [ref, selection]);
  const overflowStart = edges["data-overflow-start"], overflowEnd = edges["data-overflow-end"];
  useLayoutEffect2(() => {
    reveal.current();
  }, [overflowStart, overflowEnd]);
  useEffect3(() => {
    const surface = strip?.parentElement;
    if (!strip || !surface) return;
    let timer = 0;
    const stop = () => {
      pending.current = null;
    };
    const focus = (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target?.matches(":focus-visible")) return;
      const item = target.closest(selectors.current.itemSelector);
      if (!item || !strip.contains(item)) return;
      pending.current = { item, passes: 0 };
      reveal.current();
      window.clearTimeout(timer);
      timer = window.setTimeout(stop, 600);
    };
    surface.addEventListener("pointerdown", stop, true);
    surface.addEventListener("wheel", stop, { capture: true, passive: true });
    surface.addEventListener("touchstart", stop, { capture: true, passive: true });
    strip.addEventListener("focusin", focus);
    return () => {
      window.clearTimeout(timer);
      surface.removeEventListener("pointerdown", stop, true);
      surface.removeEventListener("wheel", stop, true);
      surface.removeEventListener("touchstart", stop, true);
      strip.removeEventListener("focusin", focus);
    };
  }, [strip]);
}

// src/components/RenameDialog.tsx
import { useRef as useRef4 } from "react";
import { createPortal } from "react-dom";
import { jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";
function RenameDialog({
  open,
  title,
  label,
  value,
  busy = false,
  error,
  description,
  submitLabel,
  onChange,
  onCancel,
  onSubmit
}) {
  useI18n();
  const windowRef = useRef4(null);
  useModalFocus(windowRef, open, busy ? void 0 : onCancel, "input");
  if (!open) {
    return null;
  }
  function handleSubmit(event) {
    event.preventDefault();
    void onSubmit();
  }
  return createPortal(
    /* @__PURE__ */ jsxs6("div", { className: "fixed inset-0 z-[95] flex items-end justify-center p-0 sm:items-center sm:p-6", children: [
      /* @__PURE__ */ jsx8(
        "button",
        {
          type: "button",
          "aria-label": translate("workbench.closeRenameDialog"),
          onClick: onCancel,
          disabled: busy,
          className: "absolute inset-0 bg-[var(--overlay-scrim)] backdrop-blur-sm disabled:cursor-not-allowed"
        }
      ),
      /* @__PURE__ */ jsxs6(
        "form",
        {
          ref: windowRef,
          role: "dialog",
          "aria-modal": "true",
          "aria-label": title,
          onSubmit: handleSubmit,
          onKeyDown: (event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              if (!busy) onCancel();
            }
          },
          className: "relative z-[1] w-full max-w-md rounded-t-2xl border border-b-0 border-[var(--theme-border)] bg-[var(--theme-panel)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[var(--theme-fg)] shadow-[var(--theme-shadow)] sm:rounded-xl sm:border-b sm:p-6",
          children: [
            /* @__PURE__ */ jsxs6("div", { className: "flex items-start justify-between gap-3", children: [
              /* @__PURE__ */ jsxs6("div", { className: "min-w-0 flex-1", children: [
                /* @__PURE__ */ jsx8("p", { className: "text-sm font-medium", children: title }),
                description ? /* @__PURE__ */ jsx8("p", { className: "mt-1 text-sm text-[var(--theme-fg-muted)]", children: description }) : null
              ] }),
              /* @__PURE__ */ jsx8(
                "button",
                {
                  type: "button",
                  "aria-label": translate("workbench.closeDialog"),
                  onClick: onCancel,
                  disabled: busy,
                  className: "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--theme-border)] text-[var(--theme-fg-muted)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                  children: /* @__PURE__ */ jsx8("svg", { "aria-hidden": "true", viewBox: "0 0 16 16", className: "h-4 w-4 fill-current", children: /* @__PURE__ */ jsx8("path", { d: "M3.22 2.47 8 7.25l4.78-4.78 1.06 1.06L9.06 8.31l4.78 4.78-1.06 1.06L8 9.37l-4.78 4.78-1.06-1.06 4.78-4.78-4.78-4.78 1.06-1.06Z" }) })
                }
              )
            ] }),
            /* @__PURE__ */ jsxs6("div", { className: "mt-5", children: [
              /* @__PURE__ */ jsx8("label", { htmlFor: "rename-dialog-input", className: "text-sm font-medium", children: label }),
              /* @__PURE__ */ jsx8(
                "input",
                {
                  id: "rename-dialog-input",
                  "aria-label": label,
                  autoFocus: true,
                  value,
                  onChange: (event) => onChange(event.target.value),
                  className: "mt-2 w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)] px-4 py-3 text-[var(--theme-fg)] outline-none transition focus:border-[var(--theme-accent-solid)]"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs6("div", { className: "mt-5 flex items-center justify-end gap-2", children: [
              /* @__PURE__ */ jsx8(
                "button",
                {
                  type: "button",
                  onClick: onCancel,
                  disabled: busy,
                  className: "rounded-md border border-[var(--theme-border)] px-4 py-2 text-sm font-medium text-[var(--theme-fg-soft)] transition hover:bg-[var(--theme-hover)] disabled:cursor-not-allowed disabled:opacity-60",
                  children: translate("workbench.cancel")
                }
              ),
              /* @__PURE__ */ jsx8(
                "button",
                {
                  type: "submit",
                  disabled: busy || !value.trim(),
                  className: "ui-action-success rounded-full px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed",
                  children: submitLabel ?? translate("workbench.save")
                }
              ),
              error ? /* @__PURE__ */ jsx8(ErrorMark, { message: error }) : null
            ] })
          ]
        }
      )
    ] }),
    document.body
  );
}

// src/components/useTabCloseFocus.ts
import { useCallback, useLayoutEffect as useLayoutEffect3, useMemo, useRef as useRef5 } from "react";
function useTabCloseFocus(ref, itemSelector, focusSelector, count) {
  const pending = useRef5(null);
  const remember = useCallback(() => {
    const strip = ref.current, focused = document.activeElement;
    if (!strip || !focused || !strip.contains(focused)) return;
    const item = focused.closest(itemSelector);
    const at = item && strip.contains(item) ? [...strip.querySelectorAll(itemSelector)].indexOf(item) : -1;
    pending.current = item && at >= 0 ? { item, at } : null;
  }, [ref, itemSelector]);
  const forget = useCallback(() => {
    pending.current = null;
  }, []);
  useLayoutEffect3(() => {
    const close = pending.current;
    if (!close || close.item.isConnected) return;
    pending.current = null;
    const strip = ref.current;
    const focused = document.activeElement;
    if (!strip || focused && focused !== document.body && focused.isConnected) return;
    const items = strip.querySelectorAll(itemSelector);
    const item = items[Math.min(close.at, items.length - 1)];
    (item?.querySelector(focusSelector) ?? item)?.focus();
  }, [ref, itemSelector, focusSelector, count]);
  return useMemo(() => ({ remember, forget }), [remember, forget]);
}

// src/components/TabScrollButtons.tsx
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";
function TabScrollButtons({ targetRef, edges }) {
  useI18n();
  const page = (direction) => {
    const strip = targetRef.current;
    if (!strip) return;
    const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    strip.scrollBy({ left: direction * Math.max(80, strip.clientWidth * 0.8), behavior: smooth ? "smooth" : "auto" });
  };
  return /* @__PURE__ */ jsxs7(Fragment, { children: [
    edges["data-overflow-start"] ? /* @__PURE__ */ jsx9(
      "button",
      {
        type: "button",
        className: "tab-scroll-button",
        "data-edge": "start",
        tabIndex: -1,
        "aria-label": translate("workbench.scrollTabsBack"),
        title: translate("workbench.scrollTabsBack"),
        onClick: () => page(-1),
        children: /* @__PURE__ */ jsx9(ChevronLeft, { "aria-hidden": "true" })
      }
    ) : null,
    edges["data-overflow-end"] ? /* @__PURE__ */ jsx9(
      "button",
      {
        type: "button",
        className: "tab-scroll-button",
        "data-edge": "end",
        tabIndex: -1,
        "aria-label": translate("workbench.scrollTabsForward"),
        title: translate("workbench.scrollTabsForward"),
        onClick: () => page(1),
        children: /* @__PURE__ */ jsx9(ChevronRight, { "aria-hidden": "true" })
      }
    ) : null
  ] });
}

// src/components/graph-workspace/GraphResizablePanels.tsx
import { GripVerticalIcon } from "lucide-react";
import * as ResizablePrimitive from "react-resizable-panels";
import { jsx as jsx10 } from "react/jsx-runtime";
function classNames(...values) {
  return values.filter(Boolean).join(" ");
}
function ResizablePanelGroup({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx10(
    ResizablePrimitive.PanelGroup,
    {
      "data-slot": "resizable-panel-group",
      className: classNames(
        "flex h-full w-full data-[panel-group-direction=vertical]:flex-col",
        className
      ),
      ...props
    }
  );
}
function ResizablePanel({
  ...props
}) {
  return /* @__PURE__ */ jsx10(ResizablePrimitive.Panel, { "data-slot": "resizable-panel", ...props });
}
function ResizableHandle({
  withHandle,
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx10(
    ResizablePrimitive.PanelResizeHandle,
    {
      "data-slot": "resizable-handle",
      className: classNames(
        "bg-border focus-visible:ring-ring relative flex w-px items-center justify-center after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:ring-1 focus-visible:ring-offset-1 focus-visible:outline-hidden data-[panel-group-direction=vertical]:h-px data-[panel-group-direction=vertical]:w-full data-[panel-group-direction=vertical]:after:left-0 data-[panel-group-direction=vertical]:after:h-1 data-[panel-group-direction=vertical]:after:w-full data-[panel-group-direction=vertical]:after:translate-x-0 data-[panel-group-direction=vertical]:after:-translate-y-1/2 [&[data-panel-group-direction=vertical]>div]:rotate-90",
        className
      ),
      ...props,
      children: withHandle ? /* @__PURE__ */ jsx10("div", { className: "bg-border z-10 flex h-4 w-3 items-center justify-center rounded-xs border", children: /* @__PURE__ */ jsx10(GripVerticalIcon, { className: "size-2.5" }) }) : null
    }
  );
}

// src/components/ZoomableImage.tsx
import { createContext as createContext3, useContext as useContext3, useEffect as useEffect4, useRef as useRef7, useState as useState7 } from "react";
import { createPortal as createPortal2 } from "react-dom";

// src/components/useImageViewport.ts
import { useRef as useRef6, useState as useState6 } from "react";
var MIN_SCALE = 0.5;
var MAX_SCALE = 5;
var clamp = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
function useImageViewport() {
  const viewportRef = useRef6(null);
  const [view, setView] = useState6({ x: 0, y: 0, scale: 1 });
  const current = useRef6(view);
  const pointers = useRef6(/* @__PURE__ */ new Map());
  const baseline = useRef6(null);
  const moved = useRef6(false);
  const [dragging, setDragging] = useState6(false);
  const commit = (next) => {
    current.current = next;
    setView(next);
  };
  function centerAndDistance() {
    const points = [...pointers.current.values()].slice(0, 2);
    const a = points[0];
    if (!a) return null;
    const b = points[1] ?? a;
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  function restartGesture() {
    const points = centerAndDistance();
    baseline.current = points ? { ...points, view: current.current } : null;
    setDragging(pointers.current.size > 0);
  }
  function local(point) {
    const element = viewportRef.current;
    if (!element) return point;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      x: point.x - rect.left - (rect.width + parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0")) / 2,
      y: point.y - rect.top - (rect.height + parseFloat(style.paddingTop || "0") - parseFloat(style.paddingBottom || "0")) / 2
    };
  }
  function updateScale(scale, clientX, clientY) {
    const old = current.current;
    const next = clamp(scale);
    const anchor = clientX === void 0 || clientY === void 0 ? { x: 0, y: 0 } : local({ x: clientX, y: clientY });
    const ratio = next / old.scale;
    commit({ scale: next, x: anchor.x - (anchor.x - old.x) * ratio, y: anchor.y - (anchor.y - old.y) * ratio });
  }
  function onPointerDown(event) {
    if (event.button !== 0) return;
    if (pointers.current.size === 0) moved.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    restartGesture();
  }
  function onPointerMove(event) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const base = baseline.current;
    const points = centerAndDistance();
    if (!base || !points) return;
    const dx = points.center.x - base.center.x;
    const dy = points.center.y - base.center.y;
    if (Math.hypot(dx, dy) > 3 || Math.abs(points.distance - base.distance) > 3) moved.current = true;
    if (pointers.current.size >= 2 && base.distance > 0) {
      const scale = clamp(base.view.scale * points.distance / base.distance);
      const ratio = scale / base.view.scale;
      const start = local(base.center);
      const end = local(points.center);
      commit({ scale, x: end.x - (start.x - base.view.x) * ratio, y: end.y - (start.y - base.view.y) * ratio });
    } else if (base.view.scale > 1) {
      commit({ ...base.view, x: base.view.x + dx, y: base.view.y + dy });
    }
  }
  function onPointerEnd(event) {
    if (!pointers.current.delete(event.pointerId)) return;
    restartGesture();
  }
  return {
    viewportRef,
    scale: view.scale,
    dragging,
    moved,
    transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
    reset: () => {
      commit({ x: 0, y: 0, scale: 1 });
      restartGesture();
    },
    updateScale,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onLostPointerCapture: onPointerEnd,
      onWheel: (event) => {
        event.preventDefault();
        updateScale(current.current.scale + (event.deltaY < 0 ? 0.25 : -0.25), event.clientX, event.clientY);
      }
    }
  };
}

// src/components/ZoomableImage.tsx
import { ChevronLeft as ChevronLeft2, ChevronRight as ChevronRight2, Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react";
import { Fragment as Fragment2, jsx as jsx11, jsxs as jsxs8 } from "react/jsx-runtime";
var MarkdownImageLinkContext = createContext3(false);
function galleryAround(image) {
  const scope = image?.closest("[data-image-gallery]");
  if (!image || !scope) return void 0;
  const images = [...scope.querySelectorAll(".thread-graph-zoomable-image-trigger img")];
  const index = images.indexOf(image);
  if (images.length < 2 || index < 0) return void 0;
  return { images: images.map((item) => ({ src: item.currentSrc || item.src, alt: item.alt })), index };
}
var IMAGE_LIGHTBOX_MIN_SCALE = 0.5;
var IMAGE_LIGHTBOX_MAX_SCALE = 5;
var IMAGE_LIGHTBOX_SCALE_STEP = 0.25;
function useFitRatio(viewportRef) {
  const [fit, setFit] = useState7(1);
  useEffect4(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const image = viewport.querySelector("img");
      if (image && image.naturalWidth > 0 && image.offsetWidth > 0) setFit(image.offsetWidth / image.naturalWidth);
    };
    measure();
    viewport.addEventListener("load", measure, true);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    return () => {
      viewport.removeEventListener("load", measure, true);
      observer?.disconnect();
    };
  }, [viewportRef]);
  return fit;
}
function zoomLabel(scale, fit) {
  const percent = Math.max(1, Math.round(scale * fit * 100));
  return scale === 1 && Math.abs(fit - 1) > 5e-3 ? translate("files.zoomFit", { value1: percent }) : `${percent}%`;
}
function GraphWorkspaceImageLightbox({
  alt: firstAlt,
  backgroundColor,
  onClose,
  src: firstSrc,
  resolveSrc,
  gallery
}) {
  const [position, setPosition] = useState7(gallery?.index ?? 0);
  const shown = gallery?.images[position];
  const src = shown?.src ?? firstSrc;
  const alt = shown?.alt ?? firstAlt;
  const { locale: i18nLocale } = useI18n();
  const { viewportRef, scale, dragging, transform, reset: resetView, updateScale, handlers, moved } = useImageViewport();
  const fit = useFitRatio(viewportRef);
  const closeButtonRef = useRef7(null);
  const backdropPointer = useRef7(true);
  const windowRef = useRef7(null);
  useModalFocus(windowRef, true, onClose, ".thread-graph-image-lightbox-close");
  const count = gallery?.images.length ?? 0;
  const step = (direction) => {
    if (!gallery) return;
    const next = position + direction;
    if (next < 0 || next >= count) return;
    setPosition(next);
    resetView();
  };
  const stepRef = useRef7(step);
  stepRef.current = step;
  useEffect4(() => {
    if (!gallery) return;
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepRef.current(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        stepRef.current(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gallery]);
  useEffect4(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  return createPortal2(
    /* @__PURE__ */ jsxs8(
      "div",
      {
        ref: windowRef,
        className: "thread-graph-image-lightbox",
        style: backgroundColor ? { backgroundColor } : void 0,
        role: "dialog",
        "aria-modal": "true",
        "aria-label": translate("files.imagePreview", { value1: alt || translate("files.workspaceImage") }),
        children: [
          /* @__PURE__ */ jsxs8(
            "div",
            {
              className: "thread-graph-image-lightbox-toolbar",
              role: "toolbar",
              "aria-label": translate("files.imageZoomControls"),
              children: [
                gallery ? /* @__PURE__ */ jsxs8(Fragment2, { children: [
                  /* @__PURE__ */ jsx11("span", { className: "thread-graph-image-lightbox-position", "aria-live": "polite", children: translate("files.imagePosition", { value1: position + 1, value2: count }) }),
                  /* @__PURE__ */ jsx11("span", { className: "thread-graph-image-lightbox-divider", "aria-hidden": "true" })
                ] }) : null,
                /* @__PURE__ */ jsx11(
                  "button",
                  {
                    type: "button",
                    onClick: () => updateScale(scale - IMAGE_LIGHTBOX_SCALE_STEP),
                    disabled: scale <= IMAGE_LIGHTBOX_MIN_SCALE,
                    title: translate("files.zoomOut"),
                    "aria-label": translate("files.zoomOut"),
                    children: /* @__PURE__ */ jsx11(Minus, { className: "h-4 w-4" })
                  }
                ),
                /* @__PURE__ */ jsxs8(
                  "button",
                  {
                    type: "button",
                    onClick: resetView,
                    className: "thread-graph-image-lightbox-scale",
                    title: translate("files.resetZoom"),
                    "aria-label": translate("files.resetZoomCurrently", { value1: zoomLabel(scale, fit) }),
                    children: [
                      /* @__PURE__ */ jsx11(RotateCcw, { className: "h-3.5 w-3.5" }),
                      /* @__PURE__ */ jsx11("span", { children: zoomLabel(scale, fit) })
                    ]
                  }
                ),
                /* @__PURE__ */ jsx11(
                  "button",
                  {
                    type: "button",
                    onClick: () => updateScale(scale + IMAGE_LIGHTBOX_SCALE_STEP),
                    disabled: scale >= IMAGE_LIGHTBOX_MAX_SCALE,
                    title: translate("files.zoomIn"),
                    "aria-label": translate("files.zoomIn"),
                    children: /* @__PURE__ */ jsx11(Plus, { className: "h-4 w-4" })
                  }
                ),
                /* @__PURE__ */ jsx11(
                  "span",
                  {
                    className: "thread-graph-image-lightbox-divider",
                    "aria-hidden": "true"
                  }
                ),
                /* @__PURE__ */ jsx11(
                  "button",
                  {
                    ref: closeButtonRef,
                    type: "button",
                    onClick: onClose,
                    title: translate("files.closeImagePreview"),
                    "aria-label": translate("files.closeImagePreview"),
                    children: /* @__PURE__ */ jsx11(X, { className: "h-4 w-4" })
                  }
                )
              ]
            }
          ),
          /* @__PURE__ */ jsx11(
            "div",
            {
              ref: viewportRef,
              className: "thread-graph-image-lightbox-viewport",
              onClick: (event) => {
                if (event.target === event.currentTarget && backdropPointer.current && !moved.current) {
                  onClose();
                }
              },
              ...handlers,
              onPointerDown: (event) => {
                backdropPointer.current = event.target === event.currentTarget;
                handlers.onPointerDown(event);
              },
              children: /* @__PURE__ */ jsx11(
                RecoverableImage,
                {
                  resolveSrc: gallery && position !== gallery.index ? void 0 : resolveSrc,
                  src,
                  alt,
                  draggable: false,
                  className: dragging ? "is-dragging" : "",
                  style: {
                    transform
                  }
                }
              )
            }
          ),
          gallery ? /* @__PURE__ */ jsxs8(Fragment2, { children: [
            /* @__PURE__ */ jsx11(
              "button",
              {
                type: "button",
                className: "thread-graph-image-lightbox-step",
                "data-edge": "start",
                disabled: position === 0,
                onClick: () => step(-1),
                "aria-label": translate("files.previousImage"),
                title: translate("files.previousImage"),
                children: /* @__PURE__ */ jsx11(ChevronLeft2, { "aria-hidden": "true" })
              }
            ),
            /* @__PURE__ */ jsx11(
              "button",
              {
                type: "button",
                className: "thread-graph-image-lightbox-step",
                "data-edge": "end",
                disabled: position >= count - 1,
                onClick: () => step(1),
                "aria-label": translate("files.nextImage"),
                title: translate("files.nextImage"),
                children: /* @__PURE__ */ jsx11(ChevronRight2, { "aria-hidden": "true" })
              }
            )
          ] }) : null
        ]
      }
    ),
    document.body
  );
}
function ZoomableImage({
  alt,
  className,
  fullSrc,
  loading: loading2,
  resolveSrc,
  src,
  width,
  height
}) {
  const { locale: i18nLocale } = useI18n();
  const triggerRef = useRef7(null);
  const [open, setOpen] = useState7(false);
  const [gallery, setGallery] = useState7();
  const insideLink = useContext3(MarkdownImageLinkContext);
  const dimension = (value) => typeof value === "number" ? value : value && /^\d+(?:\.\d+)?%?$/.test(value) ? value.endsWith("%") ? value : Number(value) : void 0;
  const imageStyle = { width: dimension(width), height: dimension(height) };
  const imageProps = { src, resolveSrc, alt, className, loading: loading2, style: imageStyle };
  function closeLightbox() {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }
  if (insideLink) return /* @__PURE__ */ jsx11(RecoverableImage, { ...imageProps });
  return /* @__PURE__ */ jsxs8(Fragment2, { children: [
    /* @__PURE__ */ jsx11(RecoverableImage, { ...imageProps, renderImage: (image) => /* @__PURE__ */ jsx11(
      "button",
      {
        ref: triggerRef,
        type: "button",
        className: "thread-graph-zoomable-image-trigger",
        style: { width: dimension(width) },
        onClick: () => {
          setGallery(galleryAround(triggerRef.current?.querySelector("img")));
          setOpen(true);
        },
        title: translate("files.openImagePreview"),
        "aria-label": translate("files.openImagePreview_bdac35", { value1: alt || translate("files.workspaceImage") }),
        children: image
      }
    ) }),
    open ? /* @__PURE__ */ jsx11(
      GraphWorkspaceImageLightbox,
      {
        src: fullSrc || src,
        resolveSrc: fullSrc ? void 0 : resolveSrc,
        alt,
        gallery,
        onClose: closeLightbox
      }
    ) : null
  ] });
}
function WorkspaceImagePreview({ src, alt }) {
  useI18n();
  const { viewportRef, scale, dragging, transform, reset, updateScale, handlers } = useImageViewport();
  const fit = useFitRatio(viewportRef);
  const [open, setOpen] = useState7(false);
  return /* @__PURE__ */ jsxs8("div", { className: "workspace-image-preview", children: [
    /* @__PURE__ */ jsxs8("div", { className: "workspace-image-controls", role: "toolbar", "aria-label": translate("files.imageZoomControls"), children: [
      /* @__PURE__ */ jsx11("button", { type: "button", onClick: () => updateScale(scale - 0.25), disabled: scale <= IMAGE_LIGHTBOX_MIN_SCALE, "aria-label": translate("files.zoomOut"), children: /* @__PURE__ */ jsx11(Minus, { size: 14 }) }),
      /* @__PURE__ */ jsx11("button", { type: "button", onClick: reset, "aria-label": translate("files.resetZoomCurrently", { value1: zoomLabel(scale, fit) }), title: translate("files.resetZoom"), children: /* @__PURE__ */ jsx11("span", { children: zoomLabel(scale, fit) }) }),
      /* @__PURE__ */ jsx11("button", { type: "button", onClick: () => updateScale(scale + 0.25), disabled: scale >= IMAGE_LIGHTBOX_MAX_SCALE, "aria-label": translate("files.zoomIn"), children: /* @__PURE__ */ jsx11(Plus, { size: 14 }) }),
      /* @__PURE__ */ jsx11("button", { type: "button", onClick: () => setOpen(true), "aria-label": translate("files.openImagePreview"), children: /* @__PURE__ */ jsx11(Maximize2, { size: 14 }) })
    ] }),
    /* @__PURE__ */ jsx11("div", { ref: viewportRef, className: "workspace-image-viewport", ...handlers, children: /* @__PURE__ */ jsx11(RecoverableImage, { src, alt, draggable: false, className: dragging ? "is-dragging" : "", style: { transform }, labelledPlaceholder: true }) }),
    open && /* @__PURE__ */ jsx11(GraphWorkspaceImageLightbox, { src, alt, onClose: () => setOpen(false) })
  ] });
}

// src/components/externalLinkProps.ts
function externalLinkProps(href) {
  if (!href) return {};
  try {
    const origin = typeof window === "undefined" ? void 0 : window.location.origin;
    const url = new URL(href, origin);
    if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== origin) {
      return { target: "_blank", rel: "noopener noreferrer" };
    }
  } catch {
  }
  return {};
}

// src/components/markdownHtml.ts
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
var schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []).filter((attribute) => attribute !== "align"), ["align", "left", "center", "right"]],
    code: [["className", /^language-./, "math-inline", "math-display"]],
    details: [...defaultSchema.attributes?.details ?? [], "open"]
  },
  strip: [...defaultSchema.strip ?? [], "style", "iframe", "object", "embed"],
  protocols: {
    ...defaultSchema.protocols,
    // Preserve adapter links and Windows drive paths; the URL transform still
    // rejects non-file drive schemes before any browser anchor is created.
    href: [...defaultSchema.protocols?.href ?? [], "file", "workspace-auto", ..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"]
  }
};
var markdownHtmlPlugins = [rehypeRaw, [rehypeSanitize, schema]];
var transcriptHtmlPlugins = [rehypeRaw, [rehypeSanitize, {
  ...schema,
  protocols: { ...schema.protocols, src: [...schema.protocols?.src ?? [], "file"] }
}]];

// src/components/WorkspaceFileLink.tsx
import { useEffect as useEffect5, useRef as useRef8, useState as useState8 } from "react";
import { createPortal as createPortal3 } from "react-dom";
import { Check, TriangleAlert } from "lucide-react";
import { Fragment as Fragment3, jsx as jsx12, jsxs as jsxs9 } from "react/jsx-runtime";
function WorkspaceFileLink({ path, line, children, onOpen, className = "thread-inline-link" }) {
  useI18n();
  const [menu, setMenu] = useState8(null);
  const [copy, setCopy] = useState8(null);
  const menuRef = useRef8(null);
  const linkRef = useRef8(null);
  const displayPath = path.startsWith("/") || /^[a-z]:/i.test(path) ? path : `./${path.replace(/^\.\//, "")}`;
  const copyValue = path.replace(/^\.\//, "") + (line ? `:${line}` : "");
  const close = (restoreFocus) => {
    setMenu(null);
    setCopy(null);
    if (restoreFocus) linkRef.current?.focus();
  };
  useMenuKeyboard(menuRef, Boolean(menu), close);
  useEffect5(() => {
    if (!menu) return;
    const dismiss = (event) => {
      if (!menuRef.current?.contains(event.target)) close(false);
    };
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [menu]);
  const show = (x, y) => {
    setCopy(null);
    setMenu({ x: Math.min(x, window.innerWidth - 190), y: Math.min(y, window.innerHeight - 100) });
  };
  const press = useLongPress(({ x, y }) => show(x, y));
  const open = () => {
    setMenu(null);
    onOpen({ path, ...line ? { line } : {} });
  };
  return /* @__PURE__ */ jsxs9(Fragment3, { children: [
    /* @__PURE__ */ jsx12(
      "a",
      {
        ref: linkRef,
        "data-file-link": "",
        href: displayPath.split("/").map(encodeURIComponent).join("/") + (line ? `#L${line}` : ""),
        title: copyValue,
        className,
        ...press,
        onClick: (event) => {
          event.preventDefault();
          open();
        },
        onContextMenu: (event) => {
          event.preventDefault();
          show(event.clientX, event.clientY);
        },
        children
      }
    ),
    menu && createPortal3(/* @__PURE__ */ jsxs9("div", { ref: menuRef, role: "menu", "aria-label": translate("files.fileLink"), className: "thread-workspace-link-menu", style: { left: Math.max(8, menu.x), top: Math.max(8, menu.y) }, children: [
      /* @__PURE__ */ jsx12("button", { type: "button", role: "menuitem", onClick: open, children: translate("files.openFile") }),
      /* @__PURE__ */ jsxs9("button", { type: "button", role: "menuitem", "data-copy-state": copy ?? void 0, onClick: async () => {
        const ok = await copyText(copyValue);
        setCopy(ok ? "copied" : "failed");
        if (ok) window.setTimeout(() => close(true), 700);
      }, children: [
        copy === "copied" ? /* @__PURE__ */ jsx12(Check, { "aria-hidden": "true" }) : copy === "failed" ? /* @__PURE__ */ jsx12(TriangleAlert, { "aria-hidden": "true" }) : null,
        copy === "copied" ? translate("common.copied") : copy === "failed" ? translate("common.copyFailed") : translate("common.copyPath")
      ] }),
      /* @__PURE__ */ jsx12("span", { className: "copy-button-status", role: "status", children: copy === "copied" ? translate("common.copied") : copy === "failed" ? translate("common.copyFailed") : "" })
    ] }), linkRef.current?.closest(".thread-ui-shell") ?? document.body)
  ] });
}

// src/components/graph-workspace/explorer/WorkspaceExplorerRow.tsx
import {
  ChevronDown,
  ChevronRight as ChevronRight3,
  File as File2,
  FileArchive,
  FileCode2,
  FileImage,
  Folder as Folder2,
  FolderOpen,
  FolderSymlink,
  LoaderCircle
} from "lucide-react";

// src/components/graph-workspace/explorer/WorkspaceNodeActions.tsx
import {
  AppWindow,
  Copy,
  Check as Check2,
  Download,
  Info,
  MoreHorizontal,
  Pencil,
  Trash2,
  TriangleAlert as TriangleAlert2
} from "lucide-react";
import { useEffect as useEffect6, useRef as useRef9, useState as useState9 } from "react";
import { createPortal as createPortal4 } from "react-dom";

// src/components/graph-workspace/explorer/WorkspaceNodeProperties.tsx
import { File, Folder, X as X2 } from "lucide-react";
import { Fragment as Fragment4, jsx as jsx13, jsxs as jsxs10 } from "react/jsx-runtime";
var bytes = (size) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = size, unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const short = `${value.toLocaleString(getLocale(), { maximumFractionDigits: unit ? 1 : 0 })} ${units[unit]}`;
  return unit ? translate("files.propertiesBytes", { size: short, bytes: size.toLocaleString(getLocale()) }) : short;
};
var when = (at) => {
  const date = at ? new Date(at) : null;
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString(getLocale(), { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : null;
};
function WorkspaceNodeProperties({ node, open, onOpenChange }) {
  useI18n();
  const info = node.workspaceNode;
  const directory = node.kind === "directory";
  const extension = !directory && node.name.includes(".") && !node.name.startsWith(".") ? node.name.split(".").pop().toUpperCase() : null;
  const folder = node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/")) : translate("files.propertiesRoot");
  const size = node.size ?? info?.size;
  const loaded = directory && node.childrenLoaded ? node.children.length : null;
  const rows = [
    [translate("files.propertiesKind"), directory ? translate("files.propertiesFolder") : extension ? translate("files.propertiesFileOf", { kind: extension }) : translate("files.propertiesFile")],
    [translate("files.propertiesLocation"), node.path.includes("/") ? /* @__PURE__ */ jsx13(PathChip, { path: folder }) : folder],
    ...size !== void 0 ? [[translate("files.propertiesSize"), bytes(size)]] : [],
    ...loaded !== null ? [[translate("files.propertiesContains"), translate("files.propertiesItems", { count: loaded })]] : [],
    ...[["files.propertiesCreated", info?.createdAt], ["files.propertiesModified", info?.modifiedAt], ["files.propertiesAccessed", info?.accessedAt]].flatMap(([label, at]) => when(at) ? [[translate(label), when(at)]] : []),
    ...info?.mode || info?.readonly !== void 0 ? [[translate("files.propertiesPermissions"), /* @__PURE__ */ jsxs10(Fragment4, { children: [
      info?.mode ? /* @__PURE__ */ jsx13("code", { children: info.mode }) : null,
      info?.readonly ? /* @__PURE__ */ jsx13("span", { className: "workspace-properties-tag", children: translate("files.propertiesReadonly") }) : null
    ] })]] : [],
    ...info?.symlink ? [[translate("files.propertiesLink"), translate("files.propertiesLinkYes")]] : []
  ];
  return /* @__PURE__ */ jsx13(Dialog, { open, onOpenChange, children: /* @__PURE__ */ jsxs10(DialogContent, { showCloseButton: false, "aria-describedby": void 0, className: "workspace-properties", overlayClassName: "workspace-properties-overlay", children: [
    /* @__PURE__ */ jsxs10("header", { children: [
      directory ? /* @__PURE__ */ jsx13(Folder, { "aria-hidden": "true" }) : /* @__PURE__ */ jsx13(File, { "aria-hidden": "true" }),
      /* @__PURE__ */ jsx13(DialogTitle, { className: "workspace-properties-title", title: node.name, children: node.name }),
      /* @__PURE__ */ jsx13(DialogClose, { className: "workspace-properties-close", "aria-label": translate("files.propertiesClose"), children: /* @__PURE__ */ jsx13(X2, { "aria-hidden": "true" }) })
    ] }),
    /* @__PURE__ */ jsx13("dl", { children: rows.map(([label, value]) => /* @__PURE__ */ jsxs10("div", { children: [
      /* @__PURE__ */ jsx13("dt", { children: label }),
      /* @__PURE__ */ jsx13("dd", { children: value })
    ] }, label)) }),
    !info?.modifiedAt ? /* @__PURE__ */ jsx13("p", { className: "workspace-properties-note", children: translate("files.propertiesOlderDevice") }) : null
  ] }) });
}

// src/components/graph-workspace/explorer/WorkspaceNodeActions.tsx
import { Fragment as Fragment5, jsx as jsx14, jsxs as jsxs11 } from "react/jsx-runtime";
function WorkspaceNodeActions({
  node,
  onOpenInTab,
  onCopyPath,
  onDownload,
  onRename,
  onDelete
}) {
  useI18n();
  const [menu, setMenu] = useState9(null);
  const [copied, setCopied] = useState9(null);
  useEffect6(() => {
    if (!menu) setCopied(null);
  }, [menu]);
  const [dialog, setDialog] = useState9(null);
  const [name, setName] = useState9(node.name);
  const [error, setError] = useState9(null);
  const [busy, setBusy] = useState9(false);
  const trigger = useRef9(null);
  const popup = useRef9(null);
  const close = () => {
    setMenu(null);
    trigger.current?.focus();
  };
  useMenuKeyboard(popup, Boolean(menu), (restore) => restore ? close() : setMenu(null));
  useEffect6(() => {
    if (!menu) return;
    const outside = (event) => {
      if (!popup.current?.contains(event.target) && !trigger.current?.contains(event.target))
        setMenu(null);
    };
    const escape = (event) => {
      if (event.key === "Escape") close();
    };
    const resize = () => setMenu(null);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", resize);
    popup.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", resize);
    };
  }, [menu]);
  const actionClass = "thread-graph-tree-action flex shrink-0 items-center justify-center rounded transition";
  const mutate = async () => {
    setBusy(true);
    setError(null);
    try {
      if (dialog === "rename") await onRename?.(node, name);
      else await onDelete?.(node);
      setDialog(null);
      trigger.current?.focus();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : translate("files.fileOperationFailed")
      );
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ jsxs11(
    "div",
    {
      className: "thread-graph-tree-actions flex shrink-0 items-center gap-0.5",
      onDoubleClick: (event) => event.stopPropagation(),
      onKeyDown: (event) => event.stopPropagation(),
      children: [
        onCopyPath && /* @__PURE__ */ jsxs11(Fragment5, { children: [
          /* @__PURE__ */ jsx14(
            "button",
            {
              type: "button",
              onClick: () => onCopyPath(node, "relative"),
              className: `${actionClass} workspace-node-quick-action`,
              title: translate("files.copyRelativePathFor", { value1: node.name }),
              "aria-label": translate("files.copyRelativePathFor", { value1: node.name }),
              children: /* @__PURE__ */ jsx14(Copy, { "data-icon": "copy-path", size: 14 })
            }
          ),
          /* @__PURE__ */ jsx14(
            "button",
            {
              type: "button",
              onClick: () => onCopyPath(node, "absolute"),
              className: `${actionClass} workspace-node-quick-action`,
              title: translate("files.copyAbsolutePathFor", { value1: node.name }),
              "aria-label": translate("files.copyAbsolutePathFor", { value1: node.name }),
              children: /* @__PURE__ */ jsx14(Copy, { "data-icon": "copy-absolute-path", size: 14 })
            }
          )
        ] }),
        (onRename || onDelete || onCopyPath || onDownload) && /* @__PURE__ */ jsx14(
          "button",
          {
            ref: trigger,
            type: "button",
            "aria-label": translate("files.moreActionsFor", { value1: node.name }),
            "aria-haspopup": "menu",
            "aria-expanded": !!menu,
            className: actionClass,
            onClick: () => {
              const box = trigger.current.getBoundingClientRect();
              setMenu(
                menu ? null : {
                  left: Math.max(
                    8,
                    Math.min(box.right - 208, window.innerWidth - 216)
                  ),
                  top: Math.max(
                    8,
                    Math.min(box.bottom + 4, window.innerHeight - 296)
                  )
                }
              );
            },
            children: /* @__PURE__ */ jsx14(MoreHorizontal, { "data-icon": "more", size: 14 })
          }
        ),
        menu && createPortal4(
          /* @__PURE__ */ jsxs11(
            "div",
            {
              ref: popup,
              role: "menu",
              "aria-label": translate("files.actionsFor", { value1: node.name }),
              className: `thread-ui-shell workspace-node-menu ${shellThemeProps(trigger.current).themeClass}`,
              "data-theme-effective": shellThemeProps(trigger.current)["data-theme-effective"],
              "data-theme-mode": shellThemeProps(trigger.current)["data-theme-mode"],
              style: {
                position: "fixed",
                left: menu.left,
                top: menu.top,
                zIndex: 1e3,
                minWidth: 176,
                maxWidth: 260,
                maxHeight: "calc(100dvh - 16px)",
                overflowX: "hidden",
                overflowY: "auto",
                background: "var(--theme-panel)",
                color: "var(--theme-fg)",
                border: "1px solid var(--theme-border)",
                borderRadius: 8,
                padding: 4,
                boxShadow: "0 8px 24px #0004"
              },
              children: [
                onOpenInTab && node.kind === "file" && /* @__PURE__ */ jsxs11("button", { role: "menuitem", type: "button", onClick: () => {
                  close();
                  onOpenInTab(node);
                }, children: [
                  /* @__PURE__ */ jsx14(AppWindow, { "data-icon": "open-in-tab", size: 14 }),
                  translate("files.openInTab")
                ] }),
                onDownload && /* @__PURE__ */ jsxs11("button", { role: "menuitem", type: "button", onClick: () => {
                  onDownload(node);
                  close();
                }, children: [
                  /* @__PURE__ */ jsx14(Download, { "data-icon": "download", size: 14 }),
                  translate("files.downloadFile")
                ] }),
                onCopyPath && /* @__PURE__ */ jsx14(Fragment5, { children: ["relative", "absolute"].map((kind) => /* @__PURE__ */ jsxs11(
                  "button",
                  {
                    role: "menuitem",
                    type: "button",
                    "data-copy-state": copied?.kind === kind ? copied.state : void 0,
                    "aria-label": translate(kind === "relative" ? "files.copyRelativePathFor" : "files.copyAbsolutePathFor", { value1: node.name }),
                    onClick: async () => {
                      const ok = await onCopyPath(node, kind) !== false;
                      setCopied({ kind, state: ok ? "copied" : "failed" });
                      if (ok) window.setTimeout(() => {
                        setCopied(null);
                        close();
                      }, 700);
                    },
                    children: [
                      copied?.kind === kind ? copied.state === "copied" ? /* @__PURE__ */ jsx14(Check2, { size: 14 }) : /* @__PURE__ */ jsx14(TriangleAlert2, { size: 14 }) : /* @__PURE__ */ jsx14(Copy, { "data-icon": kind === "relative" ? "copy-path" : "copy-absolute-path", size: 14 }),
                      copied?.kind === kind ? translate(copied.state === "copied" ? "common.copied" : "common.copyFailed") : translate(kind === "relative" ? "files.copyRelativePath" : "files.copyAbsolutePath")
                    ]
                  },
                  kind
                )) }),
                onRename && /* @__PURE__ */ jsxs11(
                  "button",
                  {
                    role: "menuitem",
                    type: "button",
                    onClick: () => {
                      setName(node.name);
                      setError(null);
                      setDialog("rename");
                      setMenu(null);
                    },
                    children: [
                      /* @__PURE__ */ jsx14(Pencil, { "data-icon": "rename", size: 14 }),
                      " ",
                      translate("files.rename_d3f4cb")
                    ]
                  }
                ),
                onDelete && /* @__PURE__ */ jsx14("div", { role: "separator", className: "workspace-node-menu-separator" }),
                onDelete && /* @__PURE__ */ jsxs11(
                  "button",
                  {
                    role: "menuitem",
                    type: "button",
                    className: "is-danger",
                    onClick: () => {
                      setError(null);
                      setDialog("delete");
                      setMenu(null);
                    },
                    children: [
                      /* @__PURE__ */ jsx14(Trash2, { "data-icon": "delete", size: 14 }),
                      " ",
                      translate("files.delete")
                    ]
                  }
                ),
                /* @__PURE__ */ jsx14("div", { role: "separator", className: "workspace-node-menu-separator" }),
                /* @__PURE__ */ jsxs11("button", { role: "menuitem", type: "button", onClick: () => {
                  setDialog("properties");
                  setMenu(null);
                }, children: [
                  /* @__PURE__ */ jsx14(Info, { "data-icon": "properties", size: 14 }),
                  translate("files.propertiesMenu")
                ] })
              ]
            }
          ),
          document.body
        ),
        /* @__PURE__ */ jsx14(WorkspaceNodeProperties, { node, open: dialog === "properties", onOpenChange: (next) => {
          if (!next) {
            setDialog(null);
            trigger.current?.focus();
          }
        } }),
        /* @__PURE__ */ jsx14(
          RenameDialog,
          {
            open: dialog === "rename",
            title: translate("files.rename", { value1: node.name }),
            label: translate("files.name"),
            value: name,
            onChange: setName,
            onCancel: () => setDialog(null),
            onSubmit: mutate,
            busy,
            error
          }
        ),
        /* @__PURE__ */ jsx14(
          ConfirmDialog,
          {
            open: dialog === "delete",
            title: translate("files.delete_c93ae0", { value1: node.name }),
            description: translate(node.kind === "directory" ? "files.deleteFolderCannotUndo" : "files.deleteFileCannotUndo", { value1: node.path }),
            onCancel: () => setDialog(null),
            onConfirm: mutate,
            busy,
            error
          }
        )
      ]
    }
  );
}

// src/components/graph-workspace/explorer/ExplorerNameBubble.tsx
import { useCallback as useCallback2, useEffect as useEffect7, useRef as useRef10, useState as useState10 } from "react";
import { createPortal as createPortal5 } from "react-dom";
import { jsx as jsx15 } from "react/jsx-runtime";
var HOVER_DELAY_MS = 400;
var PRESS_DELAY_MS = 400;
var MOVE_SLOP_PX = 10;
var hideShown = null;
var cancelWaiting = null;
function useExplorerNameBubble(name) {
  const label = useRef10(null);
  const timer = useRef10(void 0);
  const press = useRef10(null);
  const shown = useRef10(false);
  const [place, setPlace] = useState10(null);
  const clear = () => window.clearTimeout(timer.current);
  const hide = useCallback2(() => {
    clear();
    press.current = null;
    shown.current = false;
    setPlace(null);
    if (hideShown === hide) hideShown = null;
    if (cancelWaiting === hide) cancelWaiting = null;
  }, []);
  const held = useRef10(void 0);
  const release = useCallback2(() => {
    if (shown.current) {
      window.clearTimeout(held.current);
      held.current = window.setTimeout(() => {
        held.current = void 0;
      }, 600);
    }
    hide();
  }, [hide]);
  useEffect7(() => () => window.clearTimeout(held.current), []);
  useEffect7(() => hide, [hide]);
  const show = () => {
    const element = label.current;
    if (!element) return;
    const row = element.closest('[role="treeitem"]');
    const menu = row?.querySelector(".thread-graph-tree-actions") ?? null;
    if (!truncated(element) && !underMenu(element, menu)) return;
    const rowBox = (row ?? element).getBoundingClientRect();
    const start = element.getBoundingClientRect().left;
    const actions = menu?.getBoundingClientRect();
    const end = Math.min(actions && actions.width > 0 ? actions.left : rowBox.right, window.innerWidth) - 6;
    const left = Math.max(6, Math.min(start - 6, end - 160));
    const above = rowBox.top > 64;
    const ink = getComputedStyle(element).color;
    if (hideShown && hideShown !== hide) hideShown();
    if (cancelWaiting && cancelWaiting !== hide) cancelWaiting();
    hideShown = hide;
    cancelWaiting = null;
    shown.current = true;
    setPlace({
      theme: shellThemeProps(element),
      style: {
        color: ink,
        background: surfaceBehind(element),
        borderColor: `color-mix(in srgb, ${ink} 22%, transparent)`,
        position: "fixed",
        left,
        maxWidth: Math.max(160, end - left),
        zIndex: 1e3,
        ...above ? { bottom: window.innerHeight - rowBox.top + 4 } : { top: rowBox.bottom + 4 }
      }
    });
  };
  const handlers = {
    onMouseEnter: () => {
      clear();
      timer.current = window.setTimeout(show, HOVER_DELAY_MS);
      cancelWaiting = hide;
    },
    onMouseLeave: hide,
    onTouchStart: (event) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1) return;
      press.current = { x: touch.clientX, y: touch.clientY };
      clear();
      timer.current = window.setTimeout(() => {
        if (press.current) show();
      }, PRESS_DELAY_MS);
      cancelWaiting = hide;
    },
    onTouchMove: (event) => {
      const touch = event.touches[0];
      if (press.current && touch && Math.hypot(touch.clientX - press.current.x, touch.clientY - press.current.y) > MOVE_SLOP_PX) hide();
    },
    onTouchEnd: release,
    onTouchCancel: release,
    // A hold that showed the name is only a look: no tap, no system menu.
    onClickCapture: (event) => {
      if (!shown.current && held.current === void 0) return;
      window.clearTimeout(held.current);
      held.current = void 0;
      event.preventDefault();
      event.stopPropagation();
    },
    onContextMenu: (event) => {
      if (press.current) event.preventDefault();
    }
  };
  const rowFocus = {
    onFocus: (event) => {
      if (event.target === event.currentTarget && focusVisible(event.currentTarget)) {
        clear();
        show();
      }
    },
    onBlur: (event) => {
      if (event.target === event.currentTarget) hide();
    }
  };
  const bubble = place ? createPortal5(
    /* @__PURE__ */ jsx15(
      "div",
      {
        role: "tooltip",
        className: `thread-ui-shell explorer-name-bubble ${place.theme.themeClass}`,
        "data-theme-effective": place.theme["data-theme-effective"],
        style: place.style,
        children: name
      }
    ),
    document.body
  ) : null;
  return { label, handlers, rowFocus, bubble };
}
function focusVisible(element) {
  try {
    return element.matches(":focus-visible");
  } catch {
    return false;
  }
}
function underMenu(label, menu) {
  if (!menu) return false;
  const box = menu.getBoundingClientRect();
  if (box.width <= 0) return false;
  let last = null;
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.length) last = node;
  if (!last) return false;
  const range = document.createRange();
  if (typeof range.getBoundingClientRect !== "function") return false;
  range.setStart(last, Math.max(0, last.length - (/[\udc00-\udfff]/.test(last.data[last.length - 1] ?? "") ? 2 : 1)));
  range.setEnd(last, last.length);
  const solid = box.left + (parseFloat(getComputedStyle(menu).paddingLeft) || 0);
  return range.getBoundingClientRect().right > solid + 0.5;
}
function truncated(element) {
  return [element, ...element.querySelectorAll("*")].some((node) => {
    if (node.scrollWidth > node.clientWidth) return true;
    if (!/^(?:hidden|clip|auto|scroll)$/.test(getComputedStyle(node).overflowX)) return false;
    const range = document.createRange();
    if (typeof range.getBoundingClientRect !== "function") return false;
    range.selectNodeContents(node);
    return range.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.01;
  });
}

// src/components/graph-workspace/explorer/workspaceLinkedFiles.ts
var LINKED_DIRECTORY_ID_PREFIX = "linked-dir:";
function linkedParentDirectory(path) {
  const index = path.lastIndexOf("/");
  const parent = index >= 0 ? path.slice(0, index) : "";
  if (/^[a-z]:$/i.test(parent)) return `${parent}/`;
  return parent || "/";
}
function linkedDirectoryNodes(files) {
  const groups = /* @__PURE__ */ new Map();
  for (const file of files) {
    const parent = linkedParentDirectory(file.path);
    groups.set(parent, [...groups.get(parent) ?? [], file]);
  }
  return [...groups].map(([parent, children]) => ({
    id: `${LINKED_DIRECTORY_ID_PREFIX}${parent}`,
    name: parent,
    path: parent,
    kind: "directory",
    children: [...children].sort((left, right) => left.name.localeCompare(right.name)),
    childrenLoaded: true,
    hasChildren: true
  }));
}

// src/components/graph-workspace/explorer/WorkspaceExplorerRow.tsx
import { jsx as jsx16, jsxs as jsxs12 } from "react/jsx-runtime";
function iconForNode(node, expanded) {
  if (node.kind === "directory") {
    return expanded ? /* @__PURE__ */ jsx16(FolderOpen, { "data-icon": "folder-open", className: "workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400" }) : /* @__PURE__ */ jsx16(Folder2, { "data-icon": "folder", className: "workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400" });
  }
  const extension = extensionOf(node.name);
  if (extension === "zip") {
    return /* @__PURE__ */ jsx16(FileArchive, { "data-icon": "archive", className: "workspace-node-icon is-archive h-4 w-4 text-amber-600" });
  }
  if (node.kind === "file" && ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(extension)) {
    return /* @__PURE__ */ jsx16(FileImage, { "data-icon": "image", className: "workspace-node-icon is-image h-4 w-4 text-sky-500" });
  }
  if (node.kind === "artifact" || [
    "xyz",
    "extxyz",
    "cif",
    "pdf",
    "json",
    "ts",
    "tsx",
    "js",
    "jsx",
    "md",
    "yaml",
    "yml",
    "py"
  ].includes(extension)) {
    return /* @__PURE__ */ jsx16(FileCode2, { "data-icon": "code", className: "workspace-node-icon is-code h-4 w-4 text-emerald-600" });
  }
  return /* @__PURE__ */ jsx16(File2, { "data-icon": "file", className: "workspace-node-icon is-file h-4 w-4 text-slate-400 dark:text-slate-500" });
}
function workspaceFileIcon(name) {
  return iconForNode({ id: name, name, path: name, kind: "file", children: [] }, false);
}
function openRowMenu(row) {
  const trigger = row.querySelector('button[aria-haspopup="menu"]');
  if (!trigger) return false;
  trigger.click();
  return true;
}
function WorkspaceExplorerRow({
  row,
  selected,
  focused,
  loading: loading2,
  error,
  change,
  changesInside = 0,
  rowRef,
  onFocus,
  onKeyDown,
  onSelect,
  onToggle,
  onPreview,
  onPin,
  onRetry,
  onDownload,
  onOpenInTab,
  onCopyPath,
  onRename,
  onDelete
}) {
  useI18n();
  const nameBubble = useExplorerNameBubble(row.compactPathSegments?.join("/") ?? row.node.source.name);
  const node = {
    ...row.node.source,
    children: []
  };
  const isDirectory = node.kind === "directory";
  const linkedDirectory = node.id.startsWith(LINKED_DIRECTORY_ID_PREFIX);
  const canToggleDirectory = isDirectory && Boolean(node.path);
  const expanded = Boolean(row.expanded);
  const paddingLeft = `${row.depth * 0.5 + 0.5}rem`;
  const displayName = row.compactPathSegments?.join("/") ?? node.name;
  const changeLabel = change ? translate(`files.change.${change}`) : changesInside ? translate("files.changesInside", { count: changesInside }) : "";
  return /* @__PURE__ */ jsxs12(
    "div",
    {
      ref: rowRef,
      role: "treeitem",
      "aria-label": changeLabel ? `${displayName}, ${changeLabel}` : displayName,
      "aria-level": row.depth + 1,
      "aria-posinset": row.posInSet,
      "aria-setsize": row.setSize,
      "aria-selected": selected,
      ...isDirectory ? { "aria-expanded": expanded } : {},
      tabIndex: focused ? 0 : -1,
      "data-explorer-node-id": node.id,
      "data-explorer-path": node.path,
      className: `thread-graph-tree-row group relative flex min-w-0 items-center text-sm transition ${selected ? "is-selected" : ""} ${focused ? "is-focused" : ""}`,
      style: { paddingLeft },
      onFocus: (event) => {
        onFocus();
        nameBubble.rowFocus.onFocus(event);
      },
      onBlur: nameBubble.rowFocus.onBlur,
      onKeyDown: (event) => {
        if ((event.key === "ContextMenu" || event.key === "F10" && event.shiftKey) && openRowMenu(event.currentTarget)) {
          event.preventDefault();
          return;
        }
        onKeyDown(event);
      },
      onContextMenu: (event) => {
        if (openRowMenu(event.currentTarget)) event.preventDefault();
      },
      onDoubleClick: () => {
        if (!isDirectory) onPin?.(node);
      },
      children: [
        row.depth > 0 ? /* @__PURE__ */ jsx16(
          "span",
          {
            className: "thread-graph-tree-indent-guides pointer-events-none absolute inset-y-0 left-0",
            "aria-hidden": "true",
            children: Array.from({ length: row.depth }, (_, index) => /* @__PURE__ */ jsx16(
              "span",
              {
                className: "absolute inset-y-0 border-l",
                style: { left: `${index * 0.5 + 0.75}rem` }
              },
              index
            ))
          }
        ) : null,
        canToggleDirectory ? /* @__PURE__ */ jsx16(
          "button",
          {
            type: "button",
            tabIndex: -1,
            "aria-label": `${expanded ? translate("files.collapse") : translate("files.expand")} ${node.name}`,
            className: "thread-graph-tree-toggle inline-flex h-7 w-7 shrink-0 items-center justify-center sm:h-6 sm:w-6",
            onClick: () => {
              if (node.path) {
                onToggle(node.path);
              }
            },
            children: loading2 ? /* @__PURE__ */ jsx16(LoaderCircle, { className: "h-3.5 w-3.5 request-spin text-slate-400 motion-reduce:animate-none" }) : expanded ? /* @__PURE__ */ jsx16(ChevronDown, { className: "h-3.5 w-3.5 text-slate-400" }) : /* @__PURE__ */ jsx16(ChevronRight3, { className: "h-3.5 w-3.5 text-slate-400" })
          }
        ) : /* @__PURE__ */ jsx16("span", { className: "h-7 w-7 shrink-0 sm:h-6 sm:w-6", "aria-hidden": "true" }),
        /* @__PURE__ */ jsxs12(
          "button",
          {
            type: "button",
            tabIndex: -1,
            className: "flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 pr-2 text-left sm:min-h-7 sm:py-1",
            onClick: (event) => {
              onSelect(node);
              if (canToggleDirectory && event.detail < 2) onToggle(node.path);
            },
            children: [
              linkedDirectory ? /* @__PURE__ */ jsx16(FolderSymlink, { "data-icon": "folder-link", className: "workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400", "aria-hidden": "true" }) : iconForNode(node, expanded),
              linkedDirectory ? (
                // Long host paths keep their meaningful tail visible.
                /* @__PURE__ */ jsx16("span", { className: "workspace-linked-directory-label min-w-0 flex-1", title: `${displayName}
${translate("files.linkedFilesAreReadOnlyPreviews")}`, children: /* @__PURE__ */ jsx16("bdi", { children: displayName }) })
              ) : /* @__PURE__ */ jsx16("span", { ref: nameBubble.label, className: "explorer-name flex min-w-0 flex-1", ...nameBubble.handlers, children: /* @__PURE__ */ jsx16(MiddleName, { name: displayName, ranges: row.matchRanges }) })
            ]
          }
        ),
        isDirectory && error ? /* @__PURE__ */ jsx16(
          ErrorMark,
          {
            className: "mr-1",
            tabIndex: -1,
            message: error,
            onRetry: onRetry ? () => onRetry(node.path) : void 0,
            retryLabel: translate("files.retryLoading", { value1: node.name })
          }
        ) : null,
        change ? /* @__PURE__ */ jsx16("span", { className: "workspace-node-change", title: changeLabel, children: /* @__PURE__ */ jsx16(ChangeLetter, { change }) }) : changesInside ? /* @__PURE__ */ jsx16("span", { className: "workspace-node-change change-dot", title: changeLabel, "aria-hidden": "true" }) : null,
        !linkedDirectory && node.path ? /* @__PURE__ */ jsx16(
          WorkspaceNodeActions,
          {
            node,
            ...onDownload ? { onDownload } : {},
            ...onOpenInTab ? { onOpenInTab } : {},
            ...onCopyPath ? { onCopyPath } : {},
            ...onRename && !node.path.startsWith("/") && !/^[a-z]:/i.test(node.path) ? { onRename } : {},
            ...onDelete && !node.path.startsWith("/") && !/^[a-z]:/i.test(node.path) ? { onDelete } : {}
          }
        ) : null,
        nameBubble.bubble
      ]
    }
  );
}

// src/components/workbench/FilePanelContext.tsx
import { createContext as createContext4, useContext as useContext4 } from "react";
var FilePanelContext = createContext4(null);
var useFilePanel = () => useContext4(FilePanelContext);

// src/components/graph-ui/Button.tsx
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { jsx as jsx17 } from "react/jsx-runtime";
var buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium outline-none transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
        destructive: "bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        outline: "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline"
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9"
      }
    },
    defaultVariants: {
      variant: "default",
      size: "default"
    }
  }
);
function Button({
  asChild = false,
  className,
  size,
  variant,
  ...props
}) {
  const Comp = asChild ? Slot : "button";
  return /* @__PURE__ */ jsx17(
    Comp,
    {
      "data-slot": "button",
      className: cn(buttonVariants({ variant, size, className })),
      ...props
    }
  );
}

export {
  cn,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  MiddleName,
  splitPath,
  PathChip,
  useLongPress,
  Button,
  normalizeFileSystemPath,
  localFileHref,
  relativeWorkspacePath,
  ImageRecoveryProvider,
  ImageFallbackProvider,
  ImageDiagnosisProvider,
  RecoverableImage,
  ImageUnavailable,
  MarkdownImageLinkContext,
  GraphWorkspaceImageLightbox,
  ZoomableImage,
  WorkspaceImagePreview,
  externalLinkProps,
  markdownHtmlPlugins,
  transcriptHtmlPlugins,
  WorkspaceFileLink,
  CSS_VARIABLES_SYNTAX_THEME,
  syntaxThemeFor,
  grammarForLanguage,
  getGraphChatHighlighter,
  fencedLanguages,
  hasFence,
  highlightCode,
  useTabScrollEdges,
  useRevealSelectedTab,
  MOLECULAR_EXTENSIONS,
  IMAGE_EXTENSIONS,
  PDF_EXTENSIONS,
  collectArtifacts,
  extensionOf,
  workspaceTreeNodeToGraphNode,
  workspaceRelativeFocusPath,
  ancestorDirectoryPaths,
  hasWorkspacePath,
  buildMoleculePreviewSnapshot,
  languageForPath,
  collectWorkspaceItems,
  flattenWorkspaceNodes,
  findFirstPreviewNode,
  collectAncestorPaths,
  RenameDialog,
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  linkedParentDirectory,
  linkedDirectoryNodes,
  CHANGE_LETTER,
  buildFileChanges,
  changePath,
  FileChangesContext,
  useFileChanges,
  ChangeLetter,
  workspaceFileIcon,
  WorkspaceExplorerRow,
  FilePanelContext,
  useFilePanel,
  useTabCloseFocus,
  documentStores,
  documentListeners,
  getDirtyWorkspaceDocumentCount,
  approveWorkspaceDocumentUnloadOnce,
  prepareWorkspaceDocumentUnloadApproval,
  revokeWorkspaceDocumentUnloadApproval,
  isProtected,
  newDraft,
  editDraft,
  settleSave,
  confirmWorkspaceDocumentLeave,
  downloadDraft,
  TabScrollButtons,
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
  GraphHtmlPreview
};
