import {
  setTerminalPreferences,
  useDevicePlugins,
  useTerminalPreferences
} from "./chunk-BTHORX7Q.js";
import {
  CopyButton,
  ErrorMark,
  confirmAsync,
  isMacPlatform
} from "./chunk-IDNJ4EUV.js";
import "./chunk-74VWBO2R.js";
import {
  Select,
  formatNumber,
  translate,
  useI18n
} from "./chunk-B6UZ3XXA.js";
import "./chunk-7O5E2ZHX.js";

// src/plugins/builtin-plugin-modules.tsx
import { terminalPluginManifest } from "@pockymoe/plugin-terminal";

// src/plugins/deepseek-harness-plugin.ts
var DEEPSEEK_HARNESS_PLUGIN_ID = "remote-codex.deepseek-harness";
var DEEPSEEK_HARNESS_PANEL_KIND = "harness:deepseek";
var deepseekHarnessPlugin = {
  manifest: {
    id: DEEPSEEK_HARNESS_PLUGIN_ID,
    name: "DeepSeek Harness",
    version: "0.1.0",
    get description() {
      return translate("workbench.deepseekHarnessPluginDescription");
    },
    remoteCodex: ">=0.12.0",
    capabilities: {
      artifactTypes: [],
      timelineRenderers: [],
      threadPanels: [
        { id: "deepseek-harness", label: "DeepSeek Harness", kind: DEEPSEEK_HARNESS_PANEL_KIND, artifactTypes: [] }
      ]
    }
  },
  threadPanels: [
    {
      id: "deepseek-harness",
      kind: DEEPSEEK_HARNESS_PANEL_KIND,
      get label() {
        return translate("workbench.deepseekHarness");
      }
    }
  ]
};

// src/plugins/ContentQualitySettings.tsx
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from "react";
import { jsx, jsxs } from "react/jsx-runtime";
var connectionProtocols = [
  "openai_chat",
  "openai_responses",
  "anthropic",
  "gemini"
];
var presets = [
  "concise",
  "clear",
  "technical",
  "beginner",
  "copyedit"
];
var details = ["short", "balanced", "detailed"];
var contextLimits = {
  replyContextTurns: { min: 1, max: 1e3 },
  replyContextMaxChars: { min: 1, max: 1e7 }
};
var defaults = {
  connectionId: "",
  connectionFile: "",
  model: "",
  language: "zh-CN",
  preset: "clear",
  detail: "balanced",
  readerBackground: "",
  minReplyChars: 800,
  replyContextTurns: 5,
  replyContextMaxChars: 1e4,
  autoReplies: true,
  autoDocuments: false,
  documentMode: "review"
};
function readValues(snapshot) {
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 || !snapshot.values || typeof snapshot.values !== "object" || Array.isArray(snapshot.values)) {
    throw new Error("Invalid plugin settings snapshot");
  }
  const values = { ...defaults };
  for (const key of [
    "connectionId",
    "connectionFile",
    "model",
    "language",
    "readerBackground"
  ]) {
    if (typeof snapshot.values[key] === "string")
      values[key] = snapshot.values[key];
  }
  if (presets.includes(snapshot.values.preset))
    values.preset = snapshot.values.preset;
  if (details.includes(snapshot.values.detail))
    values.detail = snapshot.values.detail;
  if (typeof snapshot.values.autoReplies === "boolean")
    values.autoReplies = snapshot.values.autoReplies;
  if (typeof snapshot.values.autoDocuments === "boolean")
    values.autoDocuments = snapshot.values.autoDocuments;
  if (typeof snapshot.values.minReplyChars === "number" && Number.isSafeInteger(snapshot.values.minReplyChars) && snapshot.values.minReplyChars >= 0)
    values.minReplyChars = snapshot.values.minReplyChars;
  for (const key of ["replyContextTurns", "replyContextMaxChars"]) {
    const value = snapshot.values[key];
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= contextLimits[key].min && value <= contextLimits[key].max)
      values[key] = value;
  }
  if (snapshot.values.documentMode === "review" || snapshot.values.documentMode === "rewrite")
    values.documentMode = snapshot.values.documentMode;
  return values;
}
function isConflict(error) {
  if (!error || typeof error !== "object") return false;
  return "statusCode" in error && error.statusCode === 409 || "status" in error && error.status === 409;
}
function contextLimitsSupport(plugin) {
  if (!plugin) return void 0;
  const flagged = (value) => Boolean(value) && typeof value === "object" && value.replyContextLimits === true;
  return flagged(plugin.capabilities) || flagged(plugin);
}
function ContentQualitySettings({
  load,
  save,
  connections,
  plugin
}) {
  const { t } = useI18n();
  const scope = useId();
  const [values, setValues] = useState(null);
  const [stored, setStored] = useState({});
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("loading");
  const requestId = useRef(0);
  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setStatus("loading");
    try {
      const snapshot = await load();
      const next = readValues(snapshot);
      if (id !== requestId.current) return;
      setValues(next);
      setStored(snapshot.values);
      setRevision(snapshot.revision);
      setStatus("ready");
    } catch {
      if (id === requestId.current) setStatus("loadError");
    }
  }, [load]);
  const cancelPending = useCallback(() => {
    ++requestId.current;
  }, []);
  useEffect(() => {
    void reload();
    return cancelPending;
  }, [reload, cancelPending]);
  function update(key, value) {
    setValues((current) => current ? { ...current, [key]: value } : current);
    setStatus(
      (current) => current === "saved" || current === "saveError" ? "ready" : current
    );
  }
  async function submit() {
    if (!values || status === "loading" || status === "saving" || status === "conflict" || status === "loadError")
      return;
    const id = ++requestId.current;
    setStatus("saving");
    try {
      const body = { ...stored, ...values };
      if (!values.connectionId && !("connectionId" in stored))
        delete body.connectionId;
      for (const key of [
        "replyContextTurns",
        "replyContextMaxChars"
      ]) {
        if (limitsSupported === true) continue;
        if (limitsSupported === false) {
          if (key in stored) body[key] = stored[key];
          else delete body[key];
        } else if (!(key in stored) && values[key] === defaults[key])
          delete body[key];
      }
      const snapshot = await save({ revision, values: body });
      const next = readValues(snapshot);
      if (id !== requestId.current) return;
      setValues(next);
      setStored(snapshot.values);
      setRevision(snapshot.revision);
      setStatus("saved");
    } catch (error2) {
      if (id === requestId.current)
        setStatus(isConflict(error2) ? "conflict" : "saveError");
    }
  }
  function field(key, label, control, hint) {
    return /* @__PURE__ */ jsxs("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsx("label", { htmlFor: `${scope}-${key}`, children: label }),
      control,
      hint && /* @__PURE__ */ jsx("p", { id: `${scope}-${key}-hint`, children: hint })
    ] });
  }
  const busy = status === "loading" || status === "saving";
  const limitsSupported = contextLimitsSupport(plugin);
  const error = status === "loadError" || status === "saveError" || status === "conflict";
  return /* @__PURE__ */ jsxs(
    "form",
    {
      className: "plugin-settings-form",
      onSubmit: (event) => {
        event.preventDefault();
        void submit();
      },
      "aria-busy": busy,
      children: [
        values && /* @__PURE__ */ jsxs("fieldset", { disabled: busy, className: "plugin-settings-fields", children: [
          /* @__PURE__ */ jsxs(
            "div",
            {
              className: "plugin-settings-field",
              role: "group",
              "aria-labelledby": `${scope}-connection`,
              "aria-describedby": `${scope}-connection-hint`,
              children: [
                /* @__PURE__ */ jsx("span", { id: `${scope}-connection`, children: t("quality.connection") }),
                connections?.renderPicker({
                  connectionId: values.connectionId,
                  model: values.model,
                  protocols: connectionProtocols,
                  disabled: busy,
                  onChange: (next) => {
                    update("connectionId", next.connectionId);
                    update("model", next.model);
                  }
                }),
                /* @__PURE__ */ jsx("p", { id: `${scope}-connection-hint`, children: t(
                  !connections ? "quality.connectionUnavailable" : values.connectionId ? "quality.connectionHint" : values.connectionFile ? "quality.connectionLegacyHint" : "quality.connectionEmpty"
                ) })
              ]
            }
          ),
          field(
            "language",
            t("quality.language"),
            /* @__PURE__ */ jsx(
              "input",
              {
                id: `${scope}-language`,
                "aria-describedby": `${scope}-language-hint`,
                value: values.language,
                maxLength: 64,
                required: true,
                onChange: (event) => update("language", event.target.value)
              }
            ),
            t("quality.languageHint")
          ),
          field(
            "preset",
            t("quality.preset"),
            /* @__PURE__ */ jsx(
              Select,
              {
                id: `${scope}-preset`,
                "aria-describedby": `${scope}-preset-hint`,
                value: values.preset,
                onValueChange: (selectedValue) => update(
                  "preset",
                  selectedValue
                ),
                children: presets.map((preset) => /* @__PURE__ */ jsx("option", { value: preset, children: t(`quality.preset.${preset}`) }, preset))
              }
            ),
            t(`quality.preset.${values.preset}.description`)
          ),
          field(
            "detail",
            t("quality.detail"),
            /* @__PURE__ */ jsx(
              Select,
              {
                id: `${scope}-detail`,
                value: values.detail,
                onValueChange: (selectedValue) => update(
                  "detail",
                  selectedValue
                ),
                children: details.map((detail) => /* @__PURE__ */ jsx("option", { value: detail, children: t(`quality.detail.${detail}`) }, detail))
              }
            )
          ),
          field(
            "readerBackground",
            t("quality.readerBackground"),
            /* @__PURE__ */ jsx(
              "textarea",
              {
                id: `${scope}-readerBackground`,
                "aria-describedby": `${scope}-readerBackground-hint`,
                rows: 3,
                value: values.readerBackground,
                maxLength: 2e3,
                onChange: (event) => update("readerBackground", event.target.value)
              }
            ),
            t("quality.readerBackgroundHint")
          ),
          field(
            "minReplyChars",
            t("quality.minReplyChars"),
            /* @__PURE__ */ jsx(
              "input",
              {
                id: `${scope}-minReplyChars`,
                "aria-describedby": `${scope}-minReplyChars-hint`,
                type: "number",
                min: 0,
                max: 65536,
                step: 1,
                required: true,
                value: Number.isNaN(values.minReplyChars) ? "" : values.minReplyChars,
                onChange: (event) => update("minReplyChars", event.target.valueAsNumber)
              }
            ),
            t("quality.minReplyCharsHint")
          ),
          field(
            "replyContextTurns",
            t("quality.replyContextTurns"),
            /* @__PURE__ */ jsx(
              "input",
              {
                id: `${scope}-replyContextTurns`,
                "aria-describedby": `${scope}-replyContextTurns-hint`,
                disabled: limitsSupported === false,
                type: "number",
                min: contextLimits.replyContextTurns.min,
                max: contextLimits.replyContextTurns.max,
                step: 1,
                required: true,
                value: Number.isNaN(values.replyContextTurns) ? "" : values.replyContextTurns,
                onChange: (event) => update("replyContextTurns", event.target.valueAsNumber)
              }
            ),
            t(
              limitsSupported === false ? "quality.contextLimitsNeedUpdate" : "quality.replyContextTurnsHint"
            )
          ),
          field(
            "replyContextMaxChars",
            t("quality.replyContextMaxChars"),
            /* @__PURE__ */ jsx(
              "input",
              {
                id: `${scope}-replyContextMaxChars`,
                "aria-describedby": `${scope}-replyContextMaxChars-hint`,
                disabled: limitsSupported === false,
                type: "number",
                min: contextLimits.replyContextMaxChars.min,
                max: contextLimits.replyContextMaxChars.max,
                step: 1,
                required: true,
                value: Number.isNaN(values.replyContextMaxChars) ? "" : values.replyContextMaxChars,
                onChange: (event) => update("replyContextMaxChars", event.target.valueAsNumber)
              }
            ),
            t("quality.replyContextMaxCharsHint")
          ),
          /* @__PURE__ */ jsxs("div", { className: "plugin-settings-field", children: [
            /* @__PURE__ */ jsxs(
              "label",
              {
                className: "plugin-settings-checkbox",
                htmlFor: `${scope}-autoReplies`,
                children: [
                  /* @__PURE__ */ jsx(
                    "input",
                    {
                      id: `${scope}-autoReplies`,
                      "aria-describedby": `${scope}-autoReplies-hint`,
                      type: "checkbox",
                      checked: values.autoReplies,
                      onChange: (event) => update("autoReplies", event.target.checked)
                    }
                  ),
                  /* @__PURE__ */ jsx("span", { children: t("quality.autoReplies") })
                ]
              }
            ),
            /* @__PURE__ */ jsx("p", { id: `${scope}-autoReplies-hint`, children: t("quality.autoRepliesHint") })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "plugin-settings-field", children: [
            /* @__PURE__ */ jsxs(
              "label",
              {
                className: "plugin-settings-checkbox",
                htmlFor: `${scope}-autoDocuments`,
                children: [
                  /* @__PURE__ */ jsx(
                    "input",
                    {
                      id: `${scope}-autoDocuments`,
                      "aria-describedby": `${scope}-autoDocuments-hint`,
                      type: "checkbox",
                      checked: values.autoDocuments,
                      onChange: (event) => update("autoDocuments", event.target.checked)
                    }
                  ),
                  /* @__PURE__ */ jsx("span", { children: t("quality.autoDocuments") })
                ]
              }
            ),
            /* @__PURE__ */ jsx("p", { id: `${scope}-autoDocuments-hint`, children: t("quality.autoDocumentsHint") })
          ] }),
          field(
            "documentMode",
            t("quality.documentMode"),
            /* @__PURE__ */ jsxs(
              Select,
              {
                id: `${scope}-documentMode`,
                "aria-describedby": `${scope}-documentMode-hint`,
                value: values.documentMode,
                onValueChange: (selectedValue) => update(
                  "documentMode",
                  selectedValue
                ),
                children: [
                  /* @__PURE__ */ jsx("option", { value: "review", children: t("quality.documentMode.review") }),
                  /* @__PURE__ */ jsx("option", { value: "rewrite", children: t("quality.documentMode.rewrite") })
                ]
              }
            ),
            t("quality.documentModeHint")
          )
        ] }),
        status !== "ready" && /* @__PURE__ */ jsx(
          "p",
          {
            role: error ? "alert" : "status",
            className: error ? "plugin-settings-error" : void 0,
            children: t(
              status === "loading" ? "quality.loading" : status === "saving" ? "quality.saving" : status === "saved" ? "quality.saved" : status === "conflict" ? "quality.conflict" : status === "loadError" ? "quality.loadError" : "quality.saveError"
            )
          }
        ),
        /* @__PURE__ */ jsxs("div", { className: "plugin-settings-actions", children: [
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "submit",
              className: "plugin-settings-save",
              disabled: !values || busy || status === "conflict" || status === "loadError",
              children: t("quality.save")
            }
          ),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              disabled: busy,
              onClick: () => void reload(),
              "aria-describedby": `${scope}-reload-hint`,
              children: t("quality.reload")
            }
          )
        ] }),
        /* @__PURE__ */ jsx("p", { id: `${scope}-reload-hint`, className: "plugin-settings-hint", children: t("quality.reloadHint") })
      ]
    }
  );
}

