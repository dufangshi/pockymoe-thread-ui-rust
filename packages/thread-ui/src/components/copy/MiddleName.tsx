import type { ReactNode } from 'react';

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export function middleNameSplit(name: string): number {
  const trimmed = name.replace(/[\\/]+$/, '');
  const sep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (name.length > 8 && sep > 0 && name.length - sep <= 24) return sep;
  const rawDot = name.lastIndexOf('.');
  const dot = rawDot > Math.max(0, sep) ? rawDot : -1;
  const hasExtension = dot > 0 && name.length - dot <= 12;
  const keep = hasExtension ? Math.max(8, name.length - dot + 5) : 8;
  if (name.length <= keep + 2) return hasExtension && name.length > 8 ? dot : name.length;
  const split = name.length - keep;
  if (!/[^\x20-\x7e]/.test(name)) return split;
  return graphemes?.segment(name).containing(split)?.index ?? (/[\uDC00-\uDFFF]/.test(name.charAt(split)) ? split - 1 : split);
}

/** A file name that shortens in the middle only when it must, keeping its end
    and extension: `very-long-report-na…draft-3.md`. Used by the tree, the file
    tabs and attachments (docs/ui-principles.md §14). */
export function MiddleName({ name, className, ranges }: { name: string; className?: string; ranges?: ReadonlyArray<{ start: number; end: number }> | undefined }) {
  // Matched characters (a filter) stay marked wherever the name is cut.
  const part = (start: number, end: number): ReactNode => {
    if (!ranges?.length) return name.slice(start, end);
    const out: ReactNode[] = [];
    let at = start;
    for (const range of ranges) {
      const from = Math.max(range.start, start), to = Math.min(range.end, end);
      if (to <= from) continue;
      if (from > at) out.push(name.slice(at, from));
      out.push(<mark key={from} className="middle-name-match">{name.slice(from, to)}</mark>);
      at = to;
    }
    if (at < end) out.push(name.slice(at, end));
    return out;
  };
  const split = middleNameSplit(name);
  return (
    <span className={`middle-name${className ? ` ${className}` : ''}`}>
      <span className="middle-name-head">{part(0, split)}</span>
      {split < name.length ? <span className="middle-name-tail">{part(split, name.length)}</span> : null}
    </span>
  );
}
