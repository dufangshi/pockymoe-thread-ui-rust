import DOMPurify from 'dompurify';
import { useEffect, useState } from 'react';
import { translate, useI18n } from '../../i18n';
import { localFileHref, relativeWorkspacePath } from '../workspacePaths';
import { extensionOf, IMAGE_EXTENSIONS } from './workspaceTree';

export type HtmlAssetReader = (path: string, signal: AbortSignal) => Promise<Blob>;

const POLICY = "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";
const MAX_ASSETS = 32;
const MAX_ASSET_BYTES = 12 * 1024 * 1024;

function encodeAsset(blob: Blob, extension: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    if (extension === 'css') {
      reader.readAsText(blob);
    } else {
      const type = extension === 'svg' ? 'svg+xml' : extension === 'jpg' ? 'jpeg' : extension;
      reader.readAsDataURL(blob.slice(0, blob.size, `image/${type}`));
    }
  });
}

async function previewDocument(content: string, path: string | null, read: HtmlAssetReader | undefined, signal: AbortSignal) {
  const root = DOMPurify.sanitize(content, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    ADD_TAGS: ['link'],
    FORBID_TAGS: ['base', 'meta', 'form', 'iframe', 'object', 'embed', 'script', 'template', 'animate', 'animatemotion', 'animatetransform', 'set'],
    FORBID_ATTR: ['autofocus', 'ping', 'srcset', 'target', 'xlink:href', 'crossorigin', 'integrity'],
  });
  if (!(root instanceof Element)) throw new Error('Missing HTML document');
  const head = root.querySelector('head');
  if (!head) throw new Error('Missing HTML head');
  const policy = root.ownerDocument.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = POLICY;
  head.prepend(policy);
  const directory = path?.slice(0, path.lastIndexOf('/') + 1);
  const assets = new Map<string, string>();
  let remaining = MAX_ASSET_BYTES;
  for (const node of root.querySelectorAll('link, [href], [src]')) {
    const stylesheet = node.matches('link[rel="stylesheet" i]');
    const resource = node.getAttribute(stylesheet ? 'href' : 'src')?.trim();
    node.removeAttribute('href');
    node.removeAttribute('src');
    if (node.matches('link') && !stylesheet) node.remove();
    if (!resource || (!stylesheet && !node.matches('img'))) continue;
    if (!stylesheet && /^data:image\//i.test(resource)) {
      node.setAttribute('src', resource);
      continue;
    }
    if (!read || directory === undefined || signal.aborted || !remaining || /^(?:[a-z][\w+.-]*:|[/\\])/i.test(resource)) continue;
    const local = localFileHref(resource)?.split('#')[0];
    if (!local || local.startsWith('/') || local.includes(':')) continue;
    const asset = relativeWorkspacePath(directory + local, '');
    if (!asset) continue;
    const extension = extensionOf(asset);
    if (stylesheet ? extension !== 'css' : !IMAGE_EXTENSIONS.has(extension)) continue;
    if (!assets.has(asset)) {
      if (assets.size >= MAX_ASSETS) continue;
      assets.set(asset, '');
      try {
        const blob = await read(asset, signal);
        if (signal.aborted || blob.size > remaining) continue;
        const encoded = await encodeAsset(blob, extension);
        if (encoded.length <= remaining) assets.set(asset, encoded);
      } catch {
        continue;
      }
    }
    const encoded = assets.get(asset);
    if (!encoded || encoded.length > remaining) continue;
    remaining -= encoded.length;
    if (stylesheet) {
      const style = root.ownerDocument.createElement('style');
      style.media = node.getAttribute('media') ?? '';
      style.textContent = encoded.replace(/<\/style/gi, '<\\/style');
      node.replaceWith(style);
    } else {
      node.setAttribute('src', encoded);
    }
  }
  return `<!doctype html>${root.outerHTML}`;
}

export function GraphHtmlPreview({ content, name, path, truncated, readAsset }: {
  content: string;
  name: string;
  path: string | null;
  truncated: boolean;
  readAsset?: HtmlAssetReader;
}) {
  useI18n();
  const [srcDoc, setSrcDoc] = useState<string | null>();
  useEffect(() => {
    setSrcDoc(undefined);
    if (truncated) return;
    const abort = new AbortController();
    void previewDocument(content, path, readAsset, abort.signal).then(
      result => { if (!abort.signal.aborted) setSrcDoc(result); },
      () => { if (!abort.signal.aborted) setSrcDoc(null); },
    );
    return () => abort.abort();
  }, [content, path, readAsset, truncated]);
  if (truncated || !srcDoc) {
    return <p role="status" className="p-5 text-sm">{translate(truncated ? 'files.htmlNeedsCompleteFile' : srcDoc === null ? 'files.htmlUnavailable' : 'files.loadingFilePreview')}</p>;
  }
  return <iframe title={translate('files.htmlPreview', { value1: name })} sandbox="" referrerPolicy="no-referrer"
    srcDoc={srcDoc} className="min-h-0 w-full flex-1 border-0 bg-white" />;
}