// src/plugins/ContentQualityActionOutput.tsx
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function text(value, limit = 2e3) {
  return typeof value === "string" ? value.length > limit ? `${value.slice(0, limit)}\u2026` : value : "";
}
var statusKeys = {
  reviewed: "quality.report.reviewed",
  completed: "automation.completed",
  failed: "automation.failed",
  skipped: "automation.skipped",
  connected: "quality.report.connected"
};
var reasonKeys = {
  autoRepliesDisabled: "quality.report.repliesDisabled",
  noReply: "quality.report.noReply",
  belowMinReplyChars: "quality.report.shortReply",
  alreadyPolished: "quality.report.alreadyPolished",
  turnNotCompleted: "quality.report.turnNotCompleted",
  unsupportedMarkup: "quality.report.unsupportedMarkup"
};
function reasonText(report, t) {
  const reason = text(report.reason, 500);
  if (reason === "replyExceedsContextBudget") {
    const max = report.maxChars;
    return typeof max === "number" && Number.isSafeInteger(max) && max > 0 ? t("quality.report.exceedsContextBudget", { maxChars: formatNumber(max) }) : t("quality.report.exceedsContextBudgetPlain");
  }
  return Object.hasOwn(reasonKeys, reason) ? t(reasonKeys[reason]) : reason;
}
var statusTones = {
  reviewed: "success",
  completed: "success",
  connected: "success",
  failed: "danger"
};
function Tag({ tone = "neutral", children }) {
  return /* @__PURE__ */ jsx2("span", { className: `plugin-report-tag is-${tone}`, children });
}
function ReportStatus({ report, hideCompleted = false }) {
  const { t } = useI18n();
  const status = text(report.status, 200);
  const reason = reasonText(report, t);
  const statusKey = Object.hasOwn(statusKeys, status) ? statusKeys[status] : void 0;
  const showStatus = Boolean(status) && !(hideCompleted && status === "completed");
  return /* @__PURE__ */ jsxs2(Fragment, { children: [
    (showStatus || reason) && /* @__PURE__ */ jsxs2("p", { className: "plugin-report-line", children: [
      showStatus && /* @__PURE__ */ jsx2(Tag, { tone: Object.hasOwn(statusTones, status) ? statusTones[status] : "neutral", children: statusKey ? t(statusKey) : status }),
      reason && /* @__PURE__ */ jsx2("span", { children: reason })
    ] }),
    typeof report.error === "string" && /* @__PURE__ */ jsx2("p", { role: "status", className: "plugin-report-error", children: text(report.error) })
  ] });
}
function Model({ report }) {
  const { t } = useI18n();
  if (typeof report.model !== "string" || !report.model) return null;
  return /* @__PURE__ */ jsxs2("span", { className: "plugin-report-meta", children: [
    t("quality.model"),
    ": ",
    text(report.model, 200)
  ] });
}
function diffTone(line) {
  if (line.startsWith("@@")) return "is-hunk";
  if (line.startsWith("+") && !line.startsWith("+++")) return "is-add";
  if (line.startsWith("-") && !line.startsWith("---")) return "is-del";
  return void 0;
}
function ReportText({
  label,
  value,
  truncated,
  diff = false
}) {
  const { t } = useI18n();
  if (typeof value !== "string" || !value) return null;
  const shown = text(value, 12e3);
  return /* @__PURE__ */ jsxs2("details", { className: "plugin-report-disclosure", children: [
    /* @__PURE__ */ jsx2("summary", { children: label }),
    /* @__PURE__ */ jsx2("pre", { className: `plugin-report-pre${diff ? " quality-diff" : ""}`, children: diff ? shown.split("\n").map((line, index) => /* @__PURE__ */ jsxs2("span", { className: diffTone(line), children: [
      line,
      "\n"
    ] }, index)) : shown }),
    (truncated || value.length > 12e3) && /* @__PURE__ */ jsx2("p", { className: "plugin-report-note", children: t("automation.outputTruncated") })
  ] });
}
function DocumentReport({ report }) {
  const { t } = useI18n();
  const findings = Array.isArray(report.findings) ? report.findings.filter(
    (finding) => typeof finding === "string"
  ) : [];
  const status = text(report.status, 200);
  const statusKey = Object.hasOwn(statusKeys, status) ? statusKeys[status] : void 0;
  const reason = reasonText(report, t);
  return /* @__PURE__ */ jsxs2("article", { className: "quality-doc", "data-status": status || void 0, children: [
    /* @__PURE__ */ jsxs2("header", { className: "quality-doc-header", children: [
      /* @__PURE__ */ jsx2("h4", { className: "quality-doc-path", children: text(report.path, 4096) }),
      /* @__PURE__ */ jsxs2("span", { className: "quality-doc-tags", children: [
        status && /* @__PURE__ */ jsx2(Tag, { tone: Object.hasOwn(statusTones, status) ? statusTones[status] : "neutral", children: statusKey ? t(statusKey) : status }),
        typeof report.written === "boolean" && /* @__PURE__ */ jsx2(Tag, { tone: report.written ? "accent" : "neutral", children: t(
          report.written ? "quality.report.fileWritten" : "quality.report.fileUnchanged"
        ) }),
        findings.length > 0 && /* @__PURE__ */ jsx2(Tag, { tone: "accent", children: t(findings.length === 1 ? "quality.report.findingOne" : "quality.report.findingCount", { value1: findings.length }) })
      ] })
    ] }),
    reason && /* @__PURE__ */ jsx2("p", { className: "plugin-report-meta", children: reason }),
    typeof report.error === "string" && /* @__PURE__ */ jsx2("p", { role: "status", className: "plugin-report-error", children: text(report.error) }),
    !!findings.length && /* @__PURE__ */ jsx2("ul", { className: "quality-doc-findings", "aria-label": t("quality.report.findings"), children: findings.slice(0, 100).map((finding, index) => /* @__PURE__ */ jsx2("li", { children: text(finding) }, index)) }),
    findings.length > 100 && /* @__PURE__ */ jsx2("p", { className: "plugin-report-note", children: t("automation.outputTruncated") }),
    Array.isArray(report.findings) && !findings.length && /* @__PURE__ */ jsx2("p", { className: "plugin-report-meta", children: t("quality.report.noFindings") }),
    /* @__PURE__ */ jsxs2("div", { className: "quality-doc-actions", children: [
      /* @__PURE__ */ jsx2(
        ReportText,
        {
          label: t("quality.report.diff"),
          value: report.diff,
          truncated: report.diffTruncated === true,
          diff: true
        }
      ),
      /* @__PURE__ */ jsx2(
        ReportText,
        {
          label: t("quality.report.proposal"),
          value: report.proposedRewrite
        }
      ),
      /* @__PURE__ */ jsx2(Model, { report })
    ] })
  ] });
}
function canRenderContentQualityActionOutput({
  action,
  output
}) {
  const report = record(output);
  if (!report) return false;
  if (action === "afterTurn") return Array.isArray(report.documents);
  if (action === "reviewDocument") return typeof report.path === "string";
  return (action === "rewriteReply" || action === "testConnection") && typeof report.status === "string";
}
function ContentQualityActionOutput({
  action,
  output
}) {
  const { t } = useI18n();
  const report = record(output);
  if (!report) return null;
  if (action === "afterTurn" && Array.isArray(report.documents)) {
    const documents = report.documents.map(record).filter((value) => Boolean(value));
    const reply = record(report.reply);
    return /* @__PURE__ */ jsxs2("div", { className: "quality-report", children: [
      /* @__PURE__ */ jsx2(ReportStatus, { report, hideCompleted: true }),
      reply && /* @__PURE__ */ jsxs2("div", { className: "quality-report-reply", children: [
        /* @__PURE__ */ jsx2("span", { className: "quality-report-label", children: t("quality.report.reply") }),
        /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2(ReportStatus, { report: reply }),
          /* @__PURE__ */ jsx2(Model, { report: reply })
        ] })
      ] }),
      typeof report.documentScanError === "string" && /* @__PURE__ */ jsxs2("p", { role: "status", className: "plugin-report-error", children: [
        t("quality.report.scanError"),
        ": ",
        text(report.documentScanError)
      ] }),
      !documents.length && /* @__PURE__ */ jsx2("p", { className: "plugin-report-meta", children: t("quality.report.noDocuments") }),
      !!documents.length && /* @__PURE__ */ jsx2("div", { className: "quality-docs", children: documents.slice(0, 5).map((document, index) => /* @__PURE__ */ jsx2(DocumentReport, { report: document }, index)) }),
      (report.documentsTruncated === true || documents.length > 5) && /* @__PURE__ */ jsx2("p", { className: "plugin-report-note", children: t("quality.report.moreDocuments") })
    ] });
  }
  if (action === "reviewDocument" && typeof report.path === "string")
    return /* @__PURE__ */ jsx2(DocumentReport, { report });
  if ((action === "rewriteReply" || action === "testConnection") && typeof report.status === "string")
    return /* @__PURE__ */ jsxs2("div", { className: "quality-report", children: [
      /* @__PURE__ */ jsx2(ReportStatus, { report }),
      /* @__PURE__ */ jsx2(Model, { report })
    ] });
  return null;
}

