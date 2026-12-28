/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmAsync } from '../menu/confirmAsync';
import { Terminal, type ILink } from 'xterm';
import {
  activateTerminalLink,
  findTextPaths,
  findTextUrls,
  terminalPathCandidates,
  terminalPathProvider,
  terminalUrlProvider,
  TerminalFolders,
} from './terminalLinks';

vi.mock('../menu/confirmAsync', () => ({ confirmAsync: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

describe('terminal links', () => {
  it.each(['file:///tmp/private', 'javascript:alert(1)', 'pockymoe://devices', 'mailto:a@example.com', 'not a URL'])('keeps %s blocked', async uri => {
    vi.mocked(confirmAsync).mockClear();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await activateTerminalLink(new MouseEvent('click'), uri);
    expect(confirmAsync).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it.each(['http://example.com/terminal', 'https://example.com/terminal'])('opens the confirmed URL directly: %s', async uri => {
    vi.mocked(confirmAsync).mockResolvedValue(true);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await activateTerminalLink(new MouseEvent('click'), uri);
    expect(open).toHaveBeenCalledExactlyOnceWith(uri, '_blank', 'noopener,noreferrer');
  });

  it('does not open a cancelled link', async () => {
    vi.mocked(confirmAsync).mockResolvedValue(false);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await activateTerminalLink(new MouseEvent('click'), 'https://example.com/terminal');
    expect(open).not.toHaveBeenCalled();
  });
});

describe('URLs in plain output', () => {
  it('leaves out the punctuation around them', () => {
    const urls = (text: string) => findTextUrls(text).map(link => link.url);
    expect(urls('see https://a.dev/x?b=1. And (http://b.dev/y_(z)), <https://c.dev>')).toEqual(['https://a.dev/x?b=1', 'http://b.dev/y_(z)', 'https://c.dev']);
    expect(urls('打开 http://localhost:5173/，然后')).toEqual(['http://localhost:5173/']);
    expect(urls('file:///etc/passwd javascript:alert(1) example.com')).toEqual([]);
  });

  it('asks through the same confirmation, on a plain click only', async () => {
    vi.mocked(confirmAsync).mockClear().mockResolvedValue(false);
    const terminal = new Terminal({ cols: 20, rows: 5 });
    await new Promise<void>(resolve => terminal.write('go https://example.com/a/long/one', resolve));
    let links: ILink[] | undefined;
    terminalUrlProvider(terminal).provideLinks(2, found => { links = found; });
    expect(links).toHaveLength(1);
    expect(links![0]!.range).toEqual({ start: { x: 4, y: 1 }, end: { x: 13, y: 2 } });
    links![0]!.activate(new MouseEvent('mouseup', { button: 2 }), links![0]!.text);
    expect(confirmAsync).not.toHaveBeenCalled();
    // A drag that selected some of its text ends on the link too.
    const selected = vi.spyOn(terminal, 'hasSelection').mockReturnValue(true);
    links![0]!.activate(new MouseEvent('mouseup'), links![0]!.text);
    expect(confirmAsync).not.toHaveBeenCalled();
    selected.mockReturnValue(false);
    links![0]!.activate(new MouseEvent('mouseup'), links![0]!.text);
    expect(confirmAsync).toHaveBeenCalledWith(expect.objectContaining({ description: 'https://example.com/a/long/one' }));
  });
});

describe('paths in the output', () => {
  const paths = (text: string) => findTextPaths(text).map(({ path, line, start, end }) => [path, line, text.slice(start, end)]);

  it('reads the places compilers, test runners, grep and Python write', () => {
    expect(paths('src/a.ts:12:5 - error')).toEqual([['src/a.ts', 12, 'src/a.ts:12:5']]);
    expect(paths('src/a.ts:12:const x')).toEqual([['src/a.ts', 12, 'src/a.ts:12']]);
    expect(paths('src/a.ts(3,14): error')).toEqual([['src/a.ts', 3, 'src/a.ts(3,14)']]);
    expect(paths('  File "/w/app.py", line 7, in run')).toEqual([['/w/app.py', 7, '/w/app.py", line 7']]);
    expect(paths('at f (/w/src/b.js:9:1)')).toEqual([['/w/src/b.js', 9, '/w/src/b.js:9:1']]);
    expect(paths('./lib/@types/x-y.d.ts#L4')).toEqual([['./lib/@types/x-y.d.ts', 4, './lib/@types/x-y.d.ts#L4']]);
    expect(paths('C:\\w\\a.ts:2')).toEqual([['C:\\w\\a.ts', 2, 'C:\\w\\a.ts:2']]);
  });

  it('takes file names with an extension, and leaves words, numbers, versions and URLs', () => {
    expect(paths('README.md  cart.js')).toEqual([['README.md', undefined, 'README.md'], ['cart.js', undefined, 'cart.js']]);
    expect(paths('Saved docs/notes.md. Took 1.25s, v5.3.0, 3/4 done')).toEqual([['docs/notes.md', undefined, 'docs/notes.md']]);
    expect(paths('https://example.com/src/a.ts:3')).toEqual([]);
    expect(paths('改了 docs/说明.md:2 这个')).toEqual([['docs/说明.md', 2, 'docs/说明.md:2']]);
  });

  it('asks about a bounded number of names in one line', () => {
    expect(findTextPaths(Array.from({ length: 200 }, (_, n) => `f${n}.ts`).join(' '))).toHaveLength(24);
    expect(findTextPaths('a/b '.repeat(2000))).toEqual([]);
  });

  it('looks in the terminal folder first, then the workspace, and never outside', () => {
    expect(terminalPathCandidates('a.ts', '/w', '/w/pkg')).toEqual(['pkg/a.ts', 'a.ts']);
    expect(terminalPathCandidates('../a.ts', '/w', '/w/pkg')).toEqual(['a.ts']);
    expect(terminalPathCandidates('../a.ts', '/w', '/w')).toEqual([]);
    expect(terminalPathCandidates('a.ts', '/w', '/elsewhere')).toEqual(['a.ts']);
    expect(terminalPathCandidates('/w/src/a.ts', '/w', '/w/pkg')).toEqual(['src/a.ts']);
    expect(terminalPathCandidates('/etc/passwd', '/w', '/w')).toEqual([]);
    expect(terminalPathCandidates('b/src/a.ts', '/w', null)).toEqual(['b/src/a.ts', 'src/a.ts']);
  });

  async function setup(files: string[]) {
    const terminal = new Terminal({ cols: 60, rows: 10 });
    const print = (text: string) => new Promise<void>(resolve => terminal.write(text, resolve));
    const resolve = vi.fn(async (path: string) => files.includes(path));
    const open = vi.fn();
    const folders = new TerminalFolders();
    folders.start('/w');
    const provider = terminalPathProvider(terminal, () => ({ root: '/w', resolve, open }), folders);
    const links = (row: number) => new Promise<ILink[] | undefined>(done => provider.provideLinks(row, done));
    return { terminal, print, resolve, open, folders, provider, links };
  }

  it('links only the files that exist, and opens them at the line', async () => {
    const { print, open, links, resolve } = await setup(['src/a.ts']);
    await print('src/a.ts:3 src/gone.ts:4\r\nplain words');
    const found = await links(1);
    expect(found?.map(link => link.text)).toEqual(['src/a.ts:3']);
    expect(found![0]!.range).toEqual({ start: { x: 1, y: 1 }, end: { x: 10, y: 1 } });
    found![0]!.activate(new MouseEvent('mouseup'), '');
    expect(open).toHaveBeenCalledExactlyOnceWith({ path: 'src/a.ts', line: 3 });
    const asked = resolve.mock.calls.length;
    expect(await links(2)).toBeUndefined();
    expect(resolve).toHaveBeenCalledTimes(asked);
  });

  it('reads a name from the folder it was printed in, also after the shell moved on', async () => {
    const { terminal, print, folders, links, open } = await setup(['pkg/a.ts', 'lib/a.ts']);
    await print('$ cd pkg\r\n');
    folders.move(terminal, '/w/pkg');
    await print('a.ts\r\n$ cd ../lib\r\n');
    folders.move(terminal, '/w/lib');
    await print('a.ts\r\n');
    for (const [row, path] of [[2, 'pkg/a.ts'], [4, 'lib/a.ts']] as const) {
      (await links(row))![0]!.activate(new MouseEvent('mouseup'), '');
      expect(open).toHaveBeenLastCalledWith({ path });
    }
    expect(folders.at(0)).toBe('/w');
    expect(folders.at(1)).toBe('/w/pkg');
    expect(folders.at(3)).toBe('/w/lib');
    folders.start('/w/other');
    expect(folders.at(3)).toBe('/w/other');
  });

  it('drops a slow answer for a line the pointer has left', async () => {
    const { print, resolve, provider } = await setup(['a.ts', 'b.ts']);
    await print('a.ts\r\nb.ts');
    let release: (exists: boolean) => void = () => {};
    resolve.mockImplementationOnce(() => new Promise(done => { release = done; }));
    const first = vi.fn();
    provider.provideLinks(1, first);
    await new Promise<void>(done => provider.provideLinks(2, () => done()));
    release(true);
    await new Promise(done => setTimeout(done, 0));
    expect(first).not.toHaveBeenCalled();
  });

  it('tells a tap whether a file stands under it, and then answers at once', async () => {
    const { print, provider } = await setup(['a.ts']);
    await print('a.ts gone.ts words');
    expect(provider.check({ x: 13, y: 0 })).toBeNull();
    await provider.check({ x: 1, y: 0 });
    let answered: ILink[] | undefined;
    provider.provideLinks(1, links => { answered = links; });
    expect(answered).toHaveLength(1);
    // Known not to exist: the tap is an ordinary one.
    expect(provider.check({ x: 6, y: 0 })).toBeNull();
  });
});
