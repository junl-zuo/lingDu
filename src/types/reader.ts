export type DocFormat = 'txt' | 'md' | 'pdf' | 'docx' | 'xlsx' | 'vsbook' | 'epub' | 'pptx' | 'html';

export type DocSource = 'local' | 'wifi' | 'url' | 'sample';

export interface BookDocument {
  id: string;
  title: string;
  fileName: string;
  format: DocFormat;
  size: number;
  source: DocSource;
  sourceUrl?: string;
  data: Blob;
  addedAt: number;
  lastOpenedAt: number;
  /** 0 - 100 percentage */
  progress: number;
  /** Format-specific position state (page number, chapter index, scrollTop, sheet name) */
  position?: {
    page?: number;
    chapterIndex?: number;
    scrollTop?: number;
    sheetName?: string;
    totalPages?: number;
  };
  tags?: string[];
  favorite?: boolean;
  /** Optional extracted cover image (e.g. from EPUB) */
  coverDataUrl?: string;
  /** User folder / shelf group */
  folder?: string;
  /** Whether hidden inside PIN-protected private shelf */
  isPrivate?: boolean;
}

export interface Bookmark {
  id: string;
  docId: string;
  title: string;
  excerpt: string;
  location: {
    page?: number;
    chapterIndex?: number;
    scrollRatio?: number;
    sheetName?: string;
  };
  createdAt: number;
}

export type HighlightColor = 'amber' | 'emerald' | 'sky' | 'rose';

export interface Highlight {
  id: string;
  docId: string;
  text: string;
  note: string;
  color: HighlightColor;
  location: {
    page?: number;
    chapterIndex?: number;
    scrollRatio?: number;
  };
  createdAt: number;
}

export type ReadingTheme =
  | 'light'
  | 'sepia'
  | 'green'
  | 'rose'
  | 'dark'
  | 'obsidian'
  | 'forest'
  | 'amber';

export type PaperTexture = 'none' | 'paper' | 'linen' | 'grid';

export type ReadingBackgroundScene =
  | 'none'
  | 'ink-mountain'
  | 'parchment-scroll'
  | 'sakura-mist'
  | 'bamboo-breeze'
  | 'aurora-night'
  | 'warm-lamp'
  | 'custom-image';

export interface TextReplaceRule {
  id: string;
  find: string;
  replace: string;
  enabled: boolean;
}

export interface CustomThemePreset {
  id: string;
  name: string;
  baseTheme: ReadingTheme;
  bgColor?: string;
  textColor?: string;
  accentColor?: string;
  backgroundScene: ReadingBackgroundScene;
  customBgImage?: string;
  bgBlur: number;
  bgMaskOpacity: number;
  paperTexture: PaperTexture;
  fontFamily: FontFamily;
}

export type ContentWidth = 'narrow' | 'medium' | 'wide';

export type AmbientSound = 'off' | 'rain' | 'wind' | 'stream';

export function isDarkTheme(theme: ReadingTheme): boolean {
  return theme === 'dark' || theme === 'obsidian' || theme === 'forest' || theme === 'amber';
}

export type FontFamily = 'sans' | 'serif' | 'mono';

export type TxtReadingMode = 'scroll' | 'paginated';

/** Strictly isolated top-level spaces: Standard Reader vs LingBi Creator Workspace */
export type AppWorkspace = 'standard' | 'creator';

export interface VoiceDraft {
  id: string;
  bookId?: string;
  bookName: string;
  chapterTitle: string;
  paragraphs: string[];
  createdAt: number;
  updatedAt: number;
  syncedAt?: number;
}

export interface ReaderSettings {
  workspace: AppWorkspace;
  theme: ReadingTheme;
  fontSize: number; // 13 - 26
  lineHeight: number; // 1.4 - 2.2
  fontFamily: FontFamily;
  fontWeight: 400 | 500 | 600;
  letterSpacing: number; // 0 - 2.5 px
  paragraphSpacing: number; // 8 - 28 px
  firstLineIndent: boolean;
  textAlign: 'justify' | 'left';
  maxWidth: ContentWidth;
  paperTexture: PaperTexture;
  warmFilter: number; // 0 - 40 (%)
  ambientSound: AmbientSound;
  paddingX: number; // 16 - 48
  txtMode: TxtReadingMode;
  pdfScale: number; // 0.6 - 2.5
  pdfViewMode: 'continuous' | 'single';
  /** Invert white PDF pages to pure dark mode in dark themes */
  pdfInvertDark?: boolean;
  /** Crop outer white margins on PDF pages for larger mobile reading area */
  pdfCropMargins?: boolean;
  /** Screen dimmer brightness: 0.35 - 1.0 */
  brightness: number;
  /** Keep screen awake while reading / listening */
  keepScreenOn: boolean;
  /** One-click clean formatting for TXT / LingBi books (fix quotes, strip blank/ad lines) */
  cleanTextFormat: boolean;
  /** Optional 4-digit PIN for private shelf */
  privatePin?: string;
  /** Preferred TTS voice name */
  ttsVoiceName?: string;
  /** Artistic scene or custom wallpaper background */
  backgroundScene?: ReadingBackgroundScene;
  /** Compressed local DataURL of user's custom reading wallpaper */
  customBgImage?: string;
  /** Blur radius (0 - 16 px) for custom wallpaper */
  customBgBlur?: number;
  /** Contrast veil opacity (0.15 - 0.88) over custom wallpaper */
  customBgOpacity?: number;
  /** Optional personalized color overrides */
  customBgColor?: string;
  customTextColor?: string;
  customAccentColor?: string;
  /** User-saved personalized theme presets */
  savedThemes?: CustomThemePreset[];
  /** Currently active saved theme ID (if any) */
  activeSavedThemeId?: string;
  /** User-defined ad-word blocking & text replacement rules (applied to reading & TTS) */
  textReplaceRules?: TextReplaceRule[];
}