// src/plugins/content-quality-plugin.tsx
import { jsx as jsx3 } from "react/jsx-runtime";
var CONTENT_QUALITY_PLUGIN_ID = "pockymoe.content-quality";
var contentQualityPlugin = {
  renderActionOutput: (context) => canRenderContentQualityActionOutput(context) ? /* @__PURE__ */ jsx3(ContentQualityActionOutput, { ...context }) : null,
  defaultEnabled: false,
  manifest: {
    id: CONTENT_QUALITY_PLUGIN_ID,
    get name() {
      return translate("quality.name");
    },
    version: "0.1.0",
    get description() {
      return translate("quality.description");
    },
    remoteCodex: ">=0.13.6",
    capabilities: {
      artifactTypes: [],
      timelineRenderers: [],
      threadPanels: [],
      actions: [
        "rewriteReply",
        "reviewDocument",
        "testConnection",
        "afterTurn"
      ]
    }
  },
  settingsSections: [
    {
      id: "quality",
      get label() {
        return translate("quality.name");
      },
      get description() {
        return translate("quality.description");
      },
      render: (context) => /* @__PURE__ */ jsx3(ContentQualitySettings, { ...context })
    }
  ],
  presentMessage: ({ item, streaming }) => {
    const reply = item.polishedReply;
    if (item.kind !== "agentMessage" || streaming || !reply || typeof reply.text !== "string" || !reply.text.trim() || typeof reply.sourceHash !== "string" || !/^[a-f0-9]{64}$/.test(reply.sourceHash))
      return null;
    return {
      id: `quality:${reply.sourceHash}:${reply.createdAt}`,
      text: reply.text,
      label: translate("quality.polished"),
      originalLabel: translate("quality.original"),
      validate: async () => {
        const hash = await globalThis.crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(item.text)
        );
        return Array.from(
          new Uint8Array(hash),
          (byte) => byte.toString(16).padStart(2, "0")
        ).join("") === reply.sourceHash;
      }
    };
  }
};

