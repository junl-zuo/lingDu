import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Filesystem } from '@capacitor/filesystem';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { addDocumentFromBlob } from '../db/database';
import { isDarkTheme, THEME_STYLES, type BookDocument, type ReadingTheme } from '../types/reader';

function base64ToBlob(base64: string, mimeType = 'application/octet-stream'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function extractFileNameFromUri(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    const cleaned = decoded.split('?')[0].split('#')[0];
    const parts = cleaned.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || `外部文档-${Date.now()}.txt`;
  } catch {
    return `外部文档-${Date.now()}.txt`;
  }
}

/**
 * Import a document opened via Android ACTION_VIEW (content:// / file://)
 * or iOS "Open In 灵读" (file://).
 */
export async function importNativeUri(uri: string): Promise<BookDocument | null> {
  if (!uri || (!uri.startsWith('file://') && !uri.startsWith('content://'))) {
    return null;
  }
  try {
    const result = await Filesystem.readFile({ path: uri });
    const fileName = extractFileNameFromUri(uri);
    let blob: Blob;
    if (typeof result.data === 'string') {
      blob = base64ToBlob(result.data);
    } else {
      blob = result.data;
    }
    return await addDocumentFromBlob({
      fileName,
      blob,
      source: 'local',
    });
  } catch (err) {
    console.error('读取系统打开文件失败:', uri, err);
    return null;
  }
}

export async function hideNativeSplash(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // ignore
  }
}

export async function applyNativeStatusBar(theme: ReadingTheme): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const t = THEME_STYLES[theme];
    await StatusBar.setStyle({
      style: isDarkTheme(theme) ? Style.Dark : Style.Light,
    });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: t.surface });
    }
  } catch {
    // ignore
  }
}

/**
 * Register Android hardware back button & system "Open With 灵读" listeners.
 */
export function registerNativeAppListeners(handlers: {
  onBackButton: () => boolean; // return true if handled internally
  onOpenExternalDoc: (doc: BookDocument) => void;
}): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let disposed = false;
  const cleanups: Array<() => void> = [];

  CapApp.addListener('backButton', () => {
    const handled = handlers.onBackButton();
    if (!handled) {
      CapApp.exitApp();
    }
  }).then((handle) => {
    if (disposed) handle.remove();
    else cleanups.push(() => handle.remove());
  });

  CapApp.addListener('appUrlOpen', async (event) => {
    if (!event.url) return;
    const doc = await importNativeUri(event.url);
    if (doc && !disposed) {
      handlers.onOpenExternalDoc(doc);
    }
  }).then((handle) => {
    if (disposed) handle.remove();
    else cleanups.push(() => handle.remove());
  });

  // Also check cold-start launch URL (when app was launched from Files/WeChat)
  CapApp.getLaunchUrl()
    .then(async (launch) => {
      if (launch?.url && !disposed) {
        const doc = await importNativeUri(launch.url);
        if (doc && !disposed) {
          handlers.onOpenExternalDoc(doc);
        }
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    cleanups.forEach((fn) => fn());
  };
}
