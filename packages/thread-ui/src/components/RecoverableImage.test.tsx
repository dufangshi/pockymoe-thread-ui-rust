// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { RecoverableImage, ImageFallbackProvider, ImageRecoveryProvider, ImageDiagnosisProvider } from './RecoverableImage';

const host = document.createElement('div');
document.body.append(host);
let root = createRoot(host);
afterEach(() => { act(() => root.unmount()); host.replaceChildren(); root = createRoot(host); vi.useRealTimers(); });
const error = () => act(() => host.querySelector('img')!.dispatchEvent(new Event('error')));
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const RETRY_DELAYS = [300, 900, 2_000, 4_000, 8_000];
async function exhaustImageErrors() {
  for (const ms of RETRY_DELAYS) {
    error();
    await tick(ms);
  }
  error();
  await tick(0);
}
it('resolves afresh with progressive backoff, stops, and exposes themed retry outside the trigger', async () => {
  vi.useFakeTimers();
  const refresh = vi.fn(() => '/new.png');
  act(() => root.render(<ImageRecoveryProvider value={refresh}><RecoverableImage src="/old.png" alt="Photo" renderImage={image => <button>{image}</button>} /></ImageRecoveryProvider>));
  error(); await tick(299); expect(refresh).not.toHaveBeenCalled();
  await tick(1); expect(refresh).toHaveBeenCalledTimes(1);
  expect(host.querySelector('img')!.src).toContain('/new.png?_imageRetry=');
  error(); await tick(900); expect(refresh).toHaveBeenCalledTimes(2);
  error(); await tick(2_000); expect(refresh).toHaveBeenCalledTimes(3);
  error(); await tick(4_000); expect(refresh).toHaveBeenCalledTimes(4);
  error(); await tick(8_000); expect(refresh).toHaveBeenCalledTimes(5);
  error(); await tick(10_000);
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('.image-unavailable')?.getAttribute('aria-label')).toBe('Photo · could not load');
  expect(refresh).toHaveBeenCalledTimes(5);
  const mark = host.querySelector<HTMLButtonElement>('.error-mark')!;
  const pan = vi.fn(); document.body.addEventListener('pointerdown', pan);
  act(() => mark.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(pan).not.toHaveBeenCalled(); document.body.removeEventListener('pointerdown', pan);
  expect(mark.parentElement!.tagName).toBe('SPAN');
  act(() => mark.click());
  act(() => document.querySelector<HTMLButtonElement>('.error-mark-retry')!.click());
  await tick(300); expect(refresh).toHaveBeenCalledTimes(6);
  act(() => host.querySelector('img')!.dispatchEvent(new Event('load')));
  act(() => window.dispatchEvent(new Event('online')));
  await tick(2000); expect(refresh).toHaveBeenCalledTimes(6);
});
it('recovers failed blobs via the durable resolver on reconnect and cancels stale requests', async () => {
  vi.useFakeTimers();
  const resolve = vi.fn(() => '/durable.png');
  act(() => root.render(<RecoverableImage src="blob:revoked" resolveSrc={resolve} alt="Photo" />));
  error(); await tick(300);
  expect(host.querySelector('img')!.src).toContain('/durable.png');
  for (const ms of RETRY_DELAYS.slice(1)) { error(); await tick(ms); }
  error(); await tick(0);
  act(() => window.dispatchEvent(new Event('pockymoe-images-reconnected')));
  await tick(300); expect(resolve).toHaveBeenCalledTimes(6);
  error();
  act(() => root.render(<RecoverableImage src="/replacement.png" alt="New" />));
  await tick(2000); expect(resolve).toHaveBeenCalledTimes(6);
  expect(host.querySelector('img')!.getAttribute('src')).toBe('/replacement.png');
});
it('bounds resolver failures too', async () => {
  vi.useFakeTimers();
  const resolve = vi.fn(() => Promise.reject(new Error('offline')));
  act(() => root.render(<RecoverableImage src="/old.png" resolveSrc={resolve} alt="Photo" />));
  error();
  for (const ms of RETRY_DELAYS) await tick(ms);
  await tick(10_000);
  expect(resolve).toHaveBeenCalledTimes(5);
  expect(host.querySelector('.error-mark')).not.toBeNull();
});