// src/plugins/VsCodeSettings.tsx
import { useCallback as useCallback2, useEffect as useEffect2, useRef as useRef2, useState as useState2 } from "react";
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var STATE_LABEL = {
  notInstalled: "vscodeServer.state.notInstalled",
  installing: "vscodeServer.state.installing",
  stopped: "vscodeServer.state.stopped",
  running: "vscodeServer.state.running",
  error: "vscodeServer.state.error"
};
var POLL_MS = 2e3;
function serviceOf(output) {
  if (!output || typeof output !== "object") return null;
  const value = output;
  return typeof value.state === "string" && value.state in STATE_LABEL ? value : null;
}
function VsCodeSettings({ pluginId, load, save, plugin }) {
  const { t } = useI18n();
  const run = useDevicePlugins().adapter?.runPluginAction;
  const [service, setService] = useState2(() => serviceOf(plugin?.capabilities.service));
  const [statusError, setStatusError] = useState2(null);
  const [actionError, setActionError] = useState2(null);
  const [busy, setBusy] = useState2(false);
  const [revision, setRevision] = useState2(null);
  const [stored, setStored] = useState2(null);
  const [idle, setIdle] = useState2(Number.NaN);
  const [saveState, setSaveState] = useState2("idle");
  const [loadError, setLoadError] = useState2(null);
  const [loadAttempt, setLoadAttempt] = useState2(0);
  const mounted = useRef2(true);
  useEffect2(() => () => {
    mounted.current = false;
  }, []);
  const refresh = useCallback2(async () => {
    if (!run) return;
    try {
      const next = serviceOf((await run(pluginId, "status", {})).output);
      if (!mounted.current) return;
      setService(next);
      setStatusError(null);
    } catch (failure) {
      if (mounted.current) setStatusError(failure instanceof Error ? failure.message : String(failure));
    }
  }, [pluginId, run]);
  useEffect2(() => {
    void refresh();
  }, [refresh]);
  useEffect2(() => {
    if (service?.state !== "installing") return;
    const timer = setInterval(() => {
      void refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, service?.state]);
  useEffect2(() => {
    setLoadError(null);
    load().then((snapshot) => {
      if (!mounted.current) return;
      const minutes = Number(snapshot.values.idleMinutes ?? 15);
      setRevision(snapshot.revision);
      setStored(minutes);
      setIdle(minutes);
    }, (failure) => {
      if (mounted.current) setLoadError(failure instanceof Error ? failure.message : String(failure));
    });
  }, [load, loadAttempt]);
  const act = async (action) => {
    if (!run) return;
    if (action === "remove" && !await confirmAsync({
      title: t("vscodeServer.removeTitle"),
      description: t("vscodeServer.removeDescription"),
      confirmLabel: t("vscodeServer.remove"),
      tone: "danger"
    })) return;
    setBusy(true);
    setActionError(null);
    try {
      const next = serviceOf((await run(pluginId, action, {})).output);
      if (mounted.current) setService(next);
    } catch (failure) {
      if (mounted.current) setActionError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const saveIdle = async () => {
    if (revision === null || !Number.isInteger(idle)) return;
    setSaveState("saving");
    try {
      const saved = await save({ revision, values: { idleMinutes: idle } });
      if (!mounted.current) return;
      setRevision(saved.revision);
      setStored(Number(saved.values.idleMinutes ?? idle));
      setSaveState("saved");
    } catch {
      if (mounted.current) setSaveState("failed");
    }
  };
  const state = service?.state;
  const installed = service?.installed ?? (state === "stopped" || state === "running");
  return /* @__PURE__ */ jsxs3("div", { className: "plugin-settings-form vscode-settings", children: [
    /* @__PURE__ */ jsxs3("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsx4("span", { id: `${pluginId}-state`, children: t("vscodeServer.state") }),
      /* @__PURE__ */ jsxs3("p", { className: "vscode-settings-state", "aria-labelledby": `${pluginId}-state`, role: "status", "data-state": state ?? "unknown", children: [
        /* @__PURE__ */ jsx4("span", { children: state ? t(STATE_LABEL[state]) : "\u2026" }),
        state === "error" && service?.error ? /* @__PURE__ */ jsx4(ErrorMark, { message: t("vscodeServer.state.error"), detail: service.error, onRetry: () => void act("install") }) : null,
        statusError ? /* @__PURE__ */ jsx4(ErrorMark, { message: t("vscodeServer.stateFailed"), detail: statusError, onRetry: () => void refresh() }) : null
      ] }),
      service?.version ? /* @__PURE__ */ jsx4("p", { children: t("vscodeServer.version", { version: service.version }) }) : null
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "plugin-settings-actions", children: [
      !installed && /* @__PURE__ */ jsx4("button", { type: "button", className: "plugin-settings-save", disabled: busy || !run || state === "installing", onClick: () => void act("install"), children: t(state === "error" ? "vscodeServer.retry" : "vscodeServer.install") }),
      installed && /* @__PURE__ */ jsx4("button", { type: "button", className: "vscode-settings-remove", disabled: busy || !run, onClick: () => void act("remove"), children: t("vscodeServer.remove") }),
      actionError ? /* @__PURE__ */ jsx4(ErrorMark, { message: t("vscodeServer.actionFailed"), detail: actionError }) : null
    ] }),
    /* @__PURE__ */ jsxs3("form", { className: "plugin-settings-field", onSubmit: (event) => {
      event.preventDefault();
      void saveIdle();
    }, children: [
      /* @__PURE__ */ jsx4("label", { htmlFor: `${pluginId}-idle`, children: t("vscodeServer.idleMinutes") }),
      /* @__PURE__ */ jsx4(
        "input",
        {
          id: `${pluginId}-idle`,
          type: "number",
          min: 1,
          max: 1440,
          step: 1,
          required: true,
          "aria-describedby": `${pluginId}-idle-hint`,
          disabled: revision === null || saveState === "saving",
          value: Number.isNaN(idle) ? "" : idle,
          onChange: (event) => {
            setIdle(event.target.valueAsNumber);
            setSaveState("idle");
          }
        }
      ),
      /* @__PURE__ */ jsx4("p", { id: `${pluginId}-idle-hint`, children: t("vscodeServer.idleMinutesHint") }),
      loadError ? /* @__PURE__ */ jsx4(ErrorMark, { message: t("vscodeServer.loadFailed"), detail: loadError, onRetry: () => setLoadAttempt((value) => value + 1) }) : null,
      /* @__PURE__ */ jsxs3("div", { className: "plugin-settings-actions", children: [
        /* @__PURE__ */ jsx4("button", { type: "submit", className: "plugin-settings-save", disabled: revision === null || saveState === "saving" || idle === stored || !Number.isInteger(idle), children: t("vscodeServer.save") }),
        saveState === "saved" ? /* @__PURE__ */ jsx4("span", { role: "status", className: "plugin-settings-hint", children: t("vscodeServer.saved") }) : null,
        saveState === "failed" ? /* @__PURE__ */ jsx4(ErrorMark, { message: t("vscodeServer.saveFailed"), onRetry: () => void saveIdle() }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsx4("p", { className: "settings-note plugin-settings-hint", children: t("vscodeServer.resources") }),
    /* @__PURE__ */ jsx4("p", { className: "settings-note plugin-settings-hint", children: t("vscodeServer.access") })
  ] });
}

// src/plugins/vscode-plugin.tsx
import { jsx as jsx5 } from "react/jsx-runtime";
var VSCODE_PLUGIN_ID = "pockymoe.vscode";
var vscodePlugin = {
  defaultEnabled: false,
  manifest: {
    id: VSCODE_PLUGIN_ID,
    name: "VS Code",
    version: "0.1.0",
    get description() {
      return translate("vscodeServer.description");
    },
    remoteCodex: ">=0.14.6",
    capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [] }
  },
  settingsSections: [{
    id: "editor",
    get label() {
      return translate("vscodeServer.name");
    },
    get description() {
      return translate("vscodeServer.description");
    },
    render: (context) => /* @__PURE__ */ jsx5(VsCodeSettings, { ...context })
  }]
};

// src/plugins/plane/PlaneSettings.tsx
import { useCallback as useCallback3, useEffect as useEffect3, useId as useId4, useMemo, useRef as useRef3, useState as useState5 } from "react";
import { Plus } from "lucide-react";

// src/plugins/plane/PlaneRuleForm.tsx
import { useId as useId2, useState as useState3 } from "react";

// src/plugins/plane/planeRules.ts
var EVENTS = ["created", "updated", "commented", "commentEdited"];
var SLACK_REPORT = "slack.report";
var TRIGGERS = ["bug_tag", "mention"];
var CHANNEL = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
var PRIORITIES = ["urgent", "high", "medium", "low", "none"];
var STATE_GROUPS = ["backlog", "unstarted", "started", "completed", "cancelled", "triage"];
var ORIGINS = ["plane", "slack", "github"];
var ORIGIN = /^[a-z][a-z0-9_-]{0,31}$/;
var KINDS = ["status", "result", "question", "task"];
var MAX_RULES = 50;
var MAX_PATTERN = 500;
var TEMPLATE_MAX = 4e3;
var DEFAULT_SUBJECT = "Plane {identifier}: {event}";
var DEFAULT_BODY = 'Plane work item {identifier} matched rule "{rule}" ({event}). Link: {url}';
var BODY_FIELDS = ["identifier", "url", "project", "priority", "stateGroup", "event", "rule", "workItemId", "changedFields", "origin"];
var FREE_TEXT_FIELDS = ["title", "state", "labels", "assignees", "actor", "projectName"];
var DEFAULT_SLACK_SUBJECT = "Slack report in #{channelName} ({trigger})";
var DEFAULT_SLACK_BODY = 'New Slack report {ref} matched rule "{rule}". Message: {permalink}';
var SLACK_BODY_FIELDS = ["ref", "channel", "channelName", "trigger", "permalink", "event", "rule", "origin"];
var SLACK_FREE_TEXT_FIELDS = ["reporter"];
var isSlackRule = (rule) => rule.events.includes(SLACK_REPORT);
function emptyRule() {
  return {
    name: "",
    enabled: true,
    events: ["created"],
    fields: [],
    labelsAdded: [],
    assigneesAdded: [],
    projects: [],
    labelsAny: [],
    labelsAll: [],
    labelsNone: [],
    priorities: [],
    stateGroups: [],
    assignees: [],
    creators: [],
    excludeActors: [],
    origins: [],
    slackChannels: [],
    triggers: [],
    slackPrivate: null,
    title: "",
    description: "",
    comment: "",
    thread: "",
    mode: "inbox",
    kind: "status",
    subject: DEFAULT_SUBJECT,
    body: DEFAULT_BODY,
    once: false
  };
}
var strings = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
var text2 = (v, fallback = "") => typeof v === "string" ? v : fallback;
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
function switchKind(rule, slack) {
  const [subject, body] = slack ? [DEFAULT_SUBJECT, DEFAULT_BODY] : [DEFAULT_SLACK_SUBJECT, DEFAULT_SLACK_BODY];
  const [nextSubject, nextBody] = slack ? [DEFAULT_SLACK_SUBJECT, DEFAULT_SLACK_BODY] : [DEFAULT_SUBJECT, DEFAULT_BODY];
  return {
    ...rule,
    events: slack ? [SLACK_REPORT] : ["created"],
    subject: rule.subject === subject ? nextSubject : rule.subject,
    body: rule.body === body ? nextBody : rule.body
  };
}
function fromJson(raw) {
  const r = obj(raw);
  const updated = obj(r.updated);
  const match = obj(r.match);
  const labels = Array.isArray(match.labels) ? { any: match.labels } : obj(match.labels);
  const deliver = obj(r.deliver);
  const mode = deliver.mode === "task" ? "task" : "inbox";
  const kind = KINDS.includes(deliver.kind) ? deliver.kind : mode === "task" ? "task" : "status";
  const events = strings(r.events).filter((e) => EVENTS.includes(e) || e === SLACK_REPORT);
  const slack = events.includes(SLACK_REPORT);
  return {
    name: text2(r.name),
    enabled: r.enabled !== false,
    events,
    fields: strings(updated.fields),
    labelsAdded: strings(updated.labelsAdded),
    assigneesAdded: strings(updated.assigneesAdded),
    projects: strings(match.projects),
    labelsAny: strings(labels.any),
    labelsAll: strings(labels.all),
    labelsNone: strings(labels.none),
    priorities: strings(match.priorities),
    stateGroups: strings(match.stateGroups),
    assignees: strings(match.assignees),
    creators: strings(match.creators),
    excludeActors: strings(match.excludeActors),
    origins: strings(match.origins).map((o) => o.trim().toLowerCase()),
    slackChannels: strings(match.slackChannels),
    triggers: strings(match.triggers).map((t) => t.trim().toLowerCase()),
    slackPrivate: typeof match.slackPrivate === "boolean" ? match.slackPrivate : null,
    title: text2(match.title),
    description: text2(match.description),
    comment: text2(match.comment),
    thread: text2(deliver.thread),
    mode,
    kind,
    subject: text2(deliver.subject, slack ? DEFAULT_SLACK_SUBJECT : DEFAULT_SUBJECT),
    body: text2(deliver.body, slack ? DEFAULT_SLACK_BODY : DEFAULT_BODY),
    once: deliver.once === true
  };
}
function toJson(rule) {
  const put = (target, key, value) => {
    if (Array.isArray(value) ? value.length : value) target[key] = value;
  };
  const slack = isSlackRule(rule);
  const updated = {};
  if (!slack && rule.events.includes("updated")) {
    put(updated, "fields", rule.fields);
    put(updated, "labelsAdded", rule.labelsAdded);
    put(updated, "assigneesAdded", rule.assigneesAdded);
  }
  const labels = {};
  put(labels, "any", rule.labelsAny);
  put(labels, "all", rule.labelsAll);
  put(labels, "none", rule.labelsNone);
  const match = {};
  if (slack) {
    put(match, "slackChannels", rule.slackChannels);
    put(match, "triggers", rule.triggers);
    if (rule.slackPrivate !== null) match.slackPrivate = rule.slackPrivate;
  } else {
    put(match, "projects", rule.projects);
    if (Object.keys(labels).length) match.labels = labels;
    for (const key of ["priorities", "stateGroups", "assignees", "creators", "excludeActors", "origins", "title", "description", "comment"])
      put(match, key, rule[key]);
  }
  const deliver = { thread: rule.thread.trim(), mode: rule.mode };
  if (rule.mode !== "task") deliver.kind = rule.kind;
  if (rule.subject !== (slack ? DEFAULT_SLACK_SUBJECT : DEFAULT_SUBJECT)) deliver.subject = rule.subject;
  if (rule.body !== (slack ? DEFAULT_SLACK_BODY : DEFAULT_BODY)) deliver.body = rule.body;
  if (rule.once) deliver.once = true;
  const out = { name: rule.name.trim(), enabled: rule.enabled, events: rule.events };
  if (Object.keys(updated).length) out.updated = updated;
  out.match = match;
  out.deliver = deliver;
  return out;
}
function splitList(value) {
  return value.split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
}
var NAME = /^[A-Za-z0-9][A-Za-z0-9 _.:-]{0,63}$/;
var THREAD = /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,199}$/;
var PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
function templateProblems(template, subject, field, slack = false) {
  const problems = [];
  if ([...template].length > TEMPLATE_MAX) problems.push({ field, key: "plane.error.templateLong", values: { max: TEMPLATE_MAX } });
  const [body, free] = slack ? [SLACK_BODY_FIELDS, SLACK_FREE_TEXT_FIELDS] : [BODY_FIELDS, FREE_TEXT_FIELDS];
  const allowed = subject ? [...body, ...free] : body;
  for (const [, name] of template.matchAll(PLACEHOLDER)) {
    if (allowed.includes(name)) continue;
    problems.push(free.includes(name) && !subject ? { field, key: "plane.error.freeTextInBody", values: { name: `{${name}}` } } : { field, key: "plane.error.unknownPlaceholder", values: { name: `{${name}}` } });
  }
  return problems;
}
function patternProblem(pattern, field) {
  if (!pattern) return null;
  if ([...pattern].length > MAX_PATTERN) return { field, key: "plane.error.patternLong", values: { max: MAX_PATTERN } };
  try {
    new RegExp(pattern, "i");
    return null;
  } catch {
    return { field, key: "plane.error.pattern" };
  }
}
function ruleProblems(rule, others) {
  const problems = [];
  const name = rule.name.trim();
  if (!NAME.test(name)) problems.push({ field: "name", key: "plane.error.name" });
  else if (others.some((other) => other.trim().toLowerCase() === name.toLowerCase())) problems.push({ field: "name", key: "plane.error.duplicate" });
  const slack = isSlackRule(rule);
  if (!rule.events.length) problems.push({ field: "events", key: "plane.error.events" });
  if (slack && rule.events.length > 1) problems.push({ field: "events", key: "plane.error.slackAlone" });
  if (!slack && !rule.events.includes("updated") && (rule.fields.length || rule.labelsAdded.length || rule.assigneesAdded.length))
    problems.push({ field: "updated", key: "plane.error.updatedNeedsEvent" });
  if (slack && rule.slackChannels.some((c) => !CHANNEL.test(c.trim().replace(/^#/, "")))) problems.push({ field: "slackChannels", key: "plane.error.channel" });
  if (slack && rule.triggers.some((t) => !TRIGGERS.includes(t))) problems.push({ field: "triggers", key: "plane.error.trigger" });
  for (const field of slack ? [] : ["title", "description", "comment"]) {
    const problem = patternProblem(rule[field], field);
    if (problem) problems.push(problem);
  }
  if (!slack && rule.origins.some((origin) => !ORIGIN.test(origin))) problems.push({ field: "origins", key: "plane.error.origin" });
  if (!THREAD.test(rule.thread.trim())) problems.push({ field: "thread", key: "plane.error.thread" });
  if (rule.mode === "task" && rule.kind !== "task") problems.push({ field: "kind", key: "plane.error.taskKind" });
  problems.push(...templateProblems(rule.subject, true, "subject", slack), ...templateProblems(rule.body, false, "body", slack));
  return problems;
}
function rulesProblems(rules) {
  const out = /* @__PURE__ */ new Map();
  rules.forEach((rule, index) => {
    const others = rules.filter((_, i) => i < index).map((r) => r.name);
    const problems = ruleProblems(rule, others);
    if (problems.length) out.set(index, problems);
  });
  return out;
}

// src/plugins/plane/PlaneRuleForm.tsx
import { Fragment as Fragment2, jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
function PlaneRuleForm({ initial, others, onDone, onCancel }) {
  const { t } = useI18n();
  const scope = useId2();
  const [rule, setRule] = useState3(initial);
  const [lists, setLists] = useState3(() => {
    const out = {};
    for (const key of ["fields", "labelsAdded", "assigneesAdded", "projects", "labelsAny", "labelsAll", "labelsNone", "assignees", "creators", "excludeActors", "slackChannels"])
      out[key] = initial[key].join(", ");
    return out;
  });
  const [touched, setTouched] = useState3(false);
  const problems = ruleProblems(rule, others);
  const problemsFor = (field2) => problems.filter((p) => p.field === field2);
  const update = (patch) => setRule((current) => ({ ...current, ...patch }));
  const toggle = (list2, value) => list2.includes(value) ? list2.filter((v) => v !== value) : [...list2, value];
  const problemLines = (field2) => {
    const list2 = problemsFor(field2);
    if (!list2.length || !touched) return null;
    return list2.map((p, i) => /* @__PURE__ */ jsx6("p", { id: `${scope}-${field2}-problem`, className: "plane-rule-problem", role: "alert", children: t(p.key, p.values) }, i));
  };
  const field = (key, label, control, hint) => /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
    /* @__PURE__ */ jsx6("label", { htmlFor: `${scope}-${key}`, children: t(label) }),
    control,
    hint && /* @__PURE__ */ jsx6("p", { id: `${scope}-${key}-hint`, children: hint }),
    problemLines(key)
  ] });
  const input = (key, extra = {}) => /* @__PURE__ */ jsx6(
    "input",
    {
      id: `${scope}-${key}`,
      value: rule[key],
      spellCheck: false,
      autoComplete: "off",
      placeholder: extra.placeholder,
      className: extra.mono ? "plane-mono" : void 0,
      "aria-invalid": touched && problemsFor(key).length ? true : void 0,
      onChange: (event) => update({ [key]: event.target.value })
    }
  );
  const list = (key, label, placeholder, hint) => /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
    /* @__PURE__ */ jsx6("label", { htmlFor: `${scope}-${key}`, children: t(label) }),
    /* @__PURE__ */ jsx6(
      "input",
      {
        id: `${scope}-${key}`,
        value: lists[key],
        spellCheck: false,
        autoComplete: "off",
        placeholder,
        onChange: (event) => {
          const value = event.target.value;
          setLists((current) => ({ ...current, [key]: value }));
          update({ [key]: splitList(value) });
        }
      }
    ),
    hint && /* @__PURE__ */ jsx6("p", { children: hint }),
    problemLines(key)
  ] });
  const checks = (legend, values, selected, onChange, label, field2) => /* @__PURE__ */ jsxs4("fieldset", { className: "plugin-settings-field plane-checks", children: [
    /* @__PURE__ */ jsx6("legend", { children: t(legend) }),
    /* @__PURE__ */ jsx6("div", { className: "plane-check-row", children: values.map((value) => /* @__PURE__ */ jsxs4("label", { className: "plugin-settings-checkbox", children: [
      /* @__PURE__ */ jsx6("input", { type: "checkbox", checked: selected.includes(value), onChange: () => onChange(toggle(selected, value)) }),
      /* @__PURE__ */ jsx6("span", { children: label(value) })
    ] }, value)) }),
    field2 ? problemLines(field2) : null
  ] });
  const slack = isSlackRule(rule);
  const bodyFields = slack ? SLACK_BODY_FIELDS : BODY_FIELDS;
  const freeFields = slack ? SLACK_FREE_TEXT_FIELDS : FREE_TEXT_FIELDS;
  return /* @__PURE__ */ jsxs4("div", { className: "plane-rule-form", role: "group", "aria-label": t(initial.name ? "plane.rule.editTitle" : "plane.rule.addTitle"), children: [
    /* @__PURE__ */ jsx6("h4", { children: t(initial.name ? "plane.rule.editTitle" : "plane.rule.addTitle") }),
    field("name", "plane.rule.name", input("name"), t("plane.rule.nameHint")),
    /* @__PURE__ */ jsx6("div", { className: "plugin-settings-field", children: /* @__PURE__ */ jsxs4("label", { className: "plugin-settings-checkbox", children: [
      /* @__PURE__ */ jsx6("input", { type: "checkbox", checked: rule.enabled, onChange: (event) => update({ enabled: event.target.checked }) }),
      /* @__PURE__ */ jsx6("span", { children: t("plane.rule.enabled") })
    ] }) }),
    /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsx6("span", { id: `${scope}-kind-of`, children: t("plane.rule.for") }),
      /* @__PURE__ */ jsx6("div", { role: "radiogroup", "aria-labelledby": `${scope}-kind-of`, className: "product-segmented is-compact plane-segmented", children: [false, true].map((value) => /* @__PURE__ */ jsx6(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": slack === value,
          className: "product-segment",
          onClick: () => {
            if (slack !== value) setRule((current) => switchKind(current, value));
          },
          children: t(value ? "plane.rule.forSlack" : "plane.rule.forWorkItems")
        },
        String(value)
      )) }),
      /* @__PURE__ */ jsx6("p", { children: t(slack ? "plane.rule.forSlackHint" : "plane.rule.forWorkItemsHint") })
    ] }),
    slack ? /* @__PURE__ */ jsxs4(Fragment2, { children: [
      /* @__PURE__ */ jsx6("h5", { children: t("plane.rule.conditions") }),
      /* @__PURE__ */ jsx6("p", { className: "plugin-settings-hint", children: t("plane.rule.conditionsHint") }),
      list("slackChannels", "plane.rule.slackChannels", "bugs, C0123ABCD", t("plane.rule.slackChannelsHint")),
      checks("plane.rule.triggers", TRIGGERS, rule.triggers, (triggers) => update({ triggers }), (v) => t(`plane.trigger.${v}`), "triggers"),
      /* @__PURE__ */ jsx6("p", { className: "plugin-settings-hint", children: t("plane.rule.triggersHint") }),
      /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
        /* @__PURE__ */ jsx6("span", { id: `${scope}-private`, children: t("plane.rule.slackPrivate") }),
        /* @__PURE__ */ jsx6("div", { role: "radiogroup", "aria-labelledby": `${scope}-private`, className: "product-segmented is-compact plane-segmented", children: [null, true, false].map((value) => /* @__PURE__ */ jsx6(
          "button",
          {
            type: "button",
            role: "radio",
            "aria-checked": rule.slackPrivate === value,
            className: "product-segment",
            onClick: () => update({ slackPrivate: value }),
            children: t(value === null ? "plane.rule.slackPrivateAny" : value ? "plane.rule.slackPrivateOnly" : "plane.rule.slackPublicOnly")
          },
          String(value)
        )) }),
        /* @__PURE__ */ jsx6("p", { children: t("plane.rule.slackPrivateHint") })
      ] })
    ] }) : /* @__PURE__ */ jsxs4(Fragment2, { children: [
      checks("plane.rule.events", EVENTS, rule.events, (events) => update({ events }), (v) => t(`plane.event.${v}`), "events"),
      rule.events.includes("updated") && /* @__PURE__ */ jsxs4("div", { className: "plane-rule-group", children: [
        list("fields", "plane.rule.fields", "labels, priority, state"),
        list("labelsAdded", "plane.rule.labelsAdded", "agent"),
        list("assigneesAdded", "plane.rule.assigneesAdded", "bot@example.com")
      ] }),
      problemLines("updated"),
      /* @__PURE__ */ jsx6("h5", { children: t("plane.rule.conditions") }),
      /* @__PURE__ */ jsx6("p", { className: "plugin-settings-hint", children: t("plane.rule.conditionsHint") }),
      list("projects", "plane.rule.projects", "PROJ"),
      list("labelsAny", "plane.rule.labelsAny", "bug, regression"),
      list("labelsAll", "plane.rule.labelsAll", ""),
      list("labelsNone", "plane.rule.labelsNone", "wontfix"),
      checks("plane.rule.priorities", PRIORITIES, rule.priorities, (priorities) => update({ priorities }), (v) => t(`plane.priority.${v}`)),
      checks("plane.rule.stateGroups", STATE_GROUPS, rule.stateGroups, (stateGroups) => update({ stateGroups }), (v) => t(`plane.stateGroup.${v}`)),
      list("assignees", "plane.rule.assignees", "grace@example.com"),
      list("creators", "plane.rule.creators", ""),
      list("excludeActors", "plane.rule.excludeActors", "agent-bot@example.com"),
      checks(
        "plane.rule.origins",
        [...ORIGINS, ...rule.origins.filter((o) => !ORIGINS.includes(o))],
        rule.origins,
        (origins) => update({ origins }),
        (v) => ORIGINS.includes(v) ? t(`plane.origin.${v}`) : v,
        "origins"
      ),
      /* @__PURE__ */ jsx6("p", { className: "plugin-settings-hint", children: t("plane.rule.originsHint") }),
      field("title", "plane.rule.title", input("title", { mono: true }), t("plane.rule.patternHint")),
      field("description", "plane.rule.description", input("description", { mono: true })),
      field("comment", "plane.rule.comment", input("comment", { mono: true }))
    ] }),
    /* @__PURE__ */ jsx6("h5", { children: t("plane.rule.delivery") }),
    field("thread", "plane.rule.thread", input("thread", { mono: true, placeholder: "00000000-0000-0000-0000-000000000000" }), t("plane.rule.threadHint")),
    /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsx6("span", { id: `${scope}-mode`, children: t("plane.rule.mode") }),
      /* @__PURE__ */ jsx6("div", { role: "radiogroup", "aria-labelledby": `${scope}-mode`, className: "product-segmented is-compact plane-segmented", children: ["inbox", "task"].map((mode) => /* @__PURE__ */ jsx6(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": rule.mode === mode,
          className: "product-segment",
          onClick: () => update({ mode, kind: mode === "task" ? "task" : rule.kind === "task" ? "status" : rule.kind }),
          children: t(`plane.mode.${mode}`)
        },
        mode
      )) }),
      /* @__PURE__ */ jsx6("p", { children: t(rule.mode === "task" ? "plane.mode.taskHint" : "plane.mode.inboxHint") })
    ] }),
    rule.mode === "inbox" && /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsx6("label", { htmlFor: `${scope}-kind`, children: t("plane.rule.kind") }),
      /* @__PURE__ */ jsx6(Select, { id: `${scope}-kind`, value: rule.kind, onValueChange: (value) => update({ kind: value }), children: KINDS.filter((kind) => kind !== "task").map((kind) => /* @__PURE__ */ jsx6("option", { value: kind, children: t(`plane.kind.${kind}`) }, kind)) })
    ] }),
    field("subject", "plane.rule.subject", input("subject"), t("plane.rule.subjectHint", { fields: [...bodyFields, ...freeFields].map((f) => `{${f}}`).join(" ") })),
    field("body", "plane.rule.body", /* @__PURE__ */ jsx6(
      "textarea",
      {
        id: `${scope}-body`,
        rows: 3,
        value: rule.body,
        spellCheck: false,
        "aria-invalid": touched && problemsFor("body").length ? true : void 0,
        onChange: (event) => update({ body: event.target.value })
      }
    ), t(slack ? "plane.rule.slackBodyHint" : "plane.rule.bodyHint", { fields: bodyFields.map((f) => `{${f}}`).join(" ") })),
    /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-field", children: [
      /* @__PURE__ */ jsxs4("label", { className: "plugin-settings-checkbox", children: [
        /* @__PURE__ */ jsx6("input", { type: "checkbox", checked: rule.once, onChange: (event) => update({ once: event.target.checked }) }),
        /* @__PURE__ */ jsx6("span", { children: t("plane.rule.once") })
      ] }),
      /* @__PURE__ */ jsx6("p", { children: t("plane.rule.onceHint") })
    ] }),
    /* @__PURE__ */ jsxs4("div", { className: "plugin-settings-actions plane-rule-actions", children: [
      /* @__PURE__ */ jsx6("button", { type: "button", onClick: onCancel, children: t("plane.cancel") }),
      /* @__PURE__ */ jsx6(
        "button",
        {
          type: "button",
          className: "plugin-settings-save",
          onClick: () => {
            setTouched(true);
            if (!problems.length) onDone({ ...rule, name: rule.name.trim(), thread: rule.thread.trim() });
          },
          children: t("plane.rule.done")
        }
      ),
      touched && problems.length > 0 && /* @__PURE__ */ jsx6("span", { className: "plane-rule-problem", role: "status", children: t("plane.rule.fixProblems", { count: problems.length }) })
    ] })
  ] });
}

