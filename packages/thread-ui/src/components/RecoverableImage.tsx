import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from 'react';
import { ImageOff } from 'lucide-react';
import { translate, useI18n } from '../i18n';
import { ErrorMark } from './copy/ErrorMark';

export type ImageResolver = (src: string) => string | Promise<string>;
const ImageRecoveryContext = createContext<ImageResolver>(src => src);
export const ImageRecoveryProvider = ImageRecoveryContext.Provider;
/** The host reads bytes through its own transport; each mounted image owns
 * at most one resulting object URL. Returning null leaves external images alone. */
export type ImageBlobReader = (src: string, signal: AbortSignal) => Promise<Blob | null>;
const ImageBlobContext = createContext<ImageBlobReader | undefined>(undefined);
export const ImageFallbackProvider = ImageBlobContext.Provider;
export type ImageFailureDiagnoser = (src: string) => Promise<string | null>;
const ImageDiagnosisContext = createContext<ImageFailureDiagnoser | undefined>(undefined);
export const ImageDiagnosisProvider = ImageDiagnosisContext.Provider;

/** One bounded recovery policy for thumbnails, inline images and lightboxes.
 * The wrapper owns the error action, outside any caller's image button/link. */
export function RecoverableImage(props: Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'onLoad'> & {
  src: string;
  resolveSrc?: ImageResolver | undefined;
  resolveFallback?: ImageResolver | undefined;
  renderImage?: ((image: ReactNode) => ReactNode) | undefined;
  /** Where the image is the whole view (a file preview), the placeholder also
      says in words that it cannot be shown. */
  labelledPlaceholder?: boolean | undefined;
}) {
  return <ImageAttempt key={props.src} {...props} />;
}
/** The placeholder for a picture that cannot be shown. It names the picture it
 * stands for, so a reader knows what is missing; a picture without a name says
 * so in words only where it is the whole view (`labelled`). */
export function ImageUnavailable({ alt, labelled }: { alt?: string | undefined; labelled?: boolean | undefined }) {
  useI18n();
  // Read aloud as what it shows: "receipt scan · could not load", not just the
  // alt text, which a screen reader would announce like a picture that loaded.
  const name = alt ? translate('chat.imageAltUnavailable', { alt }) : translate('chat.imageUnavailable');
  return <span className={`image-unavailable${labelled ? ' is-labelled' : ''}`} role="img" aria-label={name}>
    <ImageOff aria-hidden="true" />
    {alt ? <span className="image-unavailable-caption" aria-hidden="true">{translate('chat.imageAltUnavailable', { alt })}</span>
      : labelled ? <span className="image-unavailable-caption" aria-hidden="true">{translate('chat.imageUnavailable')}</span> : null}
  </span>;
}
const RETRY_DELAYS_MS = [300, 900, 2_000, 4_000, 8_000] as const;
const DEFINITIVE_FAILURE_ATTEMPTS = 2;

function isDefinitiveHttpFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status =
    'statusCode' in error && typeof (error as { statusCode?: unknown }).statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : 'status' in error && typeof (error as { status?: unknown }).status === 'number'
        ? (error as { status: number }).status
        : null;
  return status !== null && [400, 404, 410].includes(status);
}

