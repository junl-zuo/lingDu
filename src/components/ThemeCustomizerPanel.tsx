import React, { useRef, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  isDarkTheme,
  THEME_STYLES,
  type CustomThemePreset,
  type PaperTexture,
  type ReaderSettings,
  type ReadingTheme,
} from '../types/reader';
import {
  BACKGROUND_SCENES,
  compressWallpaperImage,
  resolveEffectiveTheme,
} from '../utils/customTheme';
import { generateId } from '../utils/id';
import { ReaderBackgroundLayer } from './ReaderBackgroundLayer';

interface ThemeCustomizerPanelProps {
  settings: ReaderSettings;
  onChange: (next: ReaderSettings) => void;
  /** Compact layout for in-reader bottom drawer */
  compact?: boolean;
}

export const ThemeCustomizerPanel: React.FC<ThemeCustomizerPanelProps> = ({
  settings,
  onChange,
  compact = false,
}) => {
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const t = resolveEffectiveTheme(settings);
  const scene = settings.backgroundScene ?? 'none';
  const savedThemes = settings.savedThemes ?? [];

  const update = (patch: Partial<ReaderSettings>) => onChange({ ...settings, ...patch });

  const handleSelectBaseTheme = (key: ReadingTheme) => {
    update({
      theme: key,
      customBgColor: undefined,
      customTextColor: undefined,
      customAccentColor: undefined,
      activeSavedThemeId: undefined,
    });
  };

  const handleSelectScene = (sceneId: (typeof BACKGROUND_SCENES)[number]['id']) => {
    const meta = BACKGROUND_SCENES.find((s) => s.id === sceneId);
    const patch: Partial<ReaderSettings> = {
      backgroundScene: sceneId,
      activeSavedThemeId: undefined,
    };
    if (meta && sceneId !== 'none') {
      const recDark = isDarkTheme(meta.recommendedTheme);
      const curDark = isDarkTheme(settings.theme);
      if (recDark !== curDark || (!settings.customBgColor && settings.theme !== meta.recommendedTheme)) {
        patch.theme = meta.recommendedTheme;
        patch.customBgColor = undefined;
        patch.customTextColor = undefined;
        patch.customAccentColor = undefined;
      }
    }
    update(patch);
  };

  const handleWallpaperSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    setUploadError(null);
    try {
      const dataUrl = await compressWallpaperImage(file);
      update({
        backgroundScene: 'custom-image',
        customBgImage: dataUrl,
        customBgBlur: settings.customBgBlur ?? 2,
        customBgOpacity: settings.customBgOpacity ?? 0.42,
        activeSavedThemeId: undefined,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '壁纸处理失败');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSavePreset = () => {
    const trimmed = saveName.trim() || `我的主题 ${savedThemes.length + 1}`;
    const preset: CustomThemePreset = {
      id: generateId(),
      name: trimmed,
      baseTheme: settings.theme,
      bgColor: settings.customBgColor,
      textColor: settings.customTextColor,
      accentColor: settings.customAccentColor,
      backgroundScene: scene,
      customBgImage: scene === 'custom-image' ? settings.customBgImage : undefined,
      bgBlur: settings.customBgBlur ?? 2,
      bgMaskOpacity: settings.customBgOpacity ?? 0.42,
      paperTexture: settings.paperTexture ?? 'none',
      fontFamily: settings.fontFamily ?? 'sans',
    };
    const nextList = [preset, ...savedThemes].slice(0, 12);
    update({
      savedThemes: nextList,
      activeSavedThemeId: preset.id,
    });
    setSaveName('');
    setSaveToast(`已保存「${trimmed}」`);
    window.setTimeout(() => setSaveToast(null), 2000);
  };

  const handleApplySaved = (preset: CustomThemePreset) => {
    update({
      theme: preset.baseTheme,
      customBgColor: preset.bgColor,
      customTextColor: preset.textColor,
      customAccentColor: preset.accentColor,
      backgroundScene: preset.backgroundScene,
      customBgImage: preset.customBgImage ?? settings.customBgImage,
      customBgBlur: preset.bgBlur,
      customBgOpacity: preset.bgMaskOpacity,
      paperTexture: preset.paperTexture,
      fontFamily: preset.fontFamily,
      activeSavedThemeId: preset.id,
    });
  };

  const handleDeleteSaved = (id: string) => {
    update({
      savedThemes: savedThemes.filter((p) => p.id !== id),
      activeSavedThemeId: settings.activeSavedThemeId === id ? undefined : settings.activeSavedThemeId,
    });
  };

  const hasCustomColors = Boolean(
    settings.customBgColor || settings.customTextColor || settings.customAccentColor
  );

  return (
    <div className="space-y-3.5">
      {/* 1. Saved Personal Themes (only when non-empty) */}
      {savedThemes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium flex items-center gap-1" style={{ color: t.muted }}>
            <BookmarkCheck className="w-3.5 h-3.5" style={{ color: t.accent }} />
            <span>我的专属主题</span>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {savedThemes.map((preset) => {
              const active = settings.activeSavedThemeId === preset.id;
              const baseBg = preset.bgColor || THEME_STYLES[preset.baseTheme].bg;
              const baseText = preset.textColor || THEME_STYLES[preset.baseTheme].text;
              const baseAccent = preset.accentColor || THEME_STYLES[preset.baseTheme].accent;
              return (
                <div
                  key={preset.id}
                  onClick={() => handleApplySaved(preset)}
                  className="relative shrink-0 w-24 rounded-xl border-2 p-2 cursor-pointer overflow-hidden transition-all active:scale-95"
                  style={{
                    borderColor: active ? t.accent : t.border,
                    backgroundColor: baseBg,
                    color: baseText,
                  }}
                >
                  {preset.backgroundScene === 'custom-image' && preset.customBgImage && (
                    <>
                      <img
                        src={preset.customBgImage}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover opacity-55"
                      />
                      <div
                        className="absolute inset-0"
                        style={{ backgroundColor: baseBg, opacity: preset.bgMaskOpacity * 0.7 }}
                      />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSaved(preset.id);
                    }}
                    className="absolute top-1 right-1 z-20 w-4 h-4 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-rose-500"
                    title="删除此主题"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                  <div className="relative z-10 space-y-1">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: baseAccent }}
                    />
                    <div className="text-[11px] font-semibold truncate">{preset.name}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Artistic Scenes + Custom Album Wallpaper */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium flex items-center gap-1" style={{ color: t.muted }}>
          <Sparkles className="w-3.5 h-3.5" style={{ color: t.accent }} />
          <span>意境背景 & 相册壁纸</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleWallpaperSelected}
        />

        <div className="grid grid-cols-4 gap-2">
          {BACKGROUND_SCENES.map((item) => {
            const active = scene === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectScene(item.id)}
                className="relative flex flex-col items-center gap-1 p-1.5 rounded-xl border-2 transition-all active:scale-95 overflow-hidden"
                style={{
                  borderColor: active ? t.accent : t.border,
                  backgroundColor: t.bg,
                }}
              >
                <span
                  className="w-full h-8 rounded-lg border relative overflow-hidden flex items-end justify-end p-1"
                  style={{
                    background: item.previewGradient,
                    borderColor: `${item.previewAccent}35`,
                  }}
                >
                  {active && (
                    <span
                      className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: item.previewAccent }}
                    >
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </span>
                <span className="text-[10.5px] font-medium whitespace-nowrap">{item.name}</span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={uploadingImg}
            onClick={() => fileInputRef.current?.click()}
            className="relative flex flex-col items-center gap-1 p-1.5 rounded-xl border-2 border-dashed transition-all active:scale-95 overflow-hidden"
            style={{
              borderColor: scene === 'custom-image' ? t.accent : t.border,
              backgroundColor: t.bg,
            }}
          >
            <span className="w-full h-8 rounded-lg relative overflow-hidden flex items-center justify-center bg-slate-500/10">
              {settings.customBgImage ? (
                <img
                  src={settings.customBgImage}
                  alt=""
                  className="w-full h-full object-cover opacity-80"
                />
              ) : uploadingImg ? (
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: t.accent }} />
              ) : (
                <ImagePlus className="w-4 h-4" style={{ color: t.accent }} />
              )}
              {scene === 'custom-image' && settings.customBgImage && (
                <span
                  className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center text-white"
                  style={{ backgroundColor: t.accent }}
                >
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </span>
            <span className="text-[10.5px] font-medium whitespace-nowrap">
              {settings.customBgImage ? '换相册图' : '相册壁纸'}
            </span>
          </button>
        </div>

        {uploadError && <p className="text-[11px] text-rose-500">{uploadError}</p>}

        {scene === 'custom-image' && settings.customBgImage && (
          <div
            className="p-2.5 rounded-xl border space-y-2"
            style={{ backgroundColor: t.bg, borderColor: t.border }}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold">壁纸调节</span>
              <button
                type="button"
                onClick={() =>
                  update({
                    backgroundScene: 'none',
                    customBgImage: undefined,
                    activeSavedThemeId: undefined,
                  })
                }
                className="text-rose-500 hover:underline flex items-center gap-0.5"
              >
                <Trash2 className="w-3 h-3" />
                清除壁纸
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: t.muted }}>虚化</span>
                  <span className="font-mono">{settings.customBgBlur ?? 2}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={settings.customBgBlur ?? 2}
                  onChange={(e) =>
                    update({ customBgBlur: Number(e.target.value), activeSavedThemeId: undefined })
                  }
                  className="w-full accent-violet-600"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: t.muted }}>遮罩</span>
                  <span className="font-mono">
                    {Math.round((settings.customBgOpacity ?? 0.42) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.03}
                  value={settings.customBgOpacity ?? 0.42}
                  onChange={(e) =>
                    update({
                      customBgOpacity: Number(e.target.value),
                      activeSavedThemeId: undefined,
                    })
                  }
                  className="w-full accent-violet-600"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. Classic 8 Theme Swatches */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium" style={{ color: t.muted }}>
          护眼配色
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(THEME_STYLES) as ReadingTheme[]).map((key) => {
            const item = THEME_STYLES[key];
            const active = settings.theme === key && !hasCustomColors;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectBaseTheme(key)}
                className="flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl border-2 transition-all active:scale-95"
                style={{
                  borderColor: active ? t.accent : 'transparent',
                  backgroundColor: t.bg,
                }}
              >
                <span
                  className="w-5 h-5 rounded-full border shadow-xs flex items-center justify-center"
                  style={{ backgroundColor: item.swatch, borderColor: item.border }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: item.accent }}
                  />
                </span>
                <span className="text-[10.5px] font-medium whitespace-nowrap">{item.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Collapsible Custom Theme Workshop (Preview / Free Colors / Texture / Save) */}
      <div className="rounded-xl border overflow-hidden" style={{ borderColor: t.border }}>
        <button
          type="button"
          onClick={() => setStudioOpen((v) => !v)}
          className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-medium"
          style={{ backgroundColor: t.bg, color: t.text }}
        >
          <span className="flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" style={{ color: t.accent }} />
            <span>个性化定制（自由调色 · 纹理 · 存为主题）</span>
          </span>
          {studioOpen ? (
            <ChevronUp className="w-4 h-4 opacity-60" />
          ) : (
            <ChevronDown className="w-4 h-4 opacity-60" />
          )}
        </button>

        {studioOpen && (
          <div className="p-3 space-y-3 border-t" style={{ borderColor: t.border }}>
            {/* Live Preview */}
            <div
              className="relative rounded-xl border overflow-hidden"
              style={{ borderColor: t.border, height: compact ? '76px' : '88px' }}
            >
              <ReaderBackgroundLayer settings={settings} compact />
              <div
                className="relative z-10 h-full px-3.5 py-2.5 flex flex-col justify-between"
                style={{
                  color: t.text,
                  fontFamily:
                    settings.fontFamily === 'serif'
                      ? '"Songti SC", "Noto Serif SC", Georgia, serif'
                      : settings.fontFamily === 'mono'
                      ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
                      : undefined,
                }}
              >
                <span className="text-[10px] font-semibold" style={{ color: t.accent }}>
                  实时效果预览
                </span>
                <p className="text-xs leading-relaxed line-clamp-2">
                  　　青灯一盏照古卷，窗外细雨润墨香。文字落在温润的纸面上，心境随之沉静。
                </p>
              </div>
            </div>

            {/* Paper Texture */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium" style={{ color: t.muted }}>
                纸张纹理
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'none', label: '无纹' },
                    { id: 'paper', label: '宣纸' },
                    { id: 'linen', label: '布纹' },
                    { id: 'grid', label: '方格' },
                  ] as { id: PaperTexture; label: string }[]
                ).map((tex) => (
                  <button
                    key={tex.id}
                    type="button"
                    onClick={() => update({ paperTexture: tex.id, activeSavedThemeId: undefined })}
                    className="py-1.5 rounded-lg border text-[11px] font-medium"
                    style={{
                      borderColor: (settings.paperTexture ?? 'none') === tex.id ? t.accent : t.border,
                      backgroundColor:
                        (settings.paperTexture ?? 'none') === tex.id ? `${t.accent}16` : 'transparent',
                      color: (settings.paperTexture ?? 'none') === tex.id ? t.accent : t.text,
                    }}
                  >
                    {tex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Free Color Pickers */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: t.muted }}>自由调色</span>
                {hasCustomColors && (
                  <button
                    type="button"
                    onClick={() =>
                      update({
                        customBgColor: undefined,
                        customTextColor: undefined,
                        customAccentColor: undefined,
                        activeSavedThemeId: undefined,
                      })
                    }
                    className="flex items-center gap-0.5 hover:underline"
                    style={{ color: t.accent }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    恢复默认
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: '背景色',
                    value: t.bg,
                    onPick: (val: string) =>
                      update({ customBgColor: val, activeSavedThemeId: undefined }),
                  },
                  {
                    label: '文字色',
                    value: t.text,
                    onPick: (val: string) =>
                      update({ customTextColor: val, activeSavedThemeId: undefined }),
                  },
                  {
                    label: '强调色',
                    value: t.accent,
                    onPick: (val: string) =>
                      update({ customAccentColor: val, activeSavedThemeId: undefined }),
                  },
                ].map((picker) => (
                  <label
                    key={picker.label}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg border cursor-pointer"
                    style={{ backgroundColor: t.bg, borderColor: t.border }}
                  >
                    <input
                      type="color"
                      value={picker.value}
                      onChange={(e) => picker.onPick(e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer shrink-0 p-0"
                    />
                    <span className="text-[11px] font-medium truncate">{picker.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Save as Personal Theme */}
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="命名并存为我的专属主题"
                maxLength={14}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none"
                style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
              />
              <button
                type="button"
                onClick={handleSavePreset}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 active:scale-95 transition-transform"
                style={{
                  backgroundColor: t.accent,
                  color: isDarkTheme(settings.theme) ? '#0f0d1b' : '#ffffff',
                }}
              >
                保存
              </button>
            </div>
            {saveToast && (
              <div className="text-[11px] font-medium text-emerald-500 text-center">
                {saveToast}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