// src/plugins/plane/PlaneStatus.tsx
import { RefreshCw } from "lucide-react";
import { Fragment as Fragment3, jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
function readStatus(output) {
  if (!output || typeof output !== "object") return null;
  const value = output;
  return value.feed && Array.isArray(value.rules) && value.migration ? value : null;
}
var STATES = {
  polling: "plane.state.polling",
  backoff: "plane.state.backoff",
  needs_reauth: "plane.state.needsReauth",
  notConfigured: "plane.state.notConfigured",
  error: "plane.state.error",
  off: "plane.state.off"
};
function PlaneStatus({ status, failed, refreshing, onRefresh }) {
  const { t, formatDate, formatNumber: formatNumber2 } = useI18n();
  const when = (iso) => iso ? formatDate(iso, { dateStyle: "short", timeStyle: "medium" }) : t("plane.never");
  const state = !status?.enabled ? "off" : status.activity?.state ?? (status.feed.status === "needs_reauth" ? "needs_reauth" : "polling");
  const api = status?.sourceStatus?.kind === "api" ? status.sourceStatus : null;
  return /* @__PURE__ */ jsxs5("section", { className: "plane-settings-section", "aria-labelledby": "plane-status-title", children: [
    /* @__PURE__ */ jsxs5("header", { className: "plane-section-header", children: [
      /* @__PURE__ */ jsx7("h3", { id: "plane-status-title", children: t("plane.status") }),
      /* @__PURE__ */ jsx7("button", { type: "button", className: "plane-icon-button", "aria-label": t("plane.refresh"), title: t("plane.refresh"), disabled: refreshing, onClick: onRefresh, children: /* @__PURE__ */ jsx7(RefreshCw, { size: 14, "aria-hidden": true }) }),
      failed && !status && /* @__PURE__ */ jsx7(ErrorMark, { message: t("plane.statusFailed"), detail: failed, onRetry: onRefresh })
    ] }),
    status && /* @__PURE__ */ jsxs5(Fragment3, { children: [
      /* @__PURE__ */ jsxs5("dl", { className: "plane-status-list", children: [
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusState") }),
          /* @__PURE__ */ jsxs5("dd", { "data-state": state, children: [
            /* @__PURE__ */ jsx7("span", { children: t(STATES[state] ?? "plane.state.polling") }),
            status.activity?.error && state !== "polling" ? /* @__PURE__ */ jsx7(ErrorMark, { message: t(STATES[state] ?? "plane.state.error"), detail: status.activity.error, announce: false }) : null,
            state === "backoff" && status.activity?.until ? /* @__PURE__ */ jsxs5("span", { className: "plane-muted", children: [
              " \xB7 ",
              t("plane.retryAt", { time: when(status.activity.until) })
            ] }) : null
          ] })
        ] }),
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusSource") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            t(status.source === "bridge" ? "plane.source.bridge" : "plane.source.api"),
            status.connection ? ` \xB7 ${status.connection.name}${status.connection.host ? ` (${status.connection.host})` : ""}` : ""
          ] })
        ] }),
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusLastPoll") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            when(status.feed.lastPollAt),
            status.feed.status !== "ok" && status.feed.error ? /* @__PURE__ */ jsx7(ErrorMark, { message: t("plane.lastPollFailed"), detail: status.feed.error, announce: false }) : null
          ] })
        ] }),
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusCursor") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            status.feed.cursor ?? "\u2014",
            status.feed.head !== null ? ` \xB7 ${t("plane.head", { head: status.feed.head })}` : "",
            status.pending ? ` \xB7 ${t("plane.retrying", { count: status.pending })}` : ""
          ] })
        ] }),
        /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusLastEvent") }),
          /* @__PURE__ */ jsx7("dd", { children: status.feed.lastEventId ? `#${status.feed.lastEventId} \xB7 ${when(status.feed.lastEventAt)}` : t("plane.noEvents") })
        ] }),
        api && /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusBudget") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            t("plane.budget", { used: api.requestsLastCycle ?? 0, perMinute: api.requestsPerMinute ?? 0, interval: api.intervalSeconds ?? 0 }),
            api.nextPollAt ? ` \xB7 ${t("plane.nextPoll", { time: when(api.nextPollAt) })}` : "",
            api.backoffUntil ? ` \xB7 ${t("plane.rateLimited", { time: when(api.backoffUntil) })}` : "",
            api.sweeping ? ` \xB7 ${t("plane.sweeping")}` : ""
          ] })
        ] }),
        status.index && status.source === "api" && /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusIndex") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            status.index.ready ? t("plane.indexSummary", { items: formatNumber2(status.index.items ?? 0), synced: when(status.index.lastSyncAt), reconciled: when(status.index.lastReconcileAt) }) : t("plane.indexBuilding"),
            status.index.agentQuery ? ` \xB7 ${t("plane.agentsCanQuery")}` : "",
            status.index.error || status.index.errors?.length ? /* @__PURE__ */ jsx7(
              ErrorMark,
              {
                message: t("plane.indexFailed"),
                announce: false,
                detail: [status.index.error, ...(status.index.errors ?? []).map((e) => `${e.project}: ${e.error}`)].filter(Boolean).join("\n")
              }
            ) : null
          ] })
        ] }),
        status.index && status.source === "api" && /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusMe") }),
          /* @__PURE__ */ jsx7("dd", { children: status.index.me ? [status.index.me.name, status.index.me.email && `<${status.index.me.email}>`].filter(Boolean).join(" ") : t("plane.meUnknown") })
        ] }),
        api?.projectErrors?.length ? /* @__PURE__ */ jsxs5("div", { children: [
          /* @__PURE__ */ jsx7("dt", { children: t("plane.statusProjects") }),
          /* @__PURE__ */ jsxs5("dd", { children: [
            /* @__PURE__ */ jsx7("span", { children: t("plane.projectsUnreadable", { count: api.projectErrors.length }) }),
            /* @__PURE__ */ jsx7(
              ErrorMark,
              {
                message: t("plane.projectsUnreadable", { count: api.projectErrors.length }),
                detail: api.projectErrors.map((p) => `${p.project}: ${p.error}`).join("\n"),
                announce: false
              }
            )
          ] })
        ] }) : null
      ] }),
      status.rules.length > 0 && /* @__PURE__ */ jsx7("ul", { className: "plane-status-rules", "aria-label": t("plane.statusRules"), children: status.rules.map((rule) => /* @__PURE__ */ jsxs5("li", { children: [
        /* @__PURE__ */ jsx7("span", { className: "plane-status-rule-name", children: rule.name }),
        /* @__PURE__ */ jsxs5("span", { className: "plane-muted", children: [
          rule.enabled ? t("plane.counts", {
            matched: formatNumber2(rule.matched),
            delivered: formatNumber2(rule.delivered),
            gaveUp: formatNumber2(rule.gaveUp),
            skipped: formatNumber2(rule.onceSkipped)
          }) : t("plane.ruleDisabled"),
          rule.retrying ? ` \xB7 ${t("plane.retrying", { count: rule.retrying })}` : ""
        ] }),
        rule.lastError ? /* @__PURE__ */ jsx7(ErrorMark, { message: t("plane.ruleLastError"), detail: rule.lastError, announce: false }) : null
      ] }, rule.name)) }),
      status.errors.length > 0 && /* @__PURE__ */ jsxs5("details", { className: "plane-errors", children: [
        /* @__PURE__ */ jsx7("summary", { children: t("plane.recentErrors", { count: status.errors.length }) }),
        /* @__PURE__ */ jsx7("ul", { children: status.errors.map((e, i) => /* @__PURE__ */ jsxs5("li", { children: [
          /* @__PURE__ */ jsxs5("span", { className: "plane-muted", children: [
            when(e.at),
            " \xB7 ",
            e.where
          ] }),
          " ",
          e.message
        ] }, i)) })
      ] })
    ] })
  ] });
}

