// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { expect, it } from 'vitest';

const allowed = new Map([
  ['request-animations.css', ['request-spin', 'request-pulse']],
  ['base.css', ['history-lift']],
  ['timeline-shell.css', ['thread-loading-rotate', 'thread-loading-pulse', 'thread-opening-bar-sweep', 'thread-opening-skeleton-pulse']],
  ['layout-workspace.css', ['thread-graph-download-sweep']],
  ['matter-workbench.css', ['workbench-picker-spin']],
]);
it('reserves other infinite CSS animations for request/loading indicators', () => {
  const root = fileURLToPath(new URL('./styles/', import.meta.url));
  const unexpected: string[] = [];
  for (const file of readdirSync(root).filter(file => file.endsWith('.css'))) {
    const source = readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/animate-(?:ping|bounce|spin|pulse)/.test(source)) unexpected.push(`${file}: unsupported perpetual utility`);
    for (const match of source.matchAll(/animation(?:-[\w-]+)?\s*:\s*([^;{}]*\binfinite\b[^;{}]*)/gi)) {
      if (!allowed.get(file)?.includes(match[1]!.trim().split(/\s+/)[0]!)) unexpected.push(`${file}: ${match[0]}`);
    }
  }
  expect(unexpected).toEqual([]);
});

it('plays long-lived status motion from the compositor, in counted frames', () => {
  const source = readFileSync(fileURLToPath(new URL('./styles/status-motion.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const names = ['turn', 'breathe', 'flip', 'blink'];
  const keyframes = [...source.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
  expect(keyframes.map(match => match[1])).toEqual(names.map(name => `status-${name}`));
  for (const [, name, body] of keyframes) {
    const properties = new Set([...body!.matchAll(/([\w-]+)\s*:/g)].map(match => match[1]));
    properties.delete('animation-timing-function');
    // Anything else (a shadow, a colour, a size) is repainted on the main thread for every frame.
    expect([...properties].filter(property => property !== 'transform' && property !== 'opacity'), name).toEqual([]);
  }
  // Every moving interval counts its frames; an eased or linear one draws at the display's rate.
  expect(source).not.toMatch(/\b(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier)\b/);
  expect(source).toMatch(/--status-motion-turn: status-turn 1\.8s infinite;/);
  for (const name of names.slice(1)) expect(source).toMatch(new RegExp(`--status-motion-${name}: status-${name} [\\d.]+s steps\\(\\d+\\) infinite`));
  for (const gate of [/:root\[data-pockymoe-rendering='paused'\] \{([^}]*)\}/, /prefers-reduced-motion: reduce\) \{\s*:root \{([^}]*)\}/]) {
    for (const name of names) expect(gate.exec(source)?.[1]).toContain(`--status-motion-${name}: none;`);
  }
});

it('ships every sheet listed in styles.css through an injected import', () => {
  // tsup injects only the CSS that modules import; a sheet listed in styles.css alone never reaches the bundle.
  const src = fileURLToPath(new URL('./', import.meta.url));
  const listed = [...readFileSync(path.join(src, 'styles.css'), 'utf8').matchAll(/@import\s+['"]\.\/(styles\/[\w-]+\.css)['"]/g)].map(match => match[1]!);
  const modules: string[] = [];
  const walk = (dir: string) => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) walk(path.join(dir, entry.name));
    else if (/\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)) modules.push(readFileSync(path.join(dir, entry.name), 'utf8'));
  } };
  walk(src);
  const imported = new Set(modules.flatMap(source => [...source.matchAll(/import\s+['"][./]*\/?(?:styles\/)?([\w-]+\.css)['"]/g)].map(match => `styles/${match[1]}`)));
  // Sheets a host imports by path are published through package.json instead.
  const exported = readFileSync(path.join(src, '../package.json'), 'utf8');
  expect(listed.filter(sheet => !imported.has(sheet) && !exported.includes(`./src/${sheet}`))).toEqual([]);
});

it('keeps request animation classes in the reviewed request-only files', () => {
  const root = fileURLToPath(new URL('./', import.meta.url));
  const uses: string[] = [];
  const walk = (dir: string) => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.tsx$/.test(file) && !/\.test\./.test(file) && /request-(?:spin|pulse)/.test(readFileSync(file, 'utf8'))) uses.push(path.relative(root, file).split(path.sep).join('/'));
  } };
  walk(root);
  expect(uses.sort()).toEqual(["components/ThreadGraphWorkspacePanelLazy.tsx", "components/composer/ComposerContextControl.tsx", "components/composer/ComposerGoalsPanel.tsx", "components/composer/ComposerPendingQueue.tsx", "components/composer/ComposerSettingsToolbar.tsx", "components/composer/modelPicker/ComposerModelPicker.tsx", "components/graph-chat/ForkTurnButton.tsx", "components/graph-workspace/WorkspaceFileMenu.tsx", "components/graph-workspace/explorer/WorkspaceExplorerPanel.tsx", "components/graph-workspace/explorer/WorkspaceExplorerRow.tsx", "components/threadMap/ThreadMap.tsx", "components/timeline/PeerWorkGroup.tsx", "components/timeline/TurnNotificationButton.tsx"]);
});
