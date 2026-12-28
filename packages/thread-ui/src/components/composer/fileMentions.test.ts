import { describe, expect, it } from 'vitest';
import { remarkWorkspacePaths } from '../workspacePathLinks';
import { insertMention, matchedNameRanges, mentionAt, stillMatching } from './fileMentions';

const at = (text: string) => mentionAt(text.replace('|', ''), text.indexOf('|'));
const insert = (text: string, path: string) => {
  const caret = text.indexOf('|');
  const plain = text.replace('|', '');
  const next = insertMention(plain, caret, mentionAt(plain, caret)!, path);
  return `${next.prompt.slice(0, next.caret)}|${next.prompt.slice(next.caret)}`;
};

describe('mentionAt', () => {
  it('starts at the beginning of a word, also right after Chinese text', () => {
    expect(at('@|')).toEqual({ start: 0, query: '' });
    expect(at('look at @src/ca|')).toEqual({ start: 8, query: 'src/ca' });
    expect(at('看看@购物车|')).toEqual({ start: 2, query: '购物车' });
    expect(at('（@ca|rt）')).toEqual({ start: 1, query: 'ca' });
  });

  it('is not an address, a scoped package, or a mention that has ended', () => {
    expect(at('me@host|')).toBeNull();
    expect(at('node_modules/@types|')).toBeNull();
    expect(at('@cart done|')).toBeNull();
    expect(at('@cart　完|')).toBeNull();
    expect(at('no mention|')).toBeNull();
    expect(at(`@${'x'.repeat(300)}|`)).toBeNull();
  });
});

describe('insertMention', () => {
  it('writes the plain relative path and leaves the caret after a space', () => {
    expect(insert('fix @ca| now', 'src/cart.js')).toBe('fix src/cart.js |now');
    expect(insert('看看@ca|', 'src/cart.js')).toBe('看看 src/cart.js |');
    expect(insert('@|', 'package.json')).toBe('./package.json |');
  });

  it('replaces the rest of a mention the caret stands in', () => {
    expect(insert('see @ca|rt.js, please', 'src/cart.js')).toBe('see src/cart.js |, please');
  });

  it('quotes a path the transcript could not read as one word', () => {
    expect(insert('open @no|', 'docs/my notes.md')).toBe('open `docs/my notes.md` |');
  });

  it('uses what the transcript links', () => {
    expect(remarkWorkspacePaths).toBeTypeOf('function');
    const links: string[] = [];
    for (const path of ['src/cart.js', './package.json']) {
      const tree = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: `see ${path} now` }] }] };
      (remarkWorkspacePaths as unknown as () => (tree: unknown) => void)()(tree);
      links.push(JSON.stringify(tree).match(/workspace-auto:[^"]+/)?.[0] ?? '');
    }
    expect(links.every(Boolean)).toBe(true);
  });
});

describe('results while the device answers', () => {
  it('keeps the ones that still fit, the best first', () => {
    const files = ['package.json', 'docs/cat.md', 'src/cart.js', 'notes.md'].map(path => ({ path }));
    expect(stillMatching(files, 'ca').map(file => file.path)).toEqual(['docs/cat.md', 'src/cart.js', 'package.json']);
    expect(stillMatching(files, 'CART').map(file => file.path)).toEqual(['src/cart.js']);
    expect(stillMatching(files, 'src/').map(file => file.path)).toEqual(['src/cart.js']);
  });

  it('marks the typed letters in the name', () => {
    expect(matchedNameRanges('shoppingCart.tsx', 'cart')).toEqual([{ start: 8, end: 12 }]);
    expect(matchedNameRanges('package.json', 'ca')).toEqual([{ start: 2, end: 3 }, { start: 4, end: 5 }]);
    expect(matchedNameRanges('cart.js', 'src/ca')).toEqual([{ start: 0, end: 2 }]);
    expect(matchedNameRanges('cart.js', 'src')).toEqual([]);
  });
});
