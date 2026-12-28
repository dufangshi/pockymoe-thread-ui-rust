import type { ModelOptionDto } from '@pockymoe/shared';

/** Words that name a variant of the same model, not another line of models. */
const NEUTRAL = new Set(['claude', '1m', 'context', 'latest', 'preview', 'recommended']);

interface ModelLine {
  /** What stays the same between versions: "opus", "gpt-sol", "gemini-flash-lite". */
  family: string;
  version: number[];
}

/** The line and version a name spells out, or null when it gives no version.
    `claude-3-5-sonnet-20241022` is sonnet 3.5, `gpt-6.1-sol` is gpt-sol 6.1;
    numbers of four digits and more are dates, not versions. */
export function modelLine(name: string): ModelLine | null {
  const slash = name.lastIndexOf('/');
  const words: string[] = [];
  let version: number[] = [];
  let versionEnded = false;
  for (const word of name.slice(slash + 1).toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter(Boolean)) {
    if (NEUTRAL.has(word)) continue;
    const match = /^(\p{L}*?)v?(\d+(?:\.\d+)*)$/u.exec(word);
    if (!match) { words.push(word); versionEnded ||= version.length > 0; continue; }
    if (match[1]) words.push(match[1]);
    if (/^\d{4,}$/.test(match[2]!)) continue;
    if (versionEnded || (match[1] && version.length)) { words.push(match[2]!); continue; }
    version = [...version, ...match[2]!.split('.').map(Number)];
  }
  if (!version.length || !words.length) return null;
  // A router lists the same models from several providers: each is its own line.
  return { family: `${name.slice(0, slash + 1).toLowerCase()}${words.join('-')}`, version };
}

function newer(left: number[], right: number[]) {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return difference > 0;
  }
  return false;
}

/** A shorter list than this is read at a glance; folding fewer rows saves nothing. */
const LONG_LIST = 9;
const WORTH_FOLDING = 3;

/**
 * The models to show and the older ones to fold. A model is older only when the
 * same line lists a newer version; one without a version, or alone in its line,
 * stays. The current and the default model always stay, and a short list or one
 * with little to fold is left as it is.
 */
export function splitOlderModels(models: ModelOptionDto[], currentModel?: string | null): { shown: ModelOptionDto[]; older: ModelOptionDto[] } {
  if (models.length < LONG_LIST) return { shown: models, older: [] };
  const lines = models.map((model) => modelLine(model.model) ?? modelLine(model.displayName || ''));
  const newest = new Map<string, number[]>();
  for (const line of lines) {
    const known = line && newest.get(line.family);
    if (line && (!known || newer(line.version, known))) newest.set(line.family, line.version);
  }
  const isOlder = (model: ModelOptionDto, index: number) => {
    const line = lines[index];
    return Boolean(line) && model.model !== currentModel && !model.isDefault && newer(newest.get(line!.family)!, line!.version);
  };
  const older = models.filter(isOlder);
  if (older.length < WORTH_FOLDING) return { shown: models, older: [] };
  return { shown: models.filter((model) => !older.includes(model)), older };
}
