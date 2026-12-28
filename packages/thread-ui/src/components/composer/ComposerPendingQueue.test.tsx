/**
 * @vitest-environment jsdom
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ComposerPendingQueue } from "./ComposerPendingQueue";
import { ComposerUsageLimit } from "./ComposerUsageLimit";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup: (() => void) | null = null;

afterEach(() => {
  cleanup?.();
  cleanup = null;
});

describe("ComposerPendingQueue", () => {
  it("renders queued prompts and exposes explicit steer and remove actions", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      root.unmount();
      container.remove();
    };
    const onSteer = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <ComposerPendingQueue
          prompts={[{ id: "queued-1", prompt: "Inspect the failing test" }]}
          onSteer={onSteer}
          onCancel={onCancel}
        />,
      );
    });

    expect(container.textContent).toContain("Inspect the failing test");
    const steer = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Steer"),
    );
    await act(async () => {
      steer?.click();
    });
    expect(onSteer).toHaveBeenCalledWith("queued-1");

    const remove = container.querySelector<HTMLButtonElement>(
      '[aria-label="Remove queued prompt"]',
    );
    await act(async () => {
      remove?.click();
    });
    expect(onCancel).toHaveBeenCalledWith("queued-1");
  });

  it("shows optimistic prompts as queueing without premature actions", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      root.unmount();
      container.remove();
    };

    await act(async () => {
      root.render(
        <ComposerPendingQueue
          prompts={[
            { id: "optimistic-1", prompt: "Queued locally", optimistic: true },
          ]}
          onSteer={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
    });

    expect(container.textContent).toContain("Queueing");
    expect(container.querySelectorAll("button:not(.thread-composer-pending-text)")).toHaveLength(0);
  });

  it("opens a queued prompt in full and takes it back for editing", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      root.unmount();
      container.remove();
    };
    const onEdit = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <ComposerPendingQueue
          prompts={[{ id: "queued-1", prompt: "First line\nSecond line" }]}
          onCancel={vi.fn()}
          onEdit={onEdit}
        />,
      );
    });

    const text = container.querySelector<HTMLButtonElement>(".thread-composer-pending-text")!;
    expect(text.getAttribute("aria-expanded")).toBe("false");
    // Edit is always there, not only once the row is opened.
    expect(container.querySelector(".thread-composer-queue-edit")).not.toBeNull();
    await act(async () => text.click());
    expect(text.getAttribute("aria-expanded")).toBe("true");
    expect(text.className).toContain("whitespace-pre-wrap");
    await act(async () => container.querySelector<HTMLButtonElement>(".thread-composer-queue-edit")!.click());
    expect(onEdit).toHaveBeenCalledWith("queued-1");
  });

  it("keeps non-steer backends in the same queue UI without a steer action", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      root.unmount();
      container.remove();
    };
    const onCancel = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <ComposerPendingQueue
          prompts={[{ id: "claude-queued-1", prompt: "Wait for this turn" }]}
          onCancel={onCancel}
        />,
      );
    });

    expect(container.querySelector('[aria-label="Queued prompts"]')).not.toBeNull();
    expect(container.textContent).toContain("1 queued");
    expect(container.textContent).toContain("Wait for this turn");
    expect(
      Array.from(container.querySelectorAll("button")).some((button) =>
        button.textContent?.includes("Steer"),
      ),
    ).toBe(false);

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[aria-label="Remove queued prompt"]')
        ?.click();
    });
    expect(onCancel).toHaveBeenCalledWith("claude-queued-1");
  });
  it("names where a prompt the Supervisor wrote came from instead of its header", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => {
      root.unmount();
      container.remove();
    };
    const wake = "[Pockymoe wake: the delegates you registered a wake for have settled]\n- xa-oil (14b40fee-0794-4fc4-ac30-9f98cc75adfa): idle\n\nVerify results before acting on them. Full transcripts: pockymoe transcript ID --limit 1";
    await act(async () => {
      root.render(<ComposerPendingQueue prompts={[{ id: "wake-1", prompt: wake }]} />);
    });
    const row = container.querySelector<HTMLButtonElement>(".thread-composer-pending-text")!;
    expect(row.querySelector(".thread-composer-pending-source")?.textContent).toBe("Delegate wake");
    expect(row.textContent).toBe("Delegate wake xa-oil Execution ended");
    await act(async () => row.click());
    expect(row.textContent).toBe(wake);
  });

  async function show(node: React.ReactNode) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanup = () => { root.unmount(); container.remove(); };
    await act(async () => { root.render(node); });
    const press = (label: string) => act(async () => {
      Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.trim() === label)?.click();
    });
    return { container, press };
  }

  it("says why messages were not sent, and sends or clears them together", async () => {
    const onResume = vi.fn().mockResolvedValue(undefined);
    const onSteer = vi.fn();
    const onCancel = vi.fn().mockResolvedValue(undefined);
    const { container, press } = await show(
      <ComposerPendingQueue
        prompts={[
          { id: "a", prompt: "Then commit", paused: "stopped" },
          { id: "b", prompt: "Then push", paused: "stopped" },
          { id: "c", prompt: "Waits for the running turn" },
        ]}
        onSteer={onSteer} onCancel={onCancel} onResume={onResume}
      />,
    );
    expect(container.textContent).toContain("Task stopped · 2 messages not sent");
    expect(container.textContent).toContain("1 queued");
    await press("Send");
    expect(onResume).toHaveBeenLastCalledWith("a");
    await press("Send all");
    expect(onResume).toHaveBeenLastCalledWith("paused");
    expect(onSteer).not.toHaveBeenCalled();
    await press("Clear");
    expect(onCancel).not.toHaveBeenCalled();
    const confirm = document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');
    expect(confirm?.textContent).toContain("Remove 2 unsent messages?");
    await act(async () => { Array.from(confirm!.querySelectorAll("button")).find((b) => b.textContent === "Clear")!.click(); });
    expect(onCancel).toHaveBeenCalledWith("paused");
  });

  it("does not repeat the limit the bar above it names", async () => {
    const { container } = await show(<ComposerPendingQueue limitShown prompts={[{ id: "a", prompt: "Then commit", paused: "limit" }]} />);
    expect(container.textContent).toContain("1 message not sent");
    expect(container.textContent).not.toContain("Limit reached");
  });

  it("turns going on after the usage limit on and off, and says when a change failed", async () => {
    const onResume = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("offline"));
    const limit = { turnId: "t", at: new Date().toISOString(), resetsAt: new Date(Date.now() + 3_600_000).toISOString(), resume: false };
    const { container } = await show(<ComposerUsageLimit limit={limit} onResume={onResume} />);
    const toggle = container.querySelector<HTMLInputElement>('[role="switch"]')!;
    expect(toggle.checked).toBe(false);
    await act(async () => { toggle.click(); });
    expect(onResume).toHaveBeenCalledWith(true);
    await act(async () => { toggle.click(); });
    expect(container.querySelector(".error-mark, [data-error-mark], button")).not.toBeNull();
  });

  it("asks nothing once the limit has passed without the switch", async () => {
    const limit = { turnId: "t", at: "2026-01-01T00:00:00Z", resetsAt: "2026-01-01T05:00:00Z", resume: false };
    const { container } = await show(<ComposerUsageLimit limit={limit} onResume={vi.fn()} />);
    expect(container.textContent).toContain("You can continue");
    expect(container.querySelector('[role="switch"]')).toBeNull();
  });
});
