// @vitest-environment jsdom
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../ConfirmDialog';
import { Dialog, DialogContent, DialogTitle } from '../graph-ui/Dialog';
import { useModalFocus } from '../menu/useModalFocus';
import { inPromptLayer, isPromptOpen, promptLayerRoot } from './promptLayer';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 40, 40)] as unknown as DOMRectList);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const key = (target: Element, name: string) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });

function Prompt({ onClose }: { onClose: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent prompt showCloseButton={false}><DialogTitle>Unlock</DialogTitle><input aria-label="Password" /></DialogContent>
  </Dialog>;
}

it('draws a prompt above a busy confirmation, and Esc closes the prompt, not the confirmation', async () => {
  const cancel = vi.fn(), closePrompt = vi.fn();
  function Scene() {
    const [asked, setAsked] = useState(false);
    return <>
      <ConfirmDialog open busy={asked} title="Remove device" description="Remove?" onCancel={cancel} onConfirm={() => setAsked(true)} />
      {asked ? <Prompt onClose={() => { closePrompt(); setAsked(false); }} /> : null}
    </>;
  }
  act(() => root.render(<Scene />));
  const confirm = document.querySelector<HTMLElement>('[data-confirm-dialog]')!;
  act(() => { [...confirm.querySelectorAll('button')].at(-1)!.click(); });
  await settle();
  const password = document.querySelector<HTMLInputElement>('input[aria-label="Password"]')!;
  expect(inPromptLayer(password)).toBe(true);
  expect(isPromptOpen()).toBe(true);
  // Above the confirmation's z-index 250 and every other window.
  expect(Number(promptLayerRoot().style.zIndex)).toBeGreaterThan(Number(confirm.style.zIndex));
  password.focus();
  key(password, 'Tab');
  expect(inPromptLayer(document.activeElement)).toBe(true);
  // The open confirmation does not swallow the prompt's Esc any more.
  key(password, 'Escape');
  expect(closePrompt).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  await settle();
  expect(isPromptOpen()).toBe(false);
});

it('a modal window under an open prompt leaves focus and Esc to it', async () => {
  const closeSheet = vi.fn();
  function Sheet() {
    const ref = useRef<HTMLDivElement>(null);
    useModalFocus(ref, true, closeSheet);
    return <div ref={ref} role="dialog" aria-label="Sheet"><button>In sheet</button></div>;
  }
  const closePrompt = vi.fn();
  act(() => root.render(<><Sheet /><Prompt onClose={closePrompt} /></>));
  await settle();
  const password = document.querySelector<HTMLInputElement>('input[aria-label="Password"]')!;
  password.focus();
  key(password, 'Tab');
  expect(document.activeElement).toBe(password);
  key(password, 'Escape');
  expect(closeSheet).not.toHaveBeenCalled();
  expect(closePrompt).toHaveBeenCalledTimes(1);
});

it('puts the newer of two prompts on top by document order, not by their own z-index', async () => {
  act(() => root.render(<>
    <ConfirmDialog open prompt title="First" description="" onCancel={() => {}} onConfirm={() => {}} />
    <Prompt onClose={() => {}} />
  </>));
  await settle();
  const layer = promptLayerRoot();
  for (const child of layer.children) {
    expect((child as HTMLElement).style.getPropertyValue('z-index')).toBe('auto');
    expect((child as HTMLElement).style.getPropertyPriority('z-index')).toBe('important');
  }
  const confirm = layer.querySelector('[data-confirm-dialog]')!;
  const unlock = layer.querySelector('input[aria-label="Password"]')!;
  expect(confirm.compareDocumentPosition(unlock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('stays visible to assistive tech when a modal that opened before it hid the layer', async () => {
  const layer = promptLayerRoot();
  function Scene({ asked }: { asked: boolean }) {
    return <>
      <Dialog open><DialogContent showCloseButton={false}><DialogTitle>Add device</DialogTitle><button>Create</button></DialogContent></Dialog>
      {asked ? <Prompt onClose={() => {}} /> : null}
    </>;
  }
  act(() => root.render(<Scene asked={false} />));
  await settle();
  expect(layer.getAttribute('aria-hidden')).toBe('true');
  act(() => root.render(<Scene asked />));
  await settle();
  expect(layer.hasAttribute('aria-hidden')).toBe(false);
});