it('falls back to a freshly resolved original after thumbnail decoding fails', async () => {
  vi.useFakeTimers();
  const full = vi.fn(() => '/original.png');
  act(() => root.render(<RecoverableImage src="/thumbnail.png" resolveSrc={() => '/thumbnail.png'} resolveFallback={full} alt="Photo" />));
  error(); await tick(300); error(); await tick(900);
  expect(full).toHaveBeenCalledOnce();
  expect(host.querySelector('img')!.src).toContain('/original.png?_imageRetry=');
  act(() => host.querySelector('img')!.dispatchEvent(new Event('load')));
  expect(host.querySelector('[data-image-state]')!.getAttribute('data-image-state')).toBe('ready');
});
it('diagnoses the actual final URL once per failure and shows the short reason', async () => {
  vi.useFakeTimers();
  const diagnose = vi.fn(async (_url: string) => 'File not found');
  act(() => root.render(<ImageDiagnosisProvider value={diagnose}><RecoverableImage src="/missing.png" alt="Photo" /></ImageDiagnosisProvider>));
  await exhaustImageErrors();
  expect(diagnose).toHaveBeenCalledOnce();
  expect(diagnose.mock.calls[0]![0]).toContain('/missing.png?_imageRetry=');
  act(() => host.querySelector<HTMLButtonElement>('.error-mark')!.click());
  expect(document.querySelector('.error-mark-message')!.textContent).toBe('File not found');
  await tick(10000); expect(diagnose).toHaveBeenCalledOnce();
});
it('never assigns an unresolved blob to a retry image', async () => {
  vi.useFakeTimers();
  act(() => root.render(<RecoverableImage src="blob:expired" alt="Photo" />));
  const first = host.querySelector('img');
  error(); await tick(300);
  expect(host.querySelector('img')).toBe(first);
  for (const ms of RETRY_DELAYS.slice(1)) await tick(ms);
  await tick(0);
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('.error-mark')).not.toBeNull();
});

it('owns one fallback blob, retries via page reads and releases it on unmount', async () => {
  vi.useFakeTimers();
  const create = vi.fn()
    .mockReturnValueOnce('blob:owned-1')
    .mockReturnValueOnce('blob:owned-2')
    .mockReturnValueOnce('blob:owned-3')
    .mockReturnValueOnce('blob:owned-4')
    .mockReturnValueOnce('blob:owned-5')
    .mockReturnValueOnce('blob:owned-6');
  const revoke = vi.fn();
  Object.defineProperties(URL, { createObjectURL: { configurable: true, value: create }, revokeObjectURL: { configurable: true, value: revoke } });
  const read = vi.fn(async (_src: string, _signal: AbortSignal) => new Blob(['image']));
  const refresh = vi.fn(() => { throw Error('worker unavailable'); });
  act(() => root.render(<ImageRecoveryProvider value={refresh}><ImageFallbackProvider value={read}><RecoverableImage src="/thumbnail.png" resolveFallback={() => '/original.png'} alt="Photo" /></ImageFallbackProvider></ImageRecoveryProvider>));
  error(); await tick(300);
  expect(host.querySelector('img')!.getAttribute('src')).toBe('blob:owned-1');
  error(); await tick(900);
  expect(read.mock.calls[1]![0]).toBe('/original.png');
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:owned-1');
  for (const ms of RETRY_DELAYS.slice(2)) { error(); await tick(ms); }
  error(); await tick(0);
  act(() => host.querySelector<HTMLButtonElement>('.error-mark')!.click());
  act(() => document.querySelector<HTMLButtonElement>('.error-mark-retry')!.click());
  await tick(300);
  expect(read).toHaveBeenCalledTimes(6);
  expect(refresh).toHaveBeenCalledTimes(6);
  act(() => root.render(<span />));
  expect(revoke.mock.calls.map(([url]) => url)).toEqual(['blob:owned-1', 'blob:owned-2', 'blob:owned-3', 'blob:owned-4', 'blob:owned-5', 'blob:owned-6']);
});
it('aborts a stale page read and never creates a blob after unmount', async () => {
  vi.useFakeTimers();
  const create = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
  let finish!: (blob: Blob) => void;
  let signal!: AbortSignal;
  const read = vi.fn((_src: string, nextSignal: AbortSignal) => { signal = nextSignal; return new Promise<Blob>(resolve => { finish = resolve; }); });
  act(() => root.render(<ImageFallbackProvider value={read}><RecoverableImage src="/photo.png" alt="Photo" /></ImageFallbackProvider>));
  error(); await tick(300);
  act(() => root.render(<span />));
  expect(signal.aborted).toBe(true);
  await act(async () => finish(new Blob(['image'])));
  expect(create).not.toHaveBeenCalled();
});