// src/plugins/plane/PlaneDryRun.tsx
import { useId as useId3, useState as useState4 } from "react";
import { Fragment as Fragment4, jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";
function dryRunInput(mode, identifier, eventText) {
  if (mode === "identifier") {
    const value = identifier.trim();
    return /^[A-Za-z0-9]{1,12}-\d{1,9}$/.test(value) || /^slack:T[A-Z0-9]{1,20}:[CG][A-Z0-9]{1,20}:\d{9,10}\.\d{6}$/.test(value) ? { input: { identifier: value } } : { error: "identifier" };
  }
  try {
    const event = JSON.parse(eventText);
    if (!event || typeof event !== "object" || Array.isArray(event)) return { error: "json" };
    return { input: { event } };
  } catch {
    return { error: "json" };
  }
}
function PlaneDryRun({ run, rules }) {
  const { t } = useI18n();
  const scope = useId3();
  const [mode, setMode] = useState4("identifier");
  const [identifier, setIdentifier] = useState4("");
  const [eventText, setEventText] = useState4("");
  const [busy, setBusy] = useState4(false);
  const [result, setResult] = useState4(null);
  const [error, setError] = useState4(null);
  const parsed = dryRunInput(mode, identifier, eventText);
  const typed = mode === "identifier" ? !!identifier.trim() : !!eventText.trim();
  const go = async () => {
    if (!run || !parsed.input) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await run({ ...parsed.input, rules }));
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ jsxs6("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-title`, children: [
    /* @__PURE__ */ jsx8("header", { className: "plane-section-header", children: /* @__PURE__ */ jsx8("h3", { id: `${scope}-title`, children: t("plane.dryRun") }) }),
    /* @__PURE__ */ jsx8("p", { className: "plugin-settings-hint", children: t("plane.dryRunHint") }),
    /* @__PURE__ */ jsx8("div", { role: "radiogroup", "aria-label": t("plane.dryRunInput"), className: "product-segmented is-compact plane-segmented", children: ["identifier", "event"].map((value) => /* @__PURE__ */ jsx8("button", { type: "button", role: "radio", "aria-checked": mode === value, className: "product-segment", onClick: () => setMode(value), children: t(value === "identifier" ? "plane.dryRunItem" : "plane.dryRunEvent") }, value)) }),
    /* @__PURE__ */ jsxs6("form", { className: "plugin-settings-field", onSubmit: (event) => {
      event.preventDefault();
      void go();
    }, children: [
      mode === "identifier" ? /* @__PURE__ */ jsxs6(Fragment4, { children: [
        /* @__PURE__ */ jsx8("label", { htmlFor: `${scope}-identifier`, children: t("plane.dryRunIdentifier") }),
        /* @__PURE__ */ jsx8(
          "input",
          {
            id: `${scope}-identifier`,
            value: identifier,
            placeholder: "PROJ-12 / slack:T\u2026:C\u2026:ts",
            spellCheck: false,
            autoComplete: "off",
            onChange: (event) => setIdentifier(event.target.value)
          }
        )
      ] }) : /* @__PURE__ */ jsxs6(Fragment4, { children: [
        /* @__PURE__ */ jsx8("label", { htmlFor: `${scope}-event`, children: t("plane.dryRunEventLabel") }),
        /* @__PURE__ */ jsx8(
          "textarea",
          {
            id: `${scope}-event`,
            className: "plane-mono",
            rows: 5,
            value: eventText,
            spellCheck: false,
            placeholder: '{"type": "work_item.created", "workItem": {"identifier": "PROJ-12", \u2026}}',
            onChange: (event) => setEventText(event.target.value)
          }
        )
      ] }),
      typed && parsed.error && /* @__PURE__ */ jsx8("p", { className: "plane-rule-problem", role: "alert", children: t(parsed.error === "json" ? "plane.dryRunBadJson" : "plane.dryRunBadIdentifier") }),
      /* @__PURE__ */ jsxs6("div", { className: "plugin-settings-actions", children: [
        /* @__PURE__ */ jsx8("button", { type: "submit", disabled: !run || busy || !parsed.input, children: t(busy ? "plane.dryRunning" : "plane.dryRunGo") }),
        error ? /* @__PURE__ */ jsx8(ErrorMark, { message: t("plane.dryRunFailed"), detail: error, onRetry: () => void go() }) : null
      ] })
    ] }),
    result && /* @__PURE__ */ jsxs6("div", { className: "plane-dry-results", role: "status", children: [
      /* @__PURE__ */ jsx8("p", { className: "plane-muted", children: t("plane.dryRunEventLine", { type: result.event.type ?? "\u2014", identifier: result.event.identifier ?? "\u2014", source: t(`plane.dryRunSource.${result.source}`) }) }),
      result.results.length === 0 && /* @__PURE__ */ jsx8("p", { className: "plane-muted", children: t("plane.dryRunNoRules") }),
      /* @__PURE__ */ jsx8("ul", { children: result.results.map((r) => /* @__PURE__ */ jsxs6("li", { "data-matched": r.matched, children: [
        /* @__PURE__ */ jsxs6("p", { children: [
          /* @__PURE__ */ jsx8("strong", { children: r.rule }),
          " \xB7 ",
          r.matched ? r.wouldSend ? t("plane.dryRunWouldSend", { delivery: t(r.send?.delivery === "queue" ? "plane.mode.task" : "plane.mode.inbox") }) : t("plane.dryRunSkip", { reason: r.skipReason ?? "" }) : t("plane.dryRunNoMatch", { reason: r.reason })
        ] }),
        r.send && /* @__PURE__ */ jsxs6("div", { className: "plane-dry-message", children: [
          /* @__PURE__ */ jsxs6("p", { children: [
            /* @__PURE__ */ jsx8("span", { className: "plane-muted", children: t("plane.dryRunSubject") }),
            " ",
            r.send.subject
          ] }),
          /* @__PURE__ */ jsxs6("div", { className: "plane-dry-text", children: [
            /* @__PURE__ */ jsx8("pre", { children: r.send.text }),
            /* @__PURE__ */ jsx8(CopyButton, { value: r.send.text, label: t("plane.dryRunCopy") })
          ] })
        ] })
      ] }, r.rule)) }),
      result.invalidRules.length > 0 && /* @__PURE__ */ jsx8("ul", { className: "plane-dry-invalid", children: result.invalidRules.map((r, i) => /* @__PURE__ */ jsxs6("li", { children: [
        /* @__PURE__ */ jsx8("strong", { children: r.name ?? `#${r.index}` }),
        " \xB7 ",
        r.errors.join("; ")
      ] }, i)) })
    ] })
  ] });
}

