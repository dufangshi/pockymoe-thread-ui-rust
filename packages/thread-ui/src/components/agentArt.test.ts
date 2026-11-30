// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { OUTPUT_PATH, renderAgentArtCss } from '../assets/agents/generate.mjs';
import { THEME_AGENT_KEYS } from './themeAgent';

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = path.join(srcDir, 'assets/agents');

describe('built-in agent art', () => {
  it('stays in sync with src/assets/agents/*.svg', () => {
    const committed = readFileSync(OUTPUT_PATH, 'utf8');
    expect(committed).toBe(renderAgentArtCss(assetsDir));
  });

  it('covers the generic fallback and every canonical agent family in themeAgent.ts', () => {
    const css = readFileSync(OUTPUT_PATH, 'utf8');
    expect(existsSync(path.join(assetsDir, 'agent.svg'))).toBe(true);
    expect(css).toMatch(/^\[data-agent\]\s*\{\s*--theme-agent-avatar:\s*url\("data:image\/svg\+xml,[^"#]+"/m);

    const missing: string[] = [];
    for (const key of THEME_AGENT_KEYS) {
      const hasSvg = existsSync(path.join(assetsDir, `${key}.svg`));
      const rule = new RegExp(`^\\[data-agent='${key}'\\]\\s*\\{\\s*--theme-agent-avatar:\\s*url\\("data:image/svg\\+xml,[^"#]+"\\);\\s*\\}$`, 'm');
      if (!hasSvg || !rule.test(css)) missing.push(key);
    }
    expect(missing).toEqual([]);
  });

  it('is imported from both src/index.ts and src/styles.css', () => {
    expect(readFileSync(path.join(srcDir, 'index.ts'), 'utf8')).toContain("import './styles/agent-art.css';");
    expect(readFileSync(path.join(srcDir, 'styles.css'), 'utf8')).toContain("@import './styles/agent-art.css';");
  });
});
