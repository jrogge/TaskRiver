// The app's only settings, changed from the tray menu: notifications on/off and launch at login.
import type { AppData, Settings } from './types';

export function setSettings(data: AppData, change: Partial<Settings>): AppData {
  const next = { ...data.settings, ...change };
  if (next.notifications === data.settings.notifications && next.launchAtLogin === data.settings.launchAtLogin) return data;
  return { ...data, settings: next };
}
