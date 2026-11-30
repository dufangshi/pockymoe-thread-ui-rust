import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { translate, useI18n } from '../i18n';
import { SettingsPanels, type SettingsSection } from './SettingsPanels';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './graph-ui/Dialog';
import { cn } from './graph-ui/utils';
import { useSheetViewport } from './useSheetViewport';

/** One settings shell for the workbench and pages outside conversations. */
export function SettingsDialog({ sections, themeMode, effectiveTheme, trigger, extraContent, title, description, initialId = 'preferences', section, onSectionChange, panelScroll, body, dialogClassName, overlayClassName, contentProps, ...rootProps }: ComponentProps<typeof Dialog> & {
  sections: SettingsSection[];
  /** The window's title; "Settings" unless the owner names what they act on ("Settings · mac"). */
  title?: string | undefined;
  /** The line under the title; what the window holds where the owner knows better. */
  description?: ReactNode | undefined;
  section?: string | undefined;
  onSectionChange?: ((id: string) => void) | undefined;
  panelScroll?: ComponentProps<typeof SettingsPanels>['scroll'];
  /** Optional content shown in place of tabs (e.g. when a device settings window has no device yet). */
  body?: ReactNode | undefined;
  dialogClassName?: string | undefined;
  overlayClassName?: string | undefined;
  themeMode?: string;
  effectiveTheme?: 'light' | 'dark';
  trigger?: ReactNode;
  extraContent?: ReactNode;
  initialId?: string;
  contentProps?: Omit<ComponentProps<typeof DialogContent>, 'children' | 'className' | 'overlayClassName'> & { 'data-testid'?: string };
}) {
  useI18n();
  // On phones the window is a bottom sheet on the visible part of the page (UI §4).
  const open = rootProps.open !== false;
  const hasTabs = body === undefined && sections.length > 0;
  const sheet = useSheetViewport(open);
  const dialogRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const needsInitialFocusRef = useRef(false);
  if (open && !wasOpenRef.current) {
    needsInitialFocusRef.current = true;
  }
  // When tabs mount asynchronously after the dialog opens (e.g. device settings
  // loading its device list first), move initial focus onto the active tab.
  useEffect(() => {
    wasOpenRef.current = open;
    if (!open) {
      needsInitialFocusRef.current = false;
      dialogRef.current = null;
      return;
    }
    if (!hasTabs || !needsInitialFocusRef.current) return;
    const dialog = dialogRef.current;
    const selectedTab = dialog?.querySelector<HTMLElement>('[role="tablist"] [role="tab"][aria-selected="true"]');
    if (!selectedTab) return;
    needsInitialFocusRef.current = false;
    const active = document.activeElement;
    const closeButton = dialog?.querySelector<HTMLElement>('[data-slot="dialog-close"]');
    if (!active || active === document.body || active === dialog || active === closeButton) {
      selectedTab.focus();
    }
  }, [open, hasTabs]);

  return <Dialog {...rootProps}>
    {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
    <DialogContent
      {...contentProps}
      onOpenAutoFocus={(event) => {
        contentProps?.onOpenAutoFocus?.(event);
        if (event.defaultPrevented) {
          needsInitialFocusRef.current = false;
          return;
        }
        const dialog = event.currentTarget as HTMLElement | null;
        dialogRef.current = dialog;
        const selectedTab = dialog?.querySelector<HTMLElement>('[role="tablist"] [role="tab"][aria-selected="true"]');
        if (selectedTab) {
          needsInitialFocusRef.current = false;
          event.preventDefault();
          selectedTab.focus();
        }
      }}
      style={{ ...sheet, ...contentProps?.style }} data-theme-effective={effectiveTheme} data-theme-mode={themeMode}
      className={cn('thread-graph-settings-dialog thread-graph-dialog matter-settings-dialog', dialogClassName)}
      overlayClassName={cn('matter-settings-overlay', overlayClassName)}>
      <DialogHeader>
        <DialogTitle>{title ?? translate('files.settings')}</DialogTitle>
        <DialogDescription>{description ?? translate('files.yourWorkspaceConnectedDeviceAndPersonalPreferences')}</DialogDescription>
      </DialogHeader>
      {extraContent}
      {body !== undefined ? body : <SettingsPanels sections={sections} initialId={initialId} selected={section} onSelect={onSectionChange} scroll={panelScroll} />}
    </DialogContent>
  </Dialog>;
}
