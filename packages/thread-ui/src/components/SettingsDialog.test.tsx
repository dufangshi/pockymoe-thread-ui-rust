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

it('focuses the active section tab when opening at a non-first section, leaving only that tab selected', () => {
  act(() => root.render(
    <SettingsDialog
      open
      sections={sections}
      initialId="preferences"
      section="preferences"
      extraContent={<button type="button">Extra control</button>}
    />,
  ));
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const firstTab = tabs.find(item => item.textContent === 'Harness')!;
  const activeTab = tabs.find(item => item.textContent === 'Preferences')!;
  expect(firstTab.getAttribute('aria-selected')).toBe('false');
  expect(firstTab.tabIndex).toBe(-1);
  expect(activeTab.getAttribute('aria-selected')).toBe('true');
  expect(activeTab.tabIndex).toBe(0);
  expect(document.activeElement).toBe(activeTab);
});

it('moves focus to the active section tab when tabs appear after an initial loading body', () => {
  act(() => root.render(
    <SettingsDialog open sections={[]} body={<p>Loading…</p>} initialId="preferences" section="preferences" />,
  ));
  expect(document.querySelector('[role="tab"]')).toBeNull();
  act(() => root.render(
    <SettingsDialog open sections={sections} initialId="preferences" section="preferences" />,
  ));
  const activeTab = document.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!;
  expect(activeTab.textContent).toBe('Preferences');
  expect(document.activeElement).toBe(activeTab);
});

it('draws a heading once per group, and none for a single group', () => {
  const browser = { id: 'browser', label: 'This browser' }, device = { id: 'device', label: 'Device' };
  const [harnesses, preferences] = sections as [typeof sections[0], typeof sections[0]];
  const headings = () => [...document.querySelectorAll('.settings-group-label')].map(item => item.textContent);
  act(() => root.render(<SettingsDialog open initialId="preferences" sections={[
    { ...preferences, group: browser }, { ...harnesses, group: device }, { ...harnesses, id: 'plugins', group: device },
  ]} />));
  expect(headings()).toEqual(['This browser', 'Device']);
  act(() => root.render(<SettingsDialog open initialId="harnesses" sections={[{ ...harnesses, group: device }]} />));
  expect(headings()).toEqual([]);
});