// src/plugins/plane/PlaneSettings.tsx
import { Fragment as Fragment5, jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";
var DEFAULTS = {
  source: "api",
  connectionId: "",
  workspace: "",
  projects: [],
  apiPollSeconds: 30,
  apiRequestsPerMinute: 30,
  pollWaitSeconds: 45,
  maxAttempts: 5,
  agentQuery: false,
  indexReconcileMinutes: 30,
  agentCreate: false,
  writeConnectionId: ""
};
var NUMBERS = {
  apiPollSeconds: [10, 3600],
  apiRequestsPerMinute: [1, 600],
  pollWaitSeconds: [0, 50],
  maxAttempts: [1, 20],
  indexReconcileMinutes: [5, 1440]
};
var QUERY_KEYS = ["agentQuery", "indexReconcileMinutes"];
var WRITE_KEYS = ["agentCreate", "writeConnectionId"];
var STATUS_POLL_MS = 1e4;
function readValues2(values) {
  const number = (key) => Number.isInteger(values[key]) ? values[key] : DEFAULTS[key];
  return {
    values: {
      source: values.source === "bridge" ? "bridge" : "api",
      connectionId: typeof values.connectionId === "string" ? values.connectionId : "",
      workspace: typeof values.workspace === "string" ? values.workspace : "",
      projects: Array.isArray(values.projects) ? values.projects.filter((p) => typeof p === "string") : [],
      apiPollSeconds: number("apiPollSeconds"),
      apiRequestsPerMinute: number("apiRequestsPerMinute"),
      pollWaitSeconds: number("pollWaitSeconds"),
      maxAttempts: number("maxAttempts"),
      agentQuery: values.agentQuery === true,
      indexReconcileMinutes: number("indexReconcileMinutes"),
      agentCreate: values.agentCreate === true,
      writeConnectionId: typeof values.writeConnectionId === "string" ? values.writeConnectionId : ""
    },
    rules: Array.isArray(values.rules) ? values.rules.map(fromJson) : []
  };
}
function settingsBody(values, rules, queries = true, writes = true) {
  const body = { ...values, workspace: values.workspace.trim(), rules: rules.map(toJson) };
  if (!queries) for (const key of QUERY_KEYS) delete body[key];
  if (!writes) for (const key of WRITE_KEYS) delete body[key];
  return body;
}
function numberProblem(values, queries) {
  return Object.keys(NUMBERS).find((key) => {
    if (key === "indexReconcileMinutes" && !queries) return false;
    const [lo, hi] = NUMBERS[key];
    const v = values[key];
    return !Number.isInteger(v) || v < lo || v > hi;
  });
}
function PlaneSettings({ pluginId, load, save, connections }) {
  const { t } = useI18n();
  const scope = useId4();
  const adapter = useDevicePlugins().adapter;
  const run = adapter?.runPluginAction;
  const action = useCallback3(async (name, input = {}) => {
    if (!run) throw new Error(t("plane.noDevice"));
    return (await run(pluginId, name, input)).output;
  }, [pluginId, run, t]);
  const [snapshot, setSnapshot] = useState5(null);
  const [values, setValues] = useState5(null);
  const [rules, setRules] = useState5([]);
  const [loadError, setLoadError] = useState5(null);
  const [loadAttempt, setLoadAttempt] = useState5(0);
  const [saveState, setSaveState] = useState5({ state: "idle" });
  const [editing, setEditing] = useState5(null);
  const [status, setStatus] = useState5(null);
  const [statusError, setStatusError] = useState5(null);
  const [refreshing, setRefreshing] = useState5(false);
  const [projects, setProjects] = useState5(null);
  const [projectsState, setProjectsState] = useState5({ busy: false });
  const [startFrom, setStartFrom] = useState5("keep");
  const [connectState, setConnectState] = useState5({ busy: false });
  const [importState, setImportState] = useState5({ busy: false });
  const mounted = useRef3(true);
  useEffect3(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect3(() => {
    setLoadError(null);
    load().then((next) => {
      if (!mounted.current) return;
      const read = readValues2(next.values);
      setSnapshot(next);
      setValues(read.values);
      setRules(read.rules);
    }, (failure) => {
      if (mounted.current) setLoadError(failure instanceof Error ? failure.message : String(failure));
    });
  }, [load, loadAttempt]);
  const refresh = useCallback3(async (quiet = false) => {
    if (!run) return;
    if (!quiet) setRefreshing(true);
    try {
      const next = readStatus(await action("status"));
      if (!mounted.current) return;
      setStatus(next);
      setStatusError(null);
    } catch (failure) {
      if (mounted.current && !quiet) setStatusError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted.current && !quiet) setRefreshing(false);
    }
  }, [action, run]);
  useEffect3(() => {
    void refresh();
  }, [refresh]);
  useEffect3(() => {
    const timer = setInterval(() => {
      void refresh(true);
    }, STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);
  const queries = !!snapshot && ("agentQuery" in snapshot.values || !!status?.index);
  const writes = !!snapshot && ("agentCreate" in snapshot.values || !!status?.writes);
  const saved = useMemo(() => snapshot ? JSON.stringify(settingsBody(readValues2(snapshot.values).values, readValues2(snapshot.values).rules, queries, writes)) : "", [snapshot, queries, writes]);
  const current = values ? JSON.stringify(settingsBody(values, rules, queries, writes)) : "";
  const dirty = !!values && current !== saved;
  const problems = rulesProblems(rules);
  const badNumber = values ? numberProblem(values, queries) : void 0;
  const update = (patch) => {
    setValues((v) => v ? { ...v, ...patch } : v);
    setSaveState({ state: "idle" });
  };
  const submit = async () => {
    if (!values || !snapshot || problems.size || badNumber || editing) return;
    setSaveState({ state: "saving" });
    try {
      const next = await save({ revision: snapshot.revision, values: { ...snapshot.values, ...settingsBody(values, rules, queries, writes) } });
      if (!mounted.current) return;
      const read = readValues2(next.values);
      setSnapshot(next);
      setValues(read.values);
      setRules(read.rules);
      setSaveState({ state: "saved" });
      void refresh(true);
    } catch (failure) {
      if (mounted.current) setSaveState({ state: "failed", message: failure instanceof Error ? failure.message : String(failure) });
    }
  };
  const loadProjects = async () => {
    if (!values) return;
    setProjectsState({ busy: true });
    try {
      const output = await action("projects", { connectionId: values.connectionId, workspace: values.workspace.trim() });
      if (mounted.current) {
        setProjects(output.projects ?? []);
        setProjectsState({ busy: false });
      }
    } catch (failure) {
      if (mounted.current) setProjectsState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };
  const namesLoaded = useRef3(false);
  useEffect3(() => {
    if (namesLoaded.current || !values || !values.projects.length || !values.connectionId || !values.workspace.trim() || !run) return;
    namesLoaded.current = true;
    void loadProjects();
  }, [values?.connectionId, values?.workspace, values?.projects.length, run]);
  const connect = async () => {
    setConnectState({ busy: true });
    try {
      const output = await action("connect", { startFrom });
      if (!mounted.current) return;
      setConnectState({ busy: false, done: t(`plane.connected.${output.startFrom === "oldest" ? "oldest" : output.startFrom === "keep" ? "keep" : "now"}`) });
      void refresh();
    } catch (failure) {
      if (mounted.current) setConnectState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };
  const runImport = async () => {
    if (!await confirmAsync({
      title: t("plane.importTitle"),
      description: t("plane.importDescription"),
      confirmLabel: t("plane.import"),
      tone: "primary"
    })) return;
    setImportState({ busy: true });
    try {
      const output = await action("import");
      if (!mounted.current) return;
      setImportState({
        busy: false,
        done: t(output.legacyDisabled ? "plane.importedOff" : "plane.imported", { count: output.rules ?? 0 }),
        skipped: (output.skippedRules ?? []).map((r) => r.name ?? `#${r.index}`)
      });
      setLoadAttempt((n) => n + 1);
      void refresh();
    } catch (failure) {
      if (mounted.current) setImportState({ busy: false, error: failure instanceof Error ? failure.message : String(failure) });
    }
  };
  const removeRule = async (index) => {
    const rule = rules[index];
    if (!await confirmAsync({
      title: t("plane.removeRuleTitle", { name: rule.name }),
      description: t("plane.removeRuleDescription"),
      confirmLabel: t("plane.removeRule"),
      tone: "danger"
    })) return;
    setRules((list) => list.filter((_, i) => i !== index));
    setSaveState({ state: "idle" });
  };
  if (!values) {
    return /* @__PURE__ */ jsx9("div", { className: "plugin-settings-form plane-settings", children: loadError ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.loadFailed"), detail: loadError, onRetry: () => setLoadAttempt((n) => n + 1) }) : /* @__PURE__ */ jsx9("p", { role: "status", children: t("plane.loading") }) });
  }
  const migration = status?.migration;
  const offerImport = !!migration && (migration.installed || migration.dataFound) && !migration.importedAt;
  const protocol = values.source === "api" ? "plane_api" : "plane_feed";
  const saving = saveState.state === "saving";
  const blocked = problems.size > 0 || !!badNumber || !!editing;
  const num = (key, label, hint) => /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
    /* @__PURE__ */ jsx9("label", { htmlFor: `${scope}-${key}`, children: t(label) }),
    /* @__PURE__ */ jsx9(
      "input",
      {
        id: `${scope}-${key}`,
        type: "number",
        min: NUMBERS[key][0],
        max: NUMBERS[key][1],
        step: 1,
        required: true,
        "aria-describedby": `${scope}-${key}-hint`,
        value: Number.isNaN(values[key]) ? "" : values[key],
        onChange: (event) => update({ [key]: event.target.valueAsNumber })
      }
    ),
    /* @__PURE__ */ jsx9("p", { id: `${scope}-${key}-hint`, children: t(hint, { min: NUMBERS[key][0], max: NUMBERS[key][1] }) })
  ] });
  return /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-form plane-settings", children: [
    offerImport && /* @__PURE__ */ jsxs7("div", { className: "plane-settings-notice", role: "note", children: [
      /* @__PURE__ */ jsx9("p", { children: t(migration.enabled ? "plane.importOfferRunning" : "plane.importOffer", { id: migration.pluginId }) }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-actions", children: [
        /* @__PURE__ */ jsx9("button", { type: "button", className: "plugin-settings-save", disabled: importState.busy || !run, onClick: () => void runImport(), children: t(importState.busy ? "plane.importing" : "plane.importButton") }),
        importState.error ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.importFailed"), detail: importState.error, onRetry: () => void runImport() }) : null
      ] })
    ] }),
    importState.done && /* @__PURE__ */ jsxs7("p", { role: "status", className: "plugin-settings-hint", children: [
      importState.done,
      importState.skipped?.length ? ` ${t("plane.importSkipped", { names: importState.skipped.join(", ") })}` : ""
    ] }),
    /* @__PURE__ */ jsxs7("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-source`, children: [
      /* @__PURE__ */ jsx9("header", { className: "plane-section-header", children: /* @__PURE__ */ jsx9("h3", { id: `${scope}-source`, children: t("plane.sourceTitle") }) }),
      /* @__PURE__ */ jsx9("div", { role: "radiogroup", "aria-labelledby": `${scope}-source`, className: "product-segmented is-compact plane-segmented", children: ["api", "bridge"].map((source) => /* @__PURE__ */ jsx9(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": values.source === source,
          className: "product-segment",
          onClick: () => update({ source, connectionId: source === values.source ? values.connectionId : "" }),
          children: t(source === "api" ? "plane.source.apiRecommended" : "plane.source.bridge")
        },
        source
      )) }),
      /* @__PURE__ */ jsx9("p", { className: "plugin-settings-hint", children: t(values.source === "api" ? "plane.source.apiHint" : "plane.source.bridgeHint") }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", role: "group", "aria-labelledby": `${scope}-connection`, children: [
        /* @__PURE__ */ jsx9("span", { id: `${scope}-connection`, children: t(values.source === "api" ? "plane.connectionApi" : "plane.connectionBridge") }),
        connections ? connections.renderPicker({ connectionId: values.connectionId, model: "", protocols: [protocol], disabled: saving, onChange: (next) => update({ connectionId: next.connectionId }) }) : /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t("plane.connectionUnavailable") }),
        /* @__PURE__ */ jsx9("p", { children: t("plane.connectionHint") })
      ] }),
      values.source === "api" ? /* @__PURE__ */ jsxs7(Fragment5, { children: [
        /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
          /* @__PURE__ */ jsx9("label", { htmlFor: `${scope}-workspace`, children: t("plane.workspace") }),
          /* @__PURE__ */ jsx9(
            "input",
            {
              id: `${scope}-workspace`,
              value: values.workspace,
              placeholder: "acme",
              spellCheck: false,
              autoComplete: "off",
              "aria-describedby": `${scope}-workspace-hint`,
              onChange: (event) => update({ workspace: event.target.value })
            }
          ),
          /* @__PURE__ */ jsx9("p", { id: `${scope}-workspace-hint`, children: t("plane.workspaceHint") })
        ] }),
        /* @__PURE__ */ jsxs7("fieldset", { className: "plugin-settings-field plane-checks", children: [
          /* @__PURE__ */ jsx9("legend", { children: t("plane.projects") }),
          /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-actions", children: [
            /* @__PURE__ */ jsx9("button", { type: "button", disabled: !values.connectionId || !values.workspace.trim() || projectsState.busy || !run, onClick: () => void loadProjects(), children: t(projectsState.busy ? "plane.loadingProjects" : "plane.loadProjects") }),
            projectsState.error ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.projectsFailed"), detail: projectsState.error, onRetry: () => void loadProjects() }) : null
          ] }),
          (projects || values.projects.length > 0) && /* @__PURE__ */ jsx9("div", { className: "plane-check-row", children: [...projects ?? [], ...values.projects.filter((id) => !projects?.some((p) => p.id === id)).map((id) => ({ id, identifier: null, name: null }))].map((project) => /* @__PURE__ */ jsxs7("label", { className: "plugin-settings-checkbox", children: [
            /* @__PURE__ */ jsx9(
              "input",
              {
                type: "checkbox",
                checked: values.projects.includes(project.id),
                onChange: () => update({ projects: values.projects.includes(project.id) ? values.projects.filter((id) => id !== project.id) : [...values.projects, project.id] })
              }
            ),
            /* @__PURE__ */ jsx9("span", { children: project.identifier ? `${project.identifier} \xB7 ${project.name ?? ""}` : project.id })
          ] }, project.id)) }),
          /* @__PURE__ */ jsx9("p", { children: t(values.projects.length ? "plane.projectsSome" : "plane.projectsAll", { count: values.projects.length }) })
        ] }),
        num("apiPollSeconds", "plane.apiPollSeconds", "plane.apiPollSecondsHint"),
        num("apiRequestsPerMinute", "plane.apiRequestsPerMinute", "plane.apiRequestsPerMinuteHint")
      ] }) : num("pollWaitSeconds", "plane.pollWaitSeconds", "plane.pollWaitSecondsHint"),
      num("maxAttempts", "plane.maxAttempts", "plane.maxAttemptsHint")
    ] }),
    queries && /* @__PURE__ */ jsxs7("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-queries`, children: [
      /* @__PURE__ */ jsx9("header", { className: "plane-section-header", children: /* @__PURE__ */ jsx9("h3", { id: `${scope}-queries`, children: t("plane.queryTitle") }) }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
        /* @__PURE__ */ jsxs7("div", { className: "plane-inline", children: [
          /* @__PURE__ */ jsxs7("label", { className: "plugin-settings-checkbox", htmlFor: `${scope}-agentQuery`, children: [
            /* @__PURE__ */ jsx9(
              "input",
              {
                id: `${scope}-agentQuery`,
                type: "checkbox",
                "aria-describedby": `${scope}-agentQuery-hint`,
                checked: values.agentQuery,
                disabled: values.source !== "api",
                onChange: (event) => update({ agentQuery: event.target.checked })
              }
            ),
            /* @__PURE__ */ jsx9("span", { children: t("plane.agentQuery") })
          ] }),
          values.source !== "api" ? /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t("plane.agentQueryNeedsApi") }) : null
        ] }),
        /* @__PURE__ */ jsx9("p", { id: `${scope}-agentQuery-hint`, children: t("plane.agentQueryHint") })
      ] }),
      values.source === "api" ? num("indexReconcileMinutes", "plane.indexReconcileMinutes", "plane.indexReconcileMinutesHint") : null
    ] }),
    writes && /* @__PURE__ */ jsxs7("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-writes`, children: [
      /* @__PURE__ */ jsx9("header", { className: "plane-section-header", children: /* @__PURE__ */ jsx9("h3", { id: `${scope}-writes`, children: t("plane.writeTitle") }) }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
        /* @__PURE__ */ jsxs7("div", { className: "plane-inline", children: [
          /* @__PURE__ */ jsxs7("label", { className: "plugin-settings-checkbox", htmlFor: `${scope}-agentCreate`, children: [
            /* @__PURE__ */ jsx9(
              "input",
              {
                id: `${scope}-agentCreate`,
                type: "checkbox",
                "aria-describedby": `${scope}-agentCreate-hint`,
                checked: values.agentCreate,
                onChange: (event) => update({ agentCreate: event.target.checked })
              }
            ),
            /* @__PURE__ */ jsx9("span", { children: t("plane.agentCreate") })
          ] }),
          values.agentCreate && !dirty && status?.writes && status.writes.available === false ? /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t("plane.writesUnavailable"), detail: status.writes.error }) : null
        ] }),
        /* @__PURE__ */ jsx9("p", { id: `${scope}-agentCreate-hint`, children: t("plane.agentCreateHint") })
      ] }),
      values.source === "bridge" && /* @__PURE__ */ jsxs7(Fragment5, { children: [
        /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", role: "group", "aria-labelledby": `${scope}-writeConnection`, children: [
          /* @__PURE__ */ jsx9("span", { id: `${scope}-writeConnection`, children: t("plane.writeConnection") }),
          connections ? connections.renderPicker({ connectionId: values.writeConnectionId, model: "", protocols: ["plane_api"], disabled: saving, onChange: (next) => update({ writeConnectionId: next.connectionId }) }) : /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t("plane.connectionUnavailable") }),
          /* @__PURE__ */ jsx9("p", { children: t("plane.writeConnectionHint") })
        ] }),
        /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
          /* @__PURE__ */ jsx9("label", { htmlFor: `${scope}-writeWorkspace`, children: t("plane.workspace") }),
          /* @__PURE__ */ jsx9(
            "input",
            {
              id: `${scope}-writeWorkspace`,
              value: values.workspace,
              placeholder: "acme",
              spellCheck: false,
              autoComplete: "off",
              "aria-describedby": `${scope}-writeWorkspace-hint`,
              onChange: (event) => update({ workspace: event.target.value })
            }
          ),
          /* @__PURE__ */ jsx9("p", { id: `${scope}-writeWorkspace-hint`, children: t("plane.workspaceHint") })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs7("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-rules`, children: [
      /* @__PURE__ */ jsxs7("header", { className: "plane-section-header", children: [
        /* @__PURE__ */ jsx9("h3", { id: `${scope}-rules`, children: t("plane.rules") }),
        /* @__PURE__ */ jsxs7(
          "button",
          {
            type: "button",
            className: "plane-add",
            disabled: !!editing || rules.length >= MAX_RULES,
            onClick: () => setEditing({ index: null, rule: emptyRule() }),
            children: [
              /* @__PURE__ */ jsx9(Plus, { size: 14, "aria-hidden": true }),
              t("plane.addRule")
            ]
          }
        )
      ] }),
      editing ? /* @__PURE__ */ jsx9(
        PlaneRuleForm,
        {
          initial: editing.rule,
          others: rules.filter((_, i) => i !== editing.index).map((r) => r.name),
          onCancel: () => setEditing(null),
          onDone: (rule) => {
            setRules((list) => editing.index === null ? [...list, rule] : list.map((r, i) => i === editing.index ? rule : r));
            setEditing(null);
            setSaveState({ state: "idle" });
          }
        }
      ) : rules.length === 0 ? /* @__PURE__ */ jsx9("p", { className: "plugin-settings-hint", children: t("plane.noRules") }) : /* @__PURE__ */ jsx9("ul", { className: "plane-rules", children: rules.map((rule, index) => /* @__PURE__ */ jsxs7("li", { children: [
        /* @__PURE__ */ jsx9("label", { className: "plugin-settings-checkbox", children: /* @__PURE__ */ jsx9(
          "input",
          {
            type: "checkbox",
            checked: rule.enabled,
            "aria-label": t("plane.ruleEnabled", { name: rule.name }),
            onChange: (event) => {
              const enabled = event.target.checked;
              setRules((list) => list.map((r, i) => i === index ? { ...r, enabled } : r));
              setSaveState({ state: "idle" });
            }
          }
        ) }),
        /* @__PURE__ */ jsxs7("div", { className: "plane-rule-summary", children: [
          /* @__PURE__ */ jsx9("span", { className: "plane-rule-name", children: rule.name }),
          /* @__PURE__ */ jsxs7("span", { className: "plane-muted", children: [
            rule.events.map((e) => t(`plane.event.${e}`)).join(", "),
            " \u2192 ",
            t(rule.mode === "task" ? "plane.mode.task" : "plane.mode.inbox"),
            rule.once ? ` \xB7 ${t("plane.onceShort")}` : ""
          ] })
        ] }),
        problems.has(index) ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.ruleInvalid"), detail: problems.get(index).map((p) => t(p.key, p.values)).join(" \xB7 "), announce: false }) : null,
        /* @__PURE__ */ jsx9("button", { type: "button", onClick: () => setEditing({ index, rule }), children: t("plane.editRule") }),
        /* @__PURE__ */ jsx9("button", { type: "button", className: "plane-remove", onClick: () => void removeRule(index), children: t("plane.removeRule") })
      ] }, `${index}-${rule.name}`)) })
    ] }),
    /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-actions", children: [
      /* @__PURE__ */ jsx9("button", { type: "button", className: "plugin-settings-save", disabled: !dirty || saving || blocked, onClick: () => void submit(), children: t(saving ? "plane.saving" : "plane.save") }),
      dirty && blocked && !editing ? /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t(badNumber ? "plane.fixNumbers" : "plane.fixRules") }) : null,
      saveState.state === "saved" && !dirty ? /* @__PURE__ */ jsx9("span", { role: "status", className: "plugin-settings-hint", children: t("plane.saved") }) : null,
      saveState.state === "failed" ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.saveFailed"), detail: saveState.message, onRetry: () => void submit() }) : null,
      dirty && !saving ? /* @__PURE__ */ jsx9("span", { className: "plugin-settings-hint", children: t("plane.unsaved") }) : null
    ] }),
    /* @__PURE__ */ jsxs7("section", { className: "plane-settings-section", "aria-labelledby": `${scope}-connect`, children: [
      /* @__PURE__ */ jsx9("header", { className: "plane-section-header", children: /* @__PURE__ */ jsx9("h3", { id: `${scope}-connect`, children: t("plane.connect") }) }),
      /* @__PURE__ */ jsx9("p", { className: "plugin-settings-hint", children: t("plane.connectHint") }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-field", children: [
        /* @__PURE__ */ jsx9("label", { htmlFor: `${scope}-start`, children: t("plane.startFrom") }),
        /* @__PURE__ */ jsxs7(Select, { id: `${scope}-start`, value: startFrom, onValueChange: (value) => setStartFrom(value), children: [
          /* @__PURE__ */ jsx9("option", { value: "keep", children: t("plane.startFrom.keep") }),
          /* @__PURE__ */ jsx9("option", { value: "now", children: t("plane.startFrom.now") }),
          /* @__PURE__ */ jsx9("option", { value: "oldest", children: t(values.source === "api" ? "plane.startFrom.oldestApi" : "plane.startFrom.oldest") })
        ] })
      ] }),
      /* @__PURE__ */ jsxs7("div", { className: "plugin-settings-actions", children: [
        /* @__PURE__ */ jsx9("button", { type: "button", disabled: connectState.busy || dirty || !values.connectionId || !run, onClick: () => void connect(), children: t(connectState.busy ? "plane.connecting" : "plane.connectButton") }),
        dirty ? /* @__PURE__ */ jsx9(ErrorMark, { kind: "unavailable", message: t("plane.saveFirst") }) : null,
        connectState.error ? /* @__PURE__ */ jsx9(ErrorMark, { message: t("plane.connectFailed"), detail: connectState.error, onRetry: () => void connect() }) : null,
        connectState.done ? /* @__PURE__ */ jsx9("span", { role: "status", className: "plugin-settings-hint", children: connectState.done }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsx9(PlaneStatus, { status, failed: statusError, refreshing, onRefresh: () => void refresh() }),
    /* @__PURE__ */ jsx9(PlaneDryRun, { run: run ? (input) => action("test", input) : void 0, rules: rules.map(toJson) })
  ] });
}

// src/plugins/plane-plugin.tsx
import { jsx as jsx10 } from "react/jsx-runtime";
var PLANE_PLUGIN_ID = "pockymoe.plane";
var planePlugin = {
  defaultEnabled: false,
  manifest: {
    id: PLANE_PLUGIN_ID,
    get name() {
      return translate("plane.name");
    },
    version: "0.1.0",
    get description() {
      return translate("plane.description");
    },
    remoteCodex: ">=0.14.8",
    capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [] }
  },
  settingsSections: [{
    id: "plane",
    get label() {
      return translate("plane.name");
    },
    get description() {
      return translate("plane.description");
    },
    render: (context) => /* @__PURE__ */ jsx10(PlaneSettings, { ...context })
  }]
};