it('recovers across extended backoff on transient 429 errors while keeping one owned blob', async () => {
  vi.useFakeTimers();
  const create = vi.fn().mockReturnValue('blob:recovered-transient');
  const revoke = vi.fn();
  Object.defineProperties(URL, { createObjectURL: { configurable: true, value: create }, revokeObjectURL: { configurable: true, value: revoke } });
  let calls = 0;
  const read = vi.fn(async () => {
    calls++;
    if (calls < 4) throw Object.assign(new Error('Device busy'), { statusCode: 429 });
    return new Blob(['png']);
  });
  act(() => root.render(<ImageFallbackProvider value={read}><RecoverableImage src="/relay/devices/d/api/threads/t/linked-files/raw?path=%2Ftmp%2Fa.png" alt="PR 评审" /></ImageFallbackProvider>));
  error();
  await tick(300);
  await tick(900);
  await tick(2_000);
  await tick(4_000);
  expect(read).toHaveBeenCalledTimes(4);
  expect(host.querySelector('img')!.getAttribute('src')).toBe('blob:recovered-transient');
  act(() => host.querySelector('img')!.dispatchEvent(new Event('load')));
  expect(host.querySelector('[data-image-state]')!.getAttribute('data-image-state')).toBe('ready');
  act(() => root.render(<span />));
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:recovered-transient');
});

it('stops after two attempts on definitive 404 errors and diagnoses the real HTTP URL', async () => {
  vi.useFakeTimers();
  const read = vi.fn(async () => { throw Object.assign(new Error('Not found'), { statusCode: 404 }); });
  const diagnose = vi.fn(async (_url: string) => 'File not found');
  act(() => root.render(
    <ImageDiagnosisProvider value={diagnose}>
      <ImageFallbackProvider value={read}>
        <RecoverableImage src="/api/threads/t/linked-files/raw?path=%2Fmissing.png" alt="Missing" />
      </ImageFallbackProvider>
    </ImageDiagnosisProvider>,
  ));
  error();
  await tick(300);
  await tick(900);
  await tick(0);
  expect(read).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.error-mark')).not.toBeNull();
  expect(diagnose).toHaveBeenCalledExactlyOnceWith('/api/threads/t/linked-files/raw?path=%2Fmissing.png');
  // Manual retry also clears url='' while waiting; diagnosis must still probe the HTTP URL.
  act(() => host.querySelector<HTMLButtonElement>('.error-mark')!.click());
  act(() => document.querySelector<HTMLButtonElement>('.error-mark-retry')!.click());
  await tick(300);
  await tick(900);
  await tick(0);
  expect(diagnose).toHaveBeenCalledTimes(2);
  expect(diagnose.mock.calls[1]![0]).toBe('/api/threads/t/linked-files/raw?path=%2Fmissing.png');
});

it('retries automatically when the document becomes visible again', async () => {
  vi.useFakeTimers();
  let visibility: DocumentVisibilityState = 'hidden';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  const refresh = vi.fn(() => '/visible.png');
  try {
    act(() => root.render(<ImageRecoveryProvider value={refresh}><RecoverableImage src="/old.png" alt="Photo" /></ImageRecoveryProvider>));
    await exhaustImageErrors();
    expect(host.querySelector('.error-mark')).not.toBeNull();
    expect(refresh).toHaveBeenCalledTimes(5);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await tick(1000);
    expect(refresh).toHaveBeenCalledTimes(5);
    visibility = 'visible';
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await tick(300);
    expect(refresh).toHaveBeenCalledTimes(6);
    act(() => host.querySelector('img')!.dispatchEvent(new Event('load')));
    expect(host.querySelector('[data-image-state]')!.getAttribute('data-image-state')).toBe('ready');
  } finally {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  }
});

it('re-resolves immediately when resolveSrc changes after failure without looping on identical URLs', async () => {
  vi.useFakeTimers();
  const initialResolve = vi.fn(() => '/stale.png');
  act(() => root.render(<RecoverableImage src="/stale.png" resolveSrc={initialResolve} alt="Photo" />));
  await exhaustImageErrors();
  expect(host.querySelector('.error-mark')).not.toBeNull();
  const callsAfterFail = initialResolve.mock.calls.length;

  // A new resolver returning the same failed URL must not loop.
  const sameUrlResolve = vi.fn(() => '/stale.png');
  act(() => root.render(<RecoverableImage src="/stale.png" resolveSrc={sameUrlResolve} alt="Photo" />));
  await tick(500);
  expect(sameUrlResolve).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.error-mark')).not.toBeNull();
  expect(initialResolve).toHaveBeenCalledTimes(callsAfterFail);

  // When permissions/workspace arrive and the resolver returns a new URL, recover immediately.
  const updatedResolve = vi.fn(() => '/relay/devices/d/api/threads/t/linked-files/raw?path=%2Fshot.png');
  act(() => root.render(<RecoverableImage src="/stale.png" resolveSrc={updatedResolve} alt="Photo" />));
  await tick(0);
  expect(host.querySelector('img')!.src).toContain('/relay/devices/d/api/threads/t/linked-files/raw?path=%2Fshot.png');
  act(() => host.querySelector('img')!.dispatchEvent(new Event('load')));
  expect(host.querySelector('[data-image-state]')!.getAttribute('data-image-state')).toBe('ready');
});
