import {
  THEME_STYLES,
  type ReaderSettings,
  type ReadingBackgroundScene,
  type ReadingTheme,
} from '../types/reader';

export interface EffectiveThemePalette {
  name: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  swatch: string;
  isCustomized: boolean;
}

export interface BackgroundSceneMeta {
  id: ReadingBackgroundScene;
  name: string;
  subtitle: string;
  recommendedTheme: ReadingTheme;
  previewGradient: string;
  previewAccent: string;
}

export const BACKGROUND_SCENES: BackgroundSceneMeta[] = [
  {
    id: 'none',
    name: '纯净纸张',
    subtitle: '极简专注',
    recommendedTheme: 'light',
    previewGradient: 'linear-gradient(135deg, #f7f7f9 0%, #eceaf2 100%)',
    previewAccent: '#6c5ce7',
  },
  {
    id: 'ink-mountain',
    name: '水墨远山',
    subtitle: '宣纸意境',
    recommendedTheme: 'sepia',
    previewGradient: 'linear-gradient(160deg, #f7f2e7 0%, #ece3d0 60%, #d8ccb8 100%)',
    previewAccent: '#8c4a32',
  },
  {
    id: 'parchment-scroll',
    name: '古卷羊皮',
    subtitle: '典藏边框',
    recommendedTheme: 'sepia',
    previewGradient: 'radial-gradient(circle at 50% 45%, #faf3e0 0%, #eadbb9 72%, #d8c296 100%)',
    previewAccent: '#9a5b13',
  },
  {
    id: 'sakura-mist',
    name: '晚樱浮影',
    subtitle: '柔雾花瓣',
    recommendedTheme: 'rose',
    previewGradient: 'linear-gradient(155deg, #fff6f8 0%, #fae6ec 55%, #f2d5df 100%)',
    previewAccent: '#c2496b',
  },
  {
    id: 'bamboo-breeze',
    name: '竹影清风',
    subtitle: '青瓷护眼',
    recommendedTheme: 'green',
    previewGradient: 'linear-gradient(155deg, #eef7f1 0%, #dcece2 60%, #c8e0d1 100%)',
    previewAccent: '#1f7a58',
  },
  {
    id: 'aurora-night',
    name: '极光星夜',
    subtitle: '暗夜星空',
    recommendedTheme: 'dark',
    previewGradient: 'linear-gradient(155deg, #0d1024 0%, #171538 50%, #112438 100%)',
    previewAccent: '#38e8ff',
  },
  {
    id: 'warm-lamp',
    name: '深夜书灯',
    subtitle: '暖光夜读',
    recommendedTheme: 'amber',
    previewGradient: 'radial-gradient(circle at 50% 25%, #34271b 0%, #1e1711 58%, #130f0b 100%)',
    previewAccent: '#e09145',
  },
];

/** Resolve active reading palette including user's personalized color overrides */
export function resolveEffectiveTheme(settings: ReaderSettings): EffectiveThemePalette {
  const base = THEME_STYLES[settings.theme] ?? THEME_STYLES.light;
  const bg = settings.customBgColor?.trim() || base.bg;
  const text = settings.customTextColor?.trim() || base.text;
  const accent = settings.customAccentColor?.trim() || base.accent;
  const isCustomized = Boolean(
    settings.customBgColor ||
      settings.customTextColor ||
      settings.customAccentColor ||
      (settings.backgroundScene && settings.backgroundScene !== 'none')
  );

  return {
    ...base,
    bg,
    text,
    accent,
    isCustomized,
  };
}

/**
 * Compress a user-selected image file into a lightweight JPEG DataURL
 * (max 1200px, ~60-150KB) so it loads instantly offline and persists in settings/backup.
 */
export async function compressWallpaperImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('不支持的图片格式'));
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('无法初始化画布'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
