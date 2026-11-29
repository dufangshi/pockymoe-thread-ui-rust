/** @vitest-environment jsdom */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import { SettingsDialog } from './SettingsDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  setLocale('en', false);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const sections = [
  { id: 'harnesses', label: 'Harness', content: <p>Harness body</p> },
  { id: 'preferences', label: 'Preferences', content: <p>Preferences body</p> },
];

it('keeps an owner-held section when the dialog remounts elsewhere', () => {
  let move: () => void = () => {};
  function Owner() {
    const [section, setSection] = useState<string | undefined>();
    const [where, setWhere] = useState<'sheet' | 'bar'>('sheet');
    move = () => setWhere('bar');
    const dialog = <SettingsDialog open sections={sections} initialId="harnesses" section={section} onSectionChange={setSection} />;
    return where === 'sheet' ? <section>{dialog}</section> : <header>{dialog}</header>;
  }
  act(() => root.render(<Owner />));
  const tab = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(item => item.textContent === 'Preferences')!;
  act(() => tab().click());
  expect(document.body.textContent).toContain('Preferences body');
  act(() => move());
  expect(tab().getAttribute('aria-selected')).toBe('true');
  expect(document.body.textContent).toContain('Preferences body');
});

it.each(['session', 'advanced'])('renders the first panel for an obsolete link: %s', initialId => {
  act(() => root.render(<SettingsDialog open sections={sections} initialId={initialId} />));
  expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Harness');
  expect(document.querySelector('[role="tabpanel"]')?.textContent).toContain('Harness body');
});

it('renders a rich description node and custom empty body when provided', () => {
  act(() => root.render(
    <SettingsDialog
      open
      sections={[]}
      title="Device settings · Mac"
      description={<span data-testid="state-mark">Online</span>}
      body={<p data-testid="empty-body">No device yet</p>}
      dialogClassName="device-settings-dialog"
      overlayClassName="device-settings-overlay"
    />,
  ));
  expect(document.querySelector('[data-testid="state-mark"]')?.textContent).toBe('Online');
  expect(document.querySelector('[data-testid="empty-body"]')?.textContent).toBe('No device yet');
  expect(document.querySelector('.device-settings-dialog')).not.toBeNull();
  expect(document.querySelector('.device-settings-overlay')).not.toBeNull();
});