// src/components/shell/TerminalSettings.tsx
import { jsx as jsx11, jsxs as jsxs8 } from "react/jsx-runtime";
function TerminalSettings() {
  useI18n();
  const preferences = useTerminalPreferences();
  const mac = isMacPlatform();
  const choice = (key, label, options) => /* @__PURE__ */ jsxs8("fieldset", { className: "terminal-settings-choice", children: [
    /* @__PURE__ */ jsx11("legend", { children: label }),
    options.map(([value, text3]) => /* @__PURE__ */ jsxs8("label", { children: [
      /* @__PURE__ */ jsx11(
        "input",
        {
          type: "radio",
          name: `terminal-${key}`,
          checked: preferences[key] === value,
          onChange: () => setTerminalPreferences({ [key]: value })
        }
      ),
      /* @__PURE__ */ jsx11("span", { children: text3 })
    ] }, value))
  ] });
  const toggle = (key, label, hint) => /* @__PURE__ */ jsxs8("label", { className: "terminal-settings-toggle", children: [
    /* @__PURE__ */ jsxs8("span", { children: [
      /* @__PURE__ */ jsx11("b", { children: label }),
      /* @__PURE__ */ jsx11("small", { children: hint })
    ] }),
    /* @__PURE__ */ jsx11("input", { type: "checkbox", "data-switch": "", checked: preferences[key], onChange: (event) => setTerminalPreferences({ [key]: event.target.checked }) })
  ] });
  return /* @__PURE__ */ jsxs8("div", { className: "terminal-settings", children: [
    toggle("copyOnSelect", translate("files.terminalCopyOnSelect"), translate("files.terminalCopyOnSelectHint")),
    toggle("allowProgramClipboard", translate("files.terminalProgramClipboard"), translate("files.terminalProgramClipboardHint")),
    !mac && choice("ctrlV", "Ctrl+V", [
      ["smart", translate("files.terminalCtrlVSmart")],
      ["paste", translate("files.terminalCtrlVPaste")]
    ]),
    choice("rightClick", translate("files.terminalRightClick"), [
      ["menu", translate("files.terminalRightClickMenu")],
      ["copyPaste", translate("files.terminalRightClickCopyPaste")]
    ]),
    toggle("pasteWarning", translate("files.terminalPasteWarning"), translate("files.terminalPasteWarningHint")),
    /* @__PURE__ */ jsx11("p", { className: "terminal-settings-note", children: translate(mac ? "files.terminalKeysNoteMac" : "files.terminalKeysNote") })
  ] });
}

// src/plugins/builtin-plugin-modules.tsx
import { jsx as jsx12 } from "react/jsx-runtime";
var builtinFrontendPlugins = [
  {
    manifest: terminalPluginManifest,
    threadPanels: [
      {
        id: "terminal",
        kind: "terminal",
        get label() {
          return translate("workbench.terminal");
        }
      }
    ],
    browserSettingsSections: [{
      id: "clipboard",
      get label() {
        return translate("workbench.terminal");
      },
      get description() {
        return translate("files.terminalSettingsDescription");
      },
      render: () => /* @__PURE__ */ jsx12(TerminalSettings, {})
    }]
  },
  deepseekHarnessPlugin,
  contentQualityPlugin,
  vscodePlugin,
  planePlugin
];
export {
  CONTENT_QUALITY_PLUGIN_ID,
  DEEPSEEK_HARNESS_PANEL_KIND,
  DEEPSEEK_HARNESS_PLUGIN_ID,
  PLANE_PLUGIN_ID,
  builtinFrontendPlugins,
  builtinFrontendPlugins as defaultBuiltinFrontendPlugins
};
