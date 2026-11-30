import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ASSETS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const OUTPUT_PATH = path.resolve(ASSETS_DIR, '../../styles/agent-art.css');

export function svgToDataUri(svg) {
  const compact = svg.trim().replace(/\s+/g, ' ');
  const encoded = compact
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/'/g, '%27')
    .replace(/"/g, "'");
  return `data:image/svg+xml,${encoded}`;
}

export function renderAgentArtCss(dir = ASSETS_DIR) {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.svg'))
    .sort((a, b) => a.localeCompare(b));
  if (!files.includes('agent.svg')) {
    throw new Error(`Missing generic fallback tile: ${path.join(dir, 'agent.svg')}`);
  }
  const lines = [
    '/* Generated from src/assets/agents/*.svg by src/assets/agents/generate.mjs. Do not edit by hand. */',
    '/* Built-in harness tiles for Classic and any host without pack art.',
    '   Specificity stays at (0,1,0) so a theme pack\'s :root[data-theme-preset="..."] [data-agent]',
    '   rules (0,3,0) always win regardless of stylesheet order. */',
  ];
  const fallback = svgToDataUri(readFileSync(path.join(dir, 'agent.svg'), 'utf8'));
  lines.push(`[data-agent] { --theme-agent-avatar: url("${fallback}"); }`);
  for (const file of files) {
    if (file === 'agent.svg') continue;
    const key = file.slice(0, -'.svg'.length);
    const uri = svgToDataUri(readFileSync(path.join(dir, file), 'utf8'));
    lines.push(`[data-agent='${key}'] { --theme-agent-avatar: url("${uri}"); }`);
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const css = renderAgentArtCss(ASSETS_DIR);
  writeFileSync(OUTPUT_PATH, css, 'utf8');
  console.log(`Wrote ${path.relative(process.cwd(), OUTPUT_PATH)} (${Buffer.byteLength(css)} bytes)`);
}
