// What only the desktop build can do: OS notifications, the tray menu's two settings, and launch
// at login. In a plain browser (development) a stand-in logs notifications to the console.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import type { OutgoingMessage, Settings } from '../core';

export type TraySetting = keyof Settings;

export interface Desktop {
  notify(message: OutgoingMessage): Promise<void>;
  /** Called when the user ticks or unticks a setting in the tray menu. */
  onTrayToggle(handler: (setting: TraySetting) => void): void;
  /** Shows the settings in the tray menu and turns launch at login on or off to match. */
  applySettings(settings: Settings): Promise<void>;
}

export function createDesktop(): Desktop {
  return '__TAURI_INTERNALS__' in window ? tauriDesktop() : browserDesktop();
}

function tauriDesktop(): Desktop {
  let permission: Promise<boolean> | null = null;
  const allowed = () =>
    (permission ??= (async () => (await isPermissionGranted()) || (await requestPermission()) === 'granted')());

  return {
    async notify(message) {
      if (await allowed()) sendNotification({ title: message.title, body: message.body });
    },
    onTrayToggle(handler) {
      void listen<string>('tray-toggle', (event) => {
        if (event.payload === 'notifications' || event.payload === 'launchAtLogin') handler(event.payload);
      });
    },
    async applySettings(settings) {
      await invoke('sync_tray', { notifications: settings.notifications, launchAtLogin: settings.launchAtLogin });
      // A development run would register its throwaway binary, so only real builds touch autostart.
      if (import.meta.env.PROD && (await isEnabled()) !== settings.launchAtLogin) {
        await (settings.launchAtLogin ? enable() : disable());
      }
    },
  };
}

function browserDesktop(): Desktop {
  return {
    async notify(message) {
      console.info('[notification]', message.title, '—', message.body);
    },
    onTrayToggle() {},
    async applySettings() {},
  };
}