export interface TocItem {
  id: string;
  title: string;
  level: number;
  page?: number;
  chapterIndex?: number;
  anchorId?: string;
}

export interface SearchMatch {
  id: string;
  label: string;
  snippet: string;
  page?: number;
  chapterIndex?: number;
  anchorId?: string;
  sheetName?: string;
  rowIndex?: number;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  workspace: 'standard',
  theme: 'light',
  fontSize: 17,
  lineHeight: 1.8,
  fontFamily: 'sans',
  fontWeight: 400,
  letterSpacing: 0.4,
  paragraphSpacing: 16,
  firstLineIndent: true,
  textAlign: 'justify',
  maxWidth: 'medium',
  paperTexture: 'none',
  warmFilter: 0,
  ambientSound: 'off',
  paddingX: 24,
  txtMode: 'scroll',
  pdfScale: 1.2,
  pdfViewMode: 'continuous',
  pdfInvertDark: false,
  pdfCropMargins: false,
  brightness: 1.0,
  keepScreenOn: true,
  cleanTextFormat: false,
  backgroundScene: 'none',
  customBgBlur: 2,
  customBgOpacity: 0.42,
  savedThemes: [],
  textReplaceRules: [],
};

export const MAX_WIDTH_PX: Record<ContentWidth, string> = {
  narrow: '620px',
  medium: '760px',
  wide: '960px',
};

export const THEME_STYLES: Record<
  ReadingTheme,
  {
    name: string;
    bg: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    accent: string;
    swatch: string;
  }
> = {
  light: {
    name: '灵读流光',
    bg: '#f7f7f9',
    surface: '#ffffff',
    text: '#1c1b22',
    muted: '#7c7a89',
    border: '#eceaf2',
    accent: '#6c5ce7',
    swatch: '#f7f7f9',
  },
  sepia: {
    name: '羊皮暖纸',
    bg: '#f4ecd8',
    surface: '#fbf6e9',
    text: '#3b2f20',
    muted: '#7c6a52',
    border: '#e3d5b8',
    accent: '#b45309',
    swatch: '#f4ecd8',
  },
  green: {
    name: '青瓷护眼',
    bg: '#e9f2ec',
    surface: '#f4faf6',
    text: '#1b3326',
    muted: '#4e705c',
    border: '#cbe0d2',
    accent: '#1f7a58',
    swatch: '#e9f2ec',
  },
  rose: {
    name: '晨雾淡樱',
    bg: '#f8eff2',
    surface: '#fff9fb',
    text: '#362129',
    muted: '#82616e',
    border: '#ebd8df',
    accent: '#c2496b',
    swatch: '#f8eff2',
  },
  dark: {
    name: '灵读幻夜',
    bg: '#0f0d1b',
    surface: '#181529',
    text: '#e9e6f7',
    muted: '#9b94b8',
    border: '#2d2846',
    accent: '#38e8ff',
    swatch: '#0f0d1b',
  },
  obsidian: {
    name: '星夜黑曜',
    bg: '#0a0c10',
    surface: '#14171f',
    text: '#e2e6f0',
    muted: '#8790a6',
    border: '#252a36',
    accent: '#8b83ff',
    swatch: '#0a0c10',
  },
  forest: {
    name: '墨林深绿',
    bg: '#101a15',
    surface: '#17251e',
    text: '#dcebe2',
    muted: '#7ea18e',
    border: '#253a2f',
    accent: '#34c78d',
    swatch: '#101a15',
  },
  amber: {
    name: '暖夜琥珀',
    bg: '#1a1510',
    surface: '#241d16',
    text: '#ede2d5',
    muted: '#a38f78',
    border: '#382d22',
    accent: '#e09145',
    swatch: '#1a1510',
  },
};
