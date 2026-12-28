import { quotedPromptPreview } from './promptQuotes';
import { translate, useI18n } from '../../i18n';
import { ArrowUp, CornerUpRight, Loader2, Pencil, X } from "lucide-react";
import { useState } from "react";
import { confirmAsync } from "../menu/confirmAsync";
import { parsePromptEnvelope, promptEnvelopeSummary } from "../graph-chat/PromptEnvelope";

export type PausedReason = "stopped" | "failed" | "limit" | "interrupted";

interface ComposerPendingPrompt {
  id: string;
  prompt: string;
  optimistic?: boolean;
  paused?: PausedReason;
}

/** The id that names every paused message (runtime queue_pause.rs ALL_PAUSED). */
const ALL_PAUSED = "paused";

const PAUSED_BECAUSE = {
  stopped: "chat.queuePausedStopped",
  failed: "chat.queuePausedFailed",
  limit: "chat.queuePausedLimit",
  interrupted: "chat.queuePausedInterrupted",
} as const;

/** Prompts waiting for the running turn, and above them those whose task did
    not finish: these wait for the person to send them on. Tapping one shows all
    of it and Edit, which takes it out of the queue back into the prompt. */
export function ComposerPendingQueue({
  prompts,
  onSteer,
  onCancel,
  onEdit,
  onResume,
  limitShown = false,
}: {
  prompts: ComposerPendingPrompt[];
  onSteer?: (pendingPromptId: string) => Promise<void> | void;
  onCancel?: (pendingPromptId: string) => Promise<void> | void;
  onEdit?: (pendingPromptId: string) => Promise<void> | void;
  /** Sends paused messages on. */
  onResume?: (pendingPromptId: string) => Promise<void> | void;
  /** The bar above already says the usage limit was reached. */
  limitShown?: boolean;
}) {
  useI18n();
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);

  async function runAction(
    id: string,
    action: ((pendingPromptId: string) => Promise<void> | void) | undefined,
  ) {
    if (!action || busyIds.has(id)) {
      return;
    }
    setBusyIds((current) => new Set(current).add(id));
    try {
      await action(id);
    } catch {
      // The host surface owns error presentation for queue actions.
    } finally {
      setBusyIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  const paused = prompts.filter((prompt) => prompt.paused);
  const queued = prompts.filter((prompt) => !prompt.paused);

  async function clearPaused() {
    if (!(await confirmAsync({
      title: translate("chat.queueClearTitle", { count: paused.length }),
      description: translate("chat.queueClearBody"),
      confirmLabel: translate("chat.queueClear"),
    }))) return;
    await runAction(ALL_PAUSED, onCancel);
  }

  const allBusy = busyIds.has(ALL_PAUSED);
  return (
    <section
      aria-label={translate("chat.queuedPrompts")}
      className="thread-composer-pending-queue mx-auto mb-2 w-full max-w-4xl overflow-hidden rounded-xl border"
    >
      {/* The count is said in words, never a bare figure. */}
      {paused.length ? (
        <>
          <div className="thread-composer-paused-head">
            <span>{translate(limitShown && paused[0]!.paused === "limit" ? "chat.queueUnsent" : PAUSED_BECAUSE[paused[0]!.paused!], { count: paused.length })}</span>
            {onCancel && paused.length > 1 ? (
              <button type="button" className="thread-composer-paused-clear" disabled={allBusy} onClick={() => void clearPaused()}>
                {translate("chat.queueClear")}
              </button>
            ) : null}
            {onResume && paused.length > 1 ? (
              <button type="button" className="thread-composer-steer-button thread-composer-paused-resume" disabled={allBusy} onClick={() => void runAction(ALL_PAUSED, onResume)}>
                {allBusy ? <Loader2 className="h-3.5 w-3.5 request-spin" aria-hidden="true" /> : null}
                {translate("chat.queueResumeAll")}
              </button>
            ) : null}
          </div>
          {rows(paused)}
        </>
      ) : null}
      {queued.length ? (
        <>
          <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-medium text-[var(--theme-fg-muted)]">
            <span>{translate("chat.queuedCount", { count: queued.length })}</span>
          </div>
          {rows(queued)}
        </>
      ) : null}
    </section>
  );

  function rows(list: ComposerPendingPrompt[]) {
    return (
      <div className="max-h-36 overflow-y-auto">
        {list.map((prompt) => {
          const busy = busyIds.has(prompt.id) || (prompt.paused !== undefined && allBusy);
          const send = prompt.paused ? onResume : onSteer;
          const open = openId === prompt.id;
          // A prompt the Supervisor wrote (a wake, another agent's message)
          // says where it came from instead of starting with its header.
          const envelope = parsePromptEnvelope(prompt.prompt);
          const source = envelope ? promptEnvelopeSummary(envelope) : null;
          return (
            <div
              key={prompt.id}
              data-open={open || undefined}
              className={`thread-composer-pending-row flex min-h-10 gap-2 border-t px-3 py-2 ${open ? 'items-start' : 'items-center'}`}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : prompt.id)}
                className={`thread-composer-pending-text min-w-0 flex-1 text-left text-sm text-[var(--theme-fg)] ${open ? 'max-h-28 overflow-y-auto whitespace-pre-wrap break-words py-1.5' : 'truncate'}`}
              >
                {source && !open ? (
                  <>
                    <span className="thread-composer-pending-source">{source.label}</span>
                    {source.preview ? ` ${source.preview}` : null}
                  </>
                ) : quotedPromptPreview(prompt.prompt)}
              </button>
              {prompt.optimistic ? (
                <span className="inline-flex h-8 items-center gap-1.5 px-1.5 text-xs text-[var(--theme-fg-muted)]">
                  <Loader2
                    className="h-3.5 w-3.5 request-spin"
                    aria-hidden="true"
                  />
                  {translate("chat.queueing")}</span>
              ) : (
                <>
                  {onEdit ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(prompt.id, onEdit)}
                      aria-label={translate("chat.edit")}
                      title={translate("chat.edit")}
                      className="thread-composer-queue-edit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xs font-medium transition disabled:cursor-wait disabled:opacity-60 sm:h-8 sm:w-8"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                  {send ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(prompt.id, send)}
                      className="thread-composer-steer-button inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:cursor-wait disabled:opacity-60 sm:h-8"
                    >
                      {busy ? (
                        <Loader2
                          className="h-3.5 w-3.5 request-spin"
                          aria-hidden="true"
                        />
                      ) : prompt.paused ? (
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <CornerUpRight
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      )}
                      {translate(prompt.paused ? "chat.queueSendOne" : "chat.steerNow")}
                    </button>
                  ) : null}
                  {onCancel ? (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={translate("chat.removeQueuedPrompt")}
                      title={translate("chat.removeFromQueue")}
                      onClick={() => void runAction(prompt.id, onCancel)}
                      className="thread-composer-queue-remove ml-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition disabled:cursor-wait disabled:opacity-60 sm:h-8 sm:w-8"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }
}
