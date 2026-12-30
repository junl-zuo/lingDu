import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  DEFAULT_READER_SETTINGS,
  isDarkTheme,
  type ReaderSettings,
  type ReadingTheme,
} from '../types/reader';

const SETTINGS_KEY = 'lingdu_settings_v1';

export async function loadReaderSettings(): Promise<ReaderSettings> {
  try {
    let raw: string | null = null;
    if (Capacitor.isNativePlatform()) {
      const res = await Preferences.get({ key: SETTINGS_KEY });
      raw = res.value;
    } else {
      raw = localStorage.getItem(SETTINGS_KEY);
    }
    if (raw) {
      return { ...DEFAULT_READER_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_READER_SETTINGS;
}

export async function saveReaderSettings(settings: ReaderSettings): Promise<void> {
  const serialized = JSON.stringify(settings);
  try {
    if (Capacitor.isNativePlatform()) {
      await Preferences.set({ key: SETTINGS_KEY, value: serialized });
    } else {
      localStorage.setItem(SETTINGS_KEY, serialized);
    }
  } catch {
    // ignore storage errors
  }
  await syncStatusBarTheme(settings.theme);
}

export async function syncStatusBarTheme(theme: ReadingTheme): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({
      style: isDarkTheme(theme) ? Style.Dark : Style.Light,
    });
  } catch {
    // ignore on platforms without status bar plugin
  }
}
