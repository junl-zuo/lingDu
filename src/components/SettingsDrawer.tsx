import React, { useState } from 'react';
import { BookOpen, Minus, Palette, Plus, X } from 'lucide-react';
import {
  type AmbientSound,
  type DocFormat,
  type FontFamily,
  type ReaderSettings,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';
import { ThemeCustomizerPanel } from './ThemeCustomizerPanel';

interface SettingsDrawerProps {
  open: boolean;
  format: DocFormat;
  settings: ReaderSettings;
  autoScrollActive?: boolean;
  onToggleAutoScroll?: () => void;
  onChange: (next: ReaderSettings) => void;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  format,
  settings,
  autoScrollActive = false,
  onToggleAutoScroll,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<'theme' | 'reading'>('theme');

  if (!open) return null;

  const t = resolveEffectiveTheme(settings);
  const update = (patch: Partial<ReaderSettings>) => onChange({ ...settings, ...patch });
  const isTextFormat =
    format === 'txt' ||
    format === 'md' ||
    format === 'docx' ||
    format === 'vsbook' ||
    format === 'epub' ||
    format === 'pptx' ||
    format === 'html';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden safe-bottom"
        style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-400/40" />
        </div>

        {/* Header + Compact 2-Tab Switcher */}
        <div className="px-5 pt-2.5 pb-3 border-b space-y-2.5 shrink-0" style={{ borderColor: t.border }}>
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base">阅读设置</h3>
            <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-500/10">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ backgroundColor: t.bg }}>
            {[
              { id: 'theme' as const, label: '主题背景', icon: Palette },
              { id: 'reading' as const, label: '文字与阅读', icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                  style={{
                    backgroundColor: active ? t.surface : 'transparent',
                    color: active ? t.accent : t.muted,
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-4">
          {tab === 'theme' && (
            <>
              <ThemeCustomizerPanel settings={settings} onChange={onChange} compact />

              <div className="grid grid-cols-2 gap-3 pt-2 border-t" style={{ borderColor: t.border }}>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: t.muted }}>亮度</span>
                    <span className="font-mono">{Math.round((settings.brightness ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={settings.brightness ?? 1}
                    onChange={(e) => update({ brightness: Number(e.target.value) })}
                    className="w-full accent-violet-600"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: t.muted }}>暖色护眼</span>
                    <span className="font-mono">{settings.warmFilter ?? 0}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={5}
                    value={settings.warmFilter ?? 0}
                    onChange={(e) => update({ warmFilter: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'reading' && (
            <>
              {isTextFormat && (
                <>
                  {/* Font Size */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: t.muted }}>字号大小</span>
                      <span className="font-mono font-semibold">{settings.fontSize}px</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => update({ fontSize: Math.max(13, settings.fontSize - 1) })}
                        className="p-2 rounded-xl border hover:opacity-80"
                        style={{ borderColor: t.border }}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="range"
                        min={13}
                        max={26}
                        value={settings.fontSize}
                        onChange={(e) => update({ fontSize: Number(e.target.value) })}
                        className="flex-1 accent-violet-600"
                      />
                      <button
                        onClick={() => update({ fontSize: Math.min(26, settings.fontSize + 1) })}
                        className="p-2 rounded-xl border hover:opacity-80"
                        style={{ borderColor: t.border }}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Line Height & Padding */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: t.muted }}>行距</span>
                        <span className="font-mono">{settings.lineHeight.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={1.4}
                        max={2.2}
                        step={0.1}
                        value={settings.lineHeight}
                        onChange={(e) => update({ lineHeight: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: t.muted }}>页边距</span>
                        <span className="font-mono">{settings.paddingX}px</span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={48}
                        step={4}
                        value={settings.paddingX}
                        onChange={(e) => update({ paddingX: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </div>
                  </div>

                  {/* Font Family */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'sans', label: '无衬线' },
                        { id: 'serif', label: '宋体' },
                        { id: 'mono', label: '等宽' },
                      ] as { id: FontFamily; label: string }[]
                    ).map((f) => (
                      <button
                        key={f.id}
                        onClick={() => update({ fontFamily: f.id })}
                        className="py-2 rounded-xl border text-xs font-medium transition-colors"
                        style={{
                          borderColor: settings.fontFamily === f.id ? t.accent : t.border,
                          backgroundColor:
                            settings.fontFamily === f.id ? `${t.accent}18` : 'transparent',
                          color: settings.fontFamily === f.id ? t.accent : t.text,
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Chapter Mode */}
              {(format === 'txt' || format === 'vsbook' || format === 'epub') && (
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'scroll' as const, label: '上下连续滚动' },
                    { id: 'paginated' as const, label: '按章分页翻阅' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => update({ txtMode: m.id })}
                      className="py-2 rounded-xl border text-xs font-medium"
                      style={{
                        borderColor: settings.txtMode === m.id ? t.accent : t.border,
                        backgroundColor: settings.txtMode === m.id ? `${t.accent}18` : 'transparent',
                        color: settings.txtMode === m.id ? t.accent : t.text,
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}

              {/* PDF Mode */}
              {format === 'pdf' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'continuous' as const, label: 'PDF 连续滚动' },
                      { id: 'single' as const, label: 'PDF 单页翻页' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        onClick={() => update({ pdfViewMode: m.id })}
                        className="py-2 rounded-xl border text-xs font-medium"
                        style={{
                          borderColor: settings.pdfViewMode === m.id ? t.accent : t.border,
                          backgroundColor:
                            settings.pdfViewMode === m.id ? `${t.accent}18` : 'transparent',
                          color: settings.pdfViewMode === m.id ? t.accent : t.text,
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: t.muted }}>缩放比例</span>
                      <span className="font-mono font-semibold">
                        {Math.round(settings.pdfScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={2.4}
                      step={0.1}
                      value={settings.pdfScale}
                      onChange={(e) => update({ pdfScale: Number(e.target.value) })}
                      className="w-full accent-violet-600"
                    />
                  </div>
                </div>
              )}

              {/* Ambient Sound */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium" style={{ color: t.muted }}>
                  白噪音
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'off', label: '关闭' },
                      { id: 'rain', label: '细雨' },
                      { id: 'wind', label: '松风' },
                      { id: 'stream', label: '溪流' },
                    ] as { id: AmbientSound; label: string }[]
                  ).map((s) => (
                    <button
                      key={s.id}
                      onClick={() => update({ ambientSound: s.id })}
                      className="py-1.5 rounded-lg border text-xs font-medium"
                      style={{
                        borderColor: (settings.ambientSound ?? 'off') === s.id ? t.accent : t.border,
                        backgroundColor:
                          (settings.ambientSound ?? 'off') === s.id ? `${t.accent}16` : 'transparent',
                        color: (settings.ambientSound ?? 'off') === s.id ? t.accent : t.text,
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Compact Feature Toggles */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {onToggleAutoScroll && format !== 'xlsx' && (
                  <button
                    onClick={() => {
                      onToggleAutoScroll();
                      onClose();
                    }}
                    className="py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-between"
                    style={{
                      borderColor: autoScrollActive ? t.accent : t.border,
                      backgroundColor: autoScrollActive ? `${t.accent}14` : 'transparent',
                      color: autoScrollActive ? t.accent : t.text,
                    }}
                  >
                    <span>自动滚屏</span>
                    <span>{autoScrollActive ? '运行中' : '开启'}</span>
                  </button>
                )}

                <button
                  onClick={() => update({ keepScreenOn: !settings.keepScreenOn })}
                  className="py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-between"
                  style={{
                    borderColor: settings.keepScreenOn ? t.accent : t.border,
                    backgroundColor: settings.keepScreenOn ? `${t.accent}14` : 'transparent',
                    color: settings.keepScreenOn ? t.accent : t.text,
                  }}
                >
                  <span>防息屏</span>
                  <span>{settings.keepScreenOn ? '开' : '关'}</span>
                </button>

                {(format === 'txt' || format === 'vsbook') && (
                  <button
                    onClick={() => update({ cleanTextFormat: !settings.cleanTextFormat })}
                    className="py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-between"
                    style={{
                      borderColor: settings.cleanTextFormat ? t.accent : t.border,
                      backgroundColor: settings.cleanTextFormat ? `${t.accent}14` : 'transparent',
                      color: settings.cleanTextFormat ? t.accent : t.text,
                    }}
                  >
                    <span>一键净排</span>
                    <span>{settings.cleanTextFormat ? '开' : '关'}</span>
                  </button>
                )}

                {format === 'pdf' && (
                  <>
                    <button
                      onClick={() => update({ pdfCropMargins: !settings.pdfCropMargins })}
                      className="py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-between"
                      style={{
                        borderColor: settings.pdfCropMargins ? t.accent : t.border,
                        backgroundColor: settings.pdfCropMargins ? `${t.accent}14` : 'transparent',
                        color: settings.pdfCropMargins ? t.accent : t.text,
                      }}
                    >
                      <span>去白边放大</span>
                      <span>{settings.pdfCropMargins ? '开' : '关'}</span>
                    </button>
                    <button
                      onClick={() => update({ pdfInvertDark: !settings.pdfInvertDark })}
                      className="py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-between"
                      style={{
                        borderColor: settings.pdfInvertDark ? t.accent : t.border,
                        backgroundColor: settings.pdfInvertDark ? `${t.accent}14` : 'transparent',
                        color: settings.pdfInvertDark ? t.accent : t.text,
                      }}
                    >
                      <span>夜间反色</span>
                      <span>{settings.pdfInvertDark ? '开' : '关'}</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
