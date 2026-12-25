import { translate, useI18n } from '../../i18n';
import { MarkdownCell, MarkdownTable } from './MarkdownTable';
import { externalLinkProps } from '../externalLinkProps';
import {
  memo,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  isValidElement,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { CopyButton } from '../copy/CopyButton';
import ReactMarkdown, { defaultUrlTransform, type Components, type ExtraProps } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkMath from 'remark-math';
import { remarkLatex } from './remarkLatex';
import 'katex/dist/katex.min.css';

import { localFileHref, relativeWorkspacePath } from '../workspacePaths';
import { GraphWorkspaceImageLightbox, ZoomableImage, MarkdownImageLinkContext } from '../ZoomableImage';
import type { PublicTranscriptSnapshot } from '../PublicTranscript';
import { ImageUnavailable, type ImageResolver } from '../RecoverableImage';
import { markdownHtmlPlugins, transcriptHtmlPlugins } from '../markdownHtml';
import { WorkspaceFileLink } from '../WorkspaceFileLink';
import { VerifiedWorkspacePath } from '../VerifiedWorkspacePath';
import { parseWorkspacePathText, remarkWorkspacePaths, type WorkspacePathResolver } from '../workspacePathLinks';
import { usePlugins } from '../../plugins/usePlugins';
import { GraphChatToolCall } from './GraphChatToolCall';
import { fencedLanguages, getGraphChatHighlighter, hasFence, highlightCode, syntaxThemeFor } from './graphChatShiki';
import { useThemeFeature } from '../themeHooks';
import { useTabScrollEdges } from '../useTabScrollEdges';
import { GraphChatMermaidDiagram } from './GraphChatMermaidDiagram';
import { hasClosedMarkdownFence, isMermaidCode } from './graphChatMermaid';
import {
  createEmptyGraphChatToolResultState,
  getGraphChatToolUiStatus,
  mergeGraphChatToolResultState,
  preprocessGraphChatToolBlocks,
  reconstructGraphChatToolArgs,
  type GraphChatToolMergedPayload,
} from './graphChatToolBlocks';

type CodeRendererProps = ComponentProps<'code'> & {
  inline?: boolean | undefined;
  node?: unknown;
  insideMarkdownLink?: boolean;
};

// Keep ReactMarkdown's component identity stable as streamed text, highlighting,
// copy state and theme change, so interactive diagrams retain their state.
const CodeRendererContext = createContext<((props: CodeRendererProps) => ReactElement | null) | null>(null);
const MarkdownLinkContext = createContext(false);
function StableCodeRenderer(props: CodeRendererProps) {
  const render = useContext(CodeRendererContext);
  const insideMarkdownLink = useContext(MarkdownLinkContext);
  return render?.({ ...props, insideMarkdownLink }) ?? null;
}

type OpenWorkspaceFileHandler = (input: {
  path: string;
  line?: number;
}) => void;

function ensureTransparentShikiBg(html: string) {
  return html
    .replace(/background-color:[^;"]+;?/g, 'background-color: transparent;')
    .replace(/background:[^;"]+;?/g, 'background: transparent;');
}

function textFromReactNode(children: ReactNode) {
  if (Array.isArray(children)) {
    return children.map((child) => String(child)).join('');
  }
  return String(children ?? '');
}

function readMarkdownNodeLineRange(node: unknown) {
  if (!node || typeof node !== 'object' || !('position' in node)) {
    return { startLine: undefined, endLine: undefined };
  }

  const position = (node as { position?: unknown }).position;
  if (!position || typeof position !== 'object') {
    return { startLine: undefined, endLine: undefined };
  }

  const start = (position as { start?: unknown }).start;
  const end = (position as { end?: unknown }).end;
  const startLine =
    start && typeof start === 'object'
      ? (start as { line?: unknown }).line
      : undefined;
  const endLine =
    end && typeof end === 'object'
      ? (end as { line?: unknown }).line
      : undefined;

  return {
    startLine: typeof startLine === 'number' ? startLine : undefined,
    endLine: typeof endLine === 'number' ? endLine : undefined,
  };
}

function parseWorkspaceFileHref(href: string | undefined, workspaceRootPath?: string) {
  if (!href) {
    return null;
  }

  const candidate = localFileHref(href, typeof window === 'undefined' ? undefined : window.location.origin);
  if (!candidate) return null;

  const lineMatch = candidate.match(/(?:#L|:)(\d+)(?::\d+)?$/);
  const line = lineMatch ? Number.parseInt(lineMatch[1] ?? '', 10) : undefined;
  const rawPath = lineMatch ? candidate.slice(0, -lineMatch[0].length) : candidate;
  const path = workspaceRootPath ? (relativeWorkspacePath(rawPath, workspaceRootPath) ?? rawPath) : rawPath;
  if (!path || path === '/') {
    return null;
  }

  return {
    path,
    ...(Number.isFinite(line) ? { line } : {}),
  };
}

function PreRenderer({ children, ...props }: ComponentProps<'pre'>) {
  const { locale: i18nLocale } = useI18n();
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children.props : undefined;
  const language = /language-([\w-]+)/.exec(code?.className ?? '')?.[1] ?? '';
  if (isToolCodeElement(children) || (code && isMermaidCode(language, textFromReactNode(code.children)))) {
    return <>{children}</>;
  }

  return <pre {...props}>{children}</pre>;
}

function isToolCodeElement(value: ReactNode) {
  if (!value || typeof value !== 'object' || !('props' in value)) {
    return false;
  }

  const className = (value as { props?: { className?: unknown } }).props
    ?.className;
  if (typeof className !== 'string') {
    return false;
  }

  return (
    className.includes('language-tool-call') ||
    className.includes('language-tool-merged') ||
    className.includes('language-tool-result')
  );
}

/** A long text that keeps changing (an answer being written) is rendered a
 *  few times a second, not on every piece: each render parses all of its
 *  Markdown again, so the cost grew with the square of the answer's length.
 *  The last value always renders. */
function useSteadyText(text: string, streaming: boolean) {
  const long = streaming && text.length > 2000;
  const [sample, setSample] = useState<string | null>(null);
  const latest = useRef(text);
  const shown = long && sample && text.startsWith(sample) ? sample : text;
  const pending = shown !== text;
  useLayoutEffect(() => {
    latest.current = text;
    if (!long && sample !== null) setSample(null);
    if (long && shown !== sample) setSample(shown);
  }, [long, sample, shown, text]);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setSample(latest.current), 220);
    return () => window.clearTimeout(timer);
  }, [pending, shown]);
  return shown;
}

type MarkdownRenderOptions = {
  readOnly: boolean;
  resolveHref?: ((href: string) => string) | undefined;
  resolveHrefPending?: boolean | undefined;
  workspaceRootPath?: string | undefined;
  resolveWorkspacePath?: WorkspacePathResolver | undefined;
  onOpenWorkspaceFile?: OpenWorkspaceFileHandler | undefined;
};
const MarkdownRenderContext = createContext<MarkdownRenderOptions>({ readOnly: false });
export const TranscriptImages = createContext<PublicTranscriptSnapshot | null>(null);

function transcriptImage(snapshot: PublicTranscriptSnapshot | null, href?: string) {
  if (!snapshot?.images || !href) return;
  const path = localFileHref(href.split('#')[0]!);
  if (!path) return;
  const key = snapshot.imageAliases?.[path] ?? path;
  const src = snapshot.images[key];
  if (typeof src === 'string' && /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,/i.test(src)) return { key, src };
}

function TranscriptImageLink({ image, children }: { image: { key: string; src: string }; children: ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" ref={trigger} data-transcript-image={image.key} className="thread-inline-link" onClick={() => setOpen(true)}>{children}</button>
    {open && <GraphWorkspaceImageLightbox src={image.src} alt={trigger.current?.textContent ?? ''} onClose={() => {
      setOpen(false);
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    }} />}
  </>;
}

// Defined once, not per render: an inline `components` object gives every
// link and image a new component type on each render (streaming text, theme,
// code-copy taps), so React remounted each image and it blinked while it
// reloaded. The message's options arrive through MarkdownRenderContext.
function MarkdownLink({ href, children: originalChildren, node: _node, ...props }: ComponentProps<'a'> & ExtraProps) {
  const transcript = useContext(TranscriptImages);
  const { readOnly, resolveHref, workspaceRootPath, resolveWorkspacePath, onOpenWorkspaceFile } = useContext(MarkdownRenderContext);
  const children = <MarkdownLinkContext.Provider value={true}><MarkdownImageLinkContext.Provider value={true}>{originalChildren}</MarkdownImageLinkContext.Provider></MarkdownLinkContext.Provider>;
  if (href?.startsWith('workspace-auto:')) {
    let value = '';
    try { value = decodeURIComponent(href.slice('workspace-auto:'.length)); } catch { /* Invalid path remains plain text. */ }
    const target = parseWorkspacePathText(value, workspaceRootPath);
    return !readOnly && target && resolveWorkspacePath && onOpenWorkspaceFile
      ? <VerifiedWorkspacePath target={target} resolve={resolveWorkspacePath} onOpen={onOpenWorkspaceFile}>{children}</VerifiedWorkspacePath>
      : <>{children}</>;
  }
  const image = transcriptImage(transcript, href);
  if (image) return <TranscriptImageLink image={image}>{children}</TranscriptImageLink>;
  if ((readOnly || transcript) && (!href || !/^https?:\/\//i.test(href))) return <span>{originalChildren}</span>;
  const workspaceTarget = parseWorkspaceFileHref(href, workspaceRootPath);
  if (workspaceTarget && onOpenWorkspaceFile) {
    return (
      <WorkspaceFileLink {...workspaceTarget} onOpen={onOpenWorkspaceFile}>{children}</WorkspaceFileLink>
    );
  }
  const resolvedHref = href ? (resolveHref?.(href) ?? href) : href;
  return (
    <a
      {...props}
      {...externalLinkProps(resolvedHref)}
      href={resolvedHref}
      className="thread-inline-link"
    >
      {children}
    </a>
  );
}

function MarkdownImage({ src, alt, width, height }: ComponentProps<'img'> & ExtraProps) {
  const transcript = useContext(TranscriptImages);
  const { readOnly, resolveHref, resolveHrefPending } = useContext(MarkdownRenderContext);
  const resolved = transcriptImage(transcript, src)?.src ?? (src ? (resolveHref?.(src) ?? src) : undefined);
  const resolveSrc = useMemo<ImageResolver | undefined>(
    () => (src && resolveHref ? () => resolveHref(src) || resolved || '' : undefined),
    [src, resolveHref, resolved],
  );
  // A picture a share could not include, or one with no address, shows the same
  // placeholder as a picture that failed to load; bare alt text read as prose.
  if ((readOnly || transcript) && !resolved?.startsWith('data:image/') && !/^https?:\/\//i.test(resolved ?? '')) return <ImageUnavailable alt={alt} />;
  if (!resolved) {
    if (!readOnly && resolveHrefPending && src) {
      return <span className="recoverable-image" data-image-state="loading" aria-busy="true" aria-label={alt || undefined} />;
    }
    return <ImageUnavailable alt={alt} />;
  }
  return <ZoomableImage src={resolved} resolveSrc={resolveSrc} alt={alt ?? ''} width={width} height={height} />;
}

const chatMarkdownComponents: Components = {
  a: MarkdownLink,
  img: MarkdownImage,
  code: StableCodeRenderer,
  pre: PreRenderer,
  table: ({ node: _node, ...props }) => <MarkdownTable {...props} />,
  th: ({ node: _node, ...props }) => <MarkdownCell as="th" {...props} />,
  td: ({ node: _node, ...props }) => <MarkdownCell as="td" {...props} />,
};

const MessageMarkdown = memo(function MessageMarkdown({ content, readOnly, workspaceLinks }: {
  content: string;
  readOnly: boolean;
  workspaceLinks: boolean;
}) {
  const transcript = useContext(TranscriptImages);
  return (
    <ReactMarkdown
      urlTransform={(url, key, node) => {
        if (transcript && key === 'src' && /^file:/i.test(url)) {
          return node.tagName === 'img' && transcriptImage(transcript, url) ? url : '';
        }
        return transcriptImage(transcript, url) || (!readOnly && (url.startsWith('workspace-auto:') || localFileHref(url, typeof window === 'undefined' ? undefined : window.location.origin))) ? url : defaultUrlTransform(url);
      }}
      remarkPlugins={[remarkGfm, remarkMath, remarkLatex, remarkCjkFriendly, ...(workspaceLinks ? [remarkWorkspacePaths] : [])]}
      rehypePlugins={[...(transcript ? transcriptHtmlPlugins : markdownHtmlPlugins), rehypeKatex]}
      components={chatMarkdownComponents}
    >
      {content}
    </ReactMarkdown>
  );
});

/** The code's sideways scroller. Lines that run past an edge fade there, as a
 * wide table does, so a cut-off line reads as "scroll for more". */
function CodeScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const edges = useTabScrollEdges(ref);
  return <div ref={ref} className="thread-graph-code-scroll" {...edges}>{children}</div>;
}

const HighlightedCode = memo(function HighlightedCode({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
});

export const GraphChatMessageContent = memo(function GraphChatMessageContent({
  className = 'thread-graph-markdown',
  content: latestContent,
  readOnly = false,
  streaming = false,
  onOpenWorkspaceFile,
  resolveWorkspacePath,
  workspaceRootPath,
  resolveHref,
  resolveHrefPending,
}: {
  className?: string;
  content: string;
  readOnly?: boolean;
  streaming?: boolean;
  onOpenWorkspaceFile?: OpenWorkspaceFileHandler | undefined;
  resolveWorkspacePath?: WorkspacePathResolver | undefined;
  workspaceRootPath?: string | undefined;
  resolveHref?: ((href: string) => string) | undefined;
  resolveHrefPending?: boolean | undefined;
}) {
  const { locale: i18nLocale } = useI18n();
  const content = useSteadyText(latestContent, streaming);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const plugins = usePlugins();
  const [highlighter, setHighlighter] = useState<Awaited<
    ReturnType<typeof getGraphChatHighlighter>
  > | null>(null);
  const [touchCode, setTouchCode] = useState<string | null>(null);
  const [dark, setDark] = useState(false);
  const cssSyntaxPalette = useThemeFeature('code.cssSyntaxPalette');
  const { processedContent, resultMap } = useMemo(
    () => readOnly ? { processedContent: content, resultMap: new Map() } : preprocessGraphChatToolBlocks(content),
    [content, readOnly],
  );

  // The highlighter and its grammars load only for a message that has code,
  // and only the languages its fences name. `grammars` changes when a new
  // language appears while the message streams.
  const fenced = hasFence(content);
  const grammars = useMemo(() => (fenced ? fencedLanguages(content).sort().join(' ') : ''), [content, fenced]);
  const [, setGrammarsLoaded] = useState('');
  useEffect(() => {
    if (!fenced) return;
    let alive = true;
    getGraphChatHighlighter(grammars ? grammars.split(' ') : [])
      .then((loadedHighlighter) => {
        if (alive) {
          setHighlighter(loadedHighlighter);
          // The same highlighter object gains languages: render again for them.
          setGrammarsLoaded(grammars);
        }
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [fenced, grammars]);

  useEffect(() => {
    const root = rootRef.current;
    const shell = root?.closest<HTMLElement>('.thread-ui-shell');

    const readDark = () => {
      if (!shell) {
        return document.documentElement.classList.contains('dark');
      }
      return (
        shell.getAttribute('data-theme-effective') === 'dark' ||
        shell.classList.contains('dark') ||
        shell.classList.contains('thread-ui-theme-dark')
      );
    };

    setDark(readDark());
    if (!shell) {
      return;
    }

    const observer = new MutationObserver(() => setDark(readDark()));
    observer.observe(shell, {
      attributes: true,
      attributeFilter: ['class', 'data-theme-effective'],
    });
    return () => observer.disconnect();
  }, []);

  const CodeBlockRenderer = ({
    children,
    className: codeClassName,
    inline,
    node,
    insideMarkdownLink,
    ...props
  }: CodeRendererProps): ReactElement | null => {
  const { locale: i18nLocale } = useI18n();
    const match = /language-(\w+(?:-\w+)*)/.exec(codeClassName || '');
    const language = match ? (match[1] ?? '') : '';
    const textContent = textFromReactNode(children).replace(/\n$/, '');
    const { startLine, endLine } = readMarkdownNodeLineRange(node);
    const isFencedOrBlockCode =
      inline === false ||
      Boolean(codeClassName) ||
      textContent.includes('\n') ||
      startLine !== endLine;

    if (isFencedOrBlockCode && isMermaidCode(language, textContent)) {
      return <GraphChatMermaidDiagram source={textContent} dark={dark}
        pending={streaming && !hasClosedMarkdownFence(processedContent, startLine, endLine)} />;
    }

    if (!readOnly && language === 'tool-merged') {
      let data: GraphChatToolMergedPayload = {
        call: { tool: 'Unknown', args: {}, call_id: undefined },
        result: null,
      };
      try {
        data = JSON.parse(textContent) as GraphChatToolMergedPayload;
      } catch {
        data = {
          call: { tool: 'Error', args: { raw: textContent } },
          result: { status: 'failed' },
        };
      }

      const toolName =
        typeof data.call.tool === 'string' ? data.call.tool : translate("chat.unknown");
      const callId =
        typeof data.call.call_id === 'string' ? data.call.call_id : undefined;
      return (
        <GraphChatToolCall
          callId={callId}
          toolName={toolName}
          status={getGraphChatToolUiStatus(data.result)}
          parameters={reconstructGraphChatToolArgs(data.call.args)}
          result={data.result}
        />
      );
    }

    if (!readOnly && language === 'tool-call') {
      let data: { tool?: unknown; args?: unknown; call_id?: unknown } = {
        tool: 'Unknown',
        args: {},
        call_id: undefined,
      };
      try {
        data = JSON.parse(textContent) as typeof data;
      } catch {
        data = { tool: 'Error', args: { raw: textContent } };
      }

      const callId =
        typeof data.call_id === 'string' ? data.call_id : undefined;
      const liveResult =
        callId && resultMap.has(callId)
          ? mergeGraphChatToolResultState(
              resultMap.get(callId) ?? createEmptyGraphChatToolResultState(),
            )
          : undefined;

      return (
        <GraphChatToolCall
          callId={callId}
          toolName={typeof data.tool === 'string' ? data.tool : translate("chat.unknown")}
          status={liveResult ? getGraphChatToolUiStatus(liveResult) : 'pending'}
          parameters={reconstructGraphChatToolArgs(data.args)}
          result={liveResult}
        />
      );
    }

    if (!readOnly && language === 'tool-result') {
      return null;
    }

    if (!readOnly && ['xyz', 'extxyz', 'cif', 'pdb'].includes(language)) {
      const rendered = plugins.renderInlineCode({
        code: textContent,
        isIncomplete: false,
        language,
      });
      if (isValidElement(rendered)) {
        return rendered;
      }
    }

    if (isFencedOrBlockCode) {
      const loadedLanguages = highlighter?.getLoadedLanguages?.() ?? [];
      const lang = loadedLanguages.includes(language) ? language : 'text';
      const theme = syntaxThemeFor(dark, cssSyntaxPalette);
      const id = `${language || 'text'}:${textContent.length}:${textContent.slice(0, 32)}`;
      let html = '';

      if (highlighter) {
        html = ensureTransparentShikiBg(highlightCode(highlighter, textContent, lang, theme));
      }

      return (
        // A thin head row names the language and holds the copy key, so the key
        // never covers the first line of code (ui-principles §8); the code
        // scrolls under it.
        <div className="thread-graph-code-block not-prose"
          data-touch-actions={touchCode === id ? 'true' : 'false'}
          onPointerEnter={(event) => { if (event.pointerType === 'mouse') setTouchCode(null); }}
          onPointerUp={(event) => {
            if ((event.pointerType === 'touch' || event.pointerType === 'pen') && !(event.target instanceof Element && event.target.closest('button'))) {
              event.stopPropagation();
              setTouchCode((current) => current === id ? null : id);
            }
          }}
        >
          <div className="thread-graph-code-head">
            <span className="thread-graph-code-lang">{language && language !== 'text' ? language : ''}</span>
            {!readOnly && <CopyButton value={textContent} label={translate("chat.copyCode")} className="thread-graph-code-copy" />}
          </div>
          <CodeScroll>
            {html ? (
              <HighlightedCode html={html} />
            ) : (
              <pre>
                <code className="whitespace-pre">{textContent}</code>
              </pre>
            )}
          </CodeScroll>
        </div>
      );
    }

    const inlineDisplayText = textFromReactNode(children).replace(/`+/g, '');
    const inlineCode = (
      <code
        className={`thread-graph-inline-code rounded px-1 py-0.5 font-mono font-normal text-[0.9em] ${
          codeClassName || ''
        }`}
        {...props}
      >
        {inlineDisplayText}
      </code>
    );
    const target = parseWorkspacePathText(inlineDisplayText, workspaceRootPath);
    return !readOnly && !insideMarkdownLink && target && resolveWorkspacePath && onOpenWorkspaceFile
      ? <VerifiedWorkspacePath target={target} resolve={resolveWorkspacePath} onOpen={onOpenWorkspaceFile}>{inlineCode}</VerifiedWorkspacePath>
      : inlineCode;
  };

  const markdownRender = useMemo(
    () => ({ readOnly, resolveHref, resolveHrefPending, workspaceRootPath, resolveWorkspacePath, onOpenWorkspaceFile }),
    [readOnly, resolveHref, resolveHrefPending, workspaceRootPath, resolveWorkspacePath, onOpenWorkspaceFile],
  );

  return (
    <div ref={rootRef} data-markdown-ready={!fenced || highlighter ? 'true' : 'false'} className={`thread-graph-message-markdown ${className}`}>
      <CodeRendererContext.Provider value={CodeBlockRenderer}>
        <MarkdownRenderContext.Provider value={markdownRender}>
          <MessageMarkdown content={processedContent} readOnly={readOnly} workspaceLinks={!readOnly && Boolean(resolveWorkspacePath)} />
        </MarkdownRenderContext.Provider>
      </CodeRendererContext.Provider>
    </div>
  );
});