function isHttpUrl(value: string): boolean {
  if (!value || value.startsWith('blob:') || value.startsWith('data:')) return false;
  try {
    const parsed = new URL(value, typeof window !== 'undefined' ? window.location.href : 'http://localhost');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function ImageAttempt({ src, resolveSrc, resolveFallback, renderImage = image => image, labelledPlaceholder, ...props }: Parameters<typeof RecoverableImage>[0]) {
  useI18n();
  const refresh = useContext(ImageRecoveryContext);
  const diagnose = useContext(ImageDiagnosisContext);
  const readBlob = useContext(ImageBlobContext);
  const latest = useRef({ resolveSrc, resolveFallback, refresh, diagnose, readBlob });
  latest.current = { resolveSrc, resolveFallback, refresh, diagnose, readBlob };
  const [state, setState] = useState<{ url: string; attempt: number; generation: number; phase: 'loading' | 'waiting' | 'ready' | 'failed'; immediate: boolean }>({
    url: src, attempt: 0, generation: 0, phase: 'loading', immediate: false,
  });
  const [cycle, setCycle] = useState(0);
  const [reason, setReason] = useState<string | null>(null);
  const ownedUrl = useRef<string | null>(null);
  const lastHttpUrl = useRef<string>(isHttpUrl(src) ? src : '');
  const lastFailedResolved = useRef<string | null>(null);
  const releaseBlob = () => {
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
  };
  useEffect(() => releaseBlob, []);
  const failed = useRef(false);
  failed.current = state.phase === 'waiting' || state.phase === 'failed';
  const retry = (immediate = false) => {
    if (!failed.current) return;
    setReason(null);
    lastFailedResolved.current = null;
    setCycle(value => value + 1);
    setState(current => ({ ...current, url: '', attempt: 0, phase: 'waiting', immediate }));
  };
  useEffect(() => {
    const onRetry = () => retry(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') retry(false);
    };
    window.addEventListener('online', onRetry);
    window.addEventListener('pockymoe-images-reconnected', onRetry);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onRetry);
      window.removeEventListener('pockymoe-images-reconnected', onRetry);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  const prevResolvers = useRef({ resolveSrc, resolveFallback });
  useEffect(() => {
    const prev = prevResolvers.current;
    prevResolvers.current = { resolveSrc, resolveFallback };
    if (prev.resolveSrc === resolveSrc && prev.resolveFallback === resolveFallback) return;
    if (!failed.current) return;
    if (state.phase === 'waiting') {
      retry(true);
      return;
    }
    const probe = resolveSrc ?? resolveFallback;
    if (!probe) return;
    let cancelled = false;
    void Promise.resolve().then(() => probe(src)).then(next => {
      if (cancelled || !next) return;
      if (lastFailedResolved.current !== null && next === lastFailedResolved.current) return;
      retry(true);
    }).catch(() => { /* Keep failed state if the updated resolver still fails. */ });
    return () => { cancelled = true; };
  }, [resolveSrc, resolveFallback, src, state.phase]);
  useEffect(() => {
    if (state.phase !== 'waiting') return;
    if (state.attempt >= RETRY_DELAYS_MS.length) {
      setState(current => ({ ...current, phase: 'failed', immediate: false }));
      return;
    }
    let cancelled = false;
    const abort = new AbortController();
    const delay = state.attempt === 0 && state.immediate ? 0 : RETRY_DELAYS_MS[state.attempt]!;
    const run = async () => {
      try {
        // Resolve again, never retain a failed blob or an old authorization URL.
        const resolver = state.attempt > 0 ? latest.current.resolveFallback ?? latest.current.resolveSrc : latest.current.resolveSrc;
        const resolved = await (resolver?.(src) ?? src);
        if (!resolved) throw new Error('Image URL is not available yet');
        lastFailedResolved.current = resolved;
        if (isHttpUrl(resolved)) lastHttpUrl.current = resolved;
        // Registration repair is independent of the byte read: a worker that
        // cannot start must not prevent recovery through the page transport.
        let fresh = resolved;
        if (latest.current.readBlob) {
          void Promise.resolve().then(() => latest.current.refresh(resolved)).catch(() => {});
          const blob = await latest.current.readBlob(resolved, abort.signal);
          if (cancelled) return;
          if (blob) {
            releaseBlob();
            ownedUrl.current = URL.createObjectURL(blob);
            fresh = ownedUrl.current;
          } else fresh = await latest.current.refresh(resolved);
        } else fresh = await latest.current.refresh(resolved);
        // Only a blob created by this mounted image may be reused here.
        // An optimistic preview's lease may already have been released.
        if (fresh.startsWith('blob:') && fresh !== ownedUrl.current) throw new Error('Attachment URL is not available yet');
        let url = fresh;
        const parsed = new URL(fresh, window.location.href);
        if (['http:', 'https:'].includes(parsed.protocol)) {
          parsed.searchParams.set('_imageRetry', `${Date.now()}-${cycle}-${state.attempt + 1}`);
          url = parsed.href;
          lastHttpUrl.current = url;
        }
        if (!cancelled) setState(current => ({ url, attempt: state.attempt + 1, generation: current.generation + 1, phase: 'loading', immediate: false }));
      } catch (caught) {
        if (cancelled) return;
        const nextAttempt = state.attempt + 1;
        if (isDefinitiveHttpFailure(caught) && nextAttempt >= DEFINITIVE_FAILURE_ATTEMPTS) {
          setState(current => ({ ...current, attempt: RETRY_DELAYS_MS.length, phase: 'failed', immediate: false }));
        } else {
          setState(current => ({ ...current, attempt: nextAttempt, immediate: false }));
        }
      }
    };
    if (delay === 0) {
      void run();
      return () => { cancelled = true; abort.abort(); };
    }
    const timer = window.setTimeout(() => { void run(); }, delay);
    return () => { cancelled = true; abort.abort(); clearTimeout(timer); };
  }, [src, state.phase, state.attempt, state.immediate, cycle]);
  useEffect(() => {
    if (state.phase !== 'failed' || !latest.current.diagnose) return;
    let cancelled = false;
    const target = isHttpUrl(state.url) ? state.url : (lastHttpUrl.current || src);
    void latest.current.diagnose(target).then(value => {
      if (!cancelled) setReason(value);
    }).catch(() => { /* Diagnosis cannot prevent manual recovery. */ });
    return () => { cancelled = true; };
  }, [state.phase, state.url, src]);
  // A remounted image whose bytes are already decoded (browser cache) shows in
  // the same frame; waiting for onLoad hid it for a frame, a visible blink.
  const imageRef = useRef<HTMLImageElement | null>(null);
  useLayoutEffect(() => {
    const image = imageRef.current;
    if (state.phase === 'loading' && image?.complete && image.naturalWidth > 0) {
      setState(current => current.phase === 'loading' ? { ...current, phase: 'ready' } : current);
    }
  }, [state.phase, state.url, state.generation]);
  const unavailable = state.phase === 'failed';
  return <span className="recoverable-image" data-image-state={state.phase}>
    {renderImage(unavailable || !state.url
      ? <ImageUnavailable alt={props.alt} labelled={labelledPlaceholder} />
      : <img {...props} key={state.generation} ref={imageRef} src={state.url}
          style={{ ...props.style, visibility: state.phase === 'ready' ? props.style?.visibility : 'hidden' }}
          onLoad={() => setState(current => ({ ...current, phase: 'ready' }))}
          onError={() => setState(current => current.phase === 'waiting' || current.phase === 'failed' ? current : { ...current, phase: 'waiting' })} />)}
    {unavailable ? <span className="image-recovery-error" onPointerDown={event => event.stopPropagation()}><ErrorMark message={reason ?? translate('chat.imageUnavailable')} onRetry={() => retry(false)} /></span> : null}
  </span>;
}
