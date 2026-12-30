import React, { useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Highlighter,
  Loader2,
  Lock,
  Minus,
  Palette,
  Plus,
  Shield,
  Sliders,
  Trash2,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import {
  type AmbientSound,
  type ContentWidth,
  type FontFamily,
  type ReaderSettings,
} from '../types/reader';
import { generateId } from '../utils/id';
import { resolveEffectiveTheme } from '../utils/customTheme';
import { ThemeCustomizerPanel } from './ThemeCustomizerPanel';
import { listAvailableVoices, type TtsVoiceOption } from '../utils/ttsService';
import { exportFullLocalBackup, importFullLocalBackup } from '../utils/backupService';
import { getReadingStatsSummary, type ReadingStatsSummary } from '../utils/readingStats';

interface SettingsModalProps {
  open: boolean;
  settings: ReaderSettings;
  docCount: number;
  totalBytes: number;
  privateUnlocked: boolean;
  onChange: (next: ReaderSettings) => void;
  onOpenAllNotes: () => void;
  onTogglePrivateShelf: () => void;
  onResetPrivatePin: () => void;
  onDataRestored: () => void;
  onClose: () => void;
}

function formatTotalSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  docCount,
  totalBytes,
  privateUnlocked,
  onChange,
  onOpenAllNotes,
  onTogglePrivateShelf,
  onResetPrivatePin,
  onDataRestored,
  onClose,
}) => {
  const [tab, setTab] = useState<'theme' | 'reading' | 'data'>('theme');
  const [showAdvancedReading, setShowAdvancedReading] = useState(false);
  const [ruleFind, setRuleFind] = useState('');
  const [ruleReplace, setRuleReplace] = useState('');
  const [voices, setVoices] = useState<TtsVoiceOption[]>([]);
  const [stats, setStats] = useState<ReadingStatsSummary>(() => getReadingStatsSummary());
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    if (open) {
      listAvailableVoices().then(setVoices).catch(() => {});
      setStats(getReadingStatsSummary());
    }
  }, [open]);

  if (!open) return null;

  const update = (patch: Partial<ReaderSettings>) => onChange({ ...settings, ...patch });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden safe-bottom"
        style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-400/35" />
        </div>

        {/* Header */}
        <div
          className="px-5 py-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: t.border }}
        >
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5" style={{ color: t.accent }} />
            <h2 className="font-bold text-base">设置</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-500/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Clean Category Tabs */}
        <div className="px-5 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl" style={{ backgroundColor: t.bg }}>
            {[
              { id: 'theme' as const, label: '主题', icon: Palette },
              { id: 'reading' as const, label: '阅读', icon: BookOpen },
              { id: 'data' as const, label: '数据', icon: Shield },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className="py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-3 space-y-4">
          {tab === 'theme' && (
            <>
              <ThemeCustomizerPanel settings={settings} onChange={onChange} />

              {/* Brightness & Warm Blue-Light Filter */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: t.border }}>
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
              {/* Font Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: t.muted }}>正文字号</span>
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

              {/* Font Family */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'sans', label: '无衬线' },
                    { id: 'serif', label: '宋体' },
                    { id: 'mono', label: '等宽字体' },
                  ] as { id: FontFamily; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => update({ fontFamily: f.id })}
                    className="py-2 rounded-xl border text-xs font-medium"
                    style={{
                      borderColor: settings.fontFamily === f.id ? t.accent : t.border,
                      backgroundColor:
                        settings.fontFamily === f.id ? `${t.accent}16` : 'transparent',
                      color: settings.fontFamily === f.id ? t.accent : t.text,
                    }}
                  >
                    {f.label}
                  </button>
                ))}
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

              {/* Flip Mode */}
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
                      backgroundColor: settings.txtMode === m.id ? `${t.accent}16` : 'transparent',
                      color: settings.txtMode === m.id ? t.accent : t.text,
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Ambient Sound */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium" style={{ color: t.muted }}>
                  氛围白噪音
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
                      className="py-1.5 rounded-xl border text-xs font-medium"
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

              {/* Core Switches */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: '防息屏',
                    active: settings.keepScreenOn,
                    onClick: () => update({ keepScreenOn: !settings.keepScreenOn }),
                  },
                  {
                    label: '一键净排',
                    active: settings.cleanTextFormat,
                    onClick: () => update({ cleanTextFormat: !settings.cleanTextFormat }),
                  },
                  {
                    label: 'PDF 反色',
                    active: Boolean(settings.pdfInvertDark),
                    onClick: () => update({ pdfInvertDark: !settings.pdfInvertDark }),
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    onClick={item.onClick}
                    className="py-2 px-2 rounded-xl border text-xs font-medium flex flex-col items-center gap-0.5"
                    style={{
                      borderColor: item.active ? t.accent : t.border,
                      backgroundColor: item.active ? `${t.accent}14` : t.bg,
                      color: item.active ? t.accent : t.text,
                    }}
                  >
                    <span>{item.label}</span>
                    <span className="text-[10px] opacity-75">{item.active ? '已开' : '已关'}</span>
                  </button>
                ))}
              </div>

              {/* Voice TTS */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: t.muted }}>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>默认听书音色</span>
                </div>
                <select
                  value={settings.ttsVoiceName || ''}
                  onChange={(e) => update({ ttsVoiceName: e.target.value || undefined })}
                  className="w-full px-3 py-2 text-xs rounded-xl border focus:outline-none"
                  style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
                >
                  <option value="">自动选择最佳音色</option>
                  {voices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>

              {/* Collapsible Advanced Controls & Reading Stats */}
              <div className="rounded-xl border overflow-hidden" style={{ borderColor: t.border }}>
                <button
                  type="button"
                  onClick={() => setShowAdvancedReading((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium"
                  style={{ backgroundColor: t.bg, color: t.text }}
                >
                  <span>更多细节调节与阅读统计</span>
                  {showAdvancedReading ? (
                    <ChevronUp className="w-4 h-4 opacity-60" />
                  ) : (
                    <ChevronDown className="w-4 h-4 opacity-60" />
                  )}
                </button>

                {showAdvancedReading && (
                  <div className="p-3.5 space-y-4 border-t" style={{ borderColor: t.border }}>
                    {/* Reading Stats Summary */}
                    <div
                      className="p-3 rounded-xl border grid grid-cols-3 gap-2 text-center"
                      style={{ backgroundColor: t.bg, borderColor: t.border }}
                    >
                      <div>
                        <div className="text-base font-bold font-mono" style={{ color: t.accent }}>
                          {stats.todayMinutes}
                        </div>
                        <div className="text-[10px]" style={{ color: t.muted }}>
                          今日(分)
                        </div>
                      </div>
                      <div>
                        <div className="text-base font-bold font-mono">{stats.weekMinutes}</div>
                        <div className="text-[10px]" style={{ color: t.muted }}>
                          近 7 天(分)
                        </div>
                      </div>
                      <div>
                        <div className="text-base font-bold font-mono text-amber-500">
                          {stats.streakDays}
                        </div>
                        <div className="text-[10px]" style={{ color: t.muted }}>
                          连续打卡(天)
                        </div>
                      </div>
                    </div>

                    {/* Letter & Paragraph Spacing */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span style={{ color: t.muted }}>字间距</span>
                          <span className="font-mono">
                            {(settings.letterSpacing ?? 0.4).toFixed(1)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2.5}
                          step={0.2}
                          value={settings.letterSpacing ?? 0.4}
                          onChange={(e) => update({ letterSpacing: Number(e.target.value) })}
                          className="w-full accent-violet-600"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span style={{ color: t.muted }}>段间距</span>
                          <span className="font-mono">{settings.paragraphSpacing ?? 16}px</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={28}
                          step={2}
                          value={settings.paragraphSpacing ?? 16}
                          onChange={(e) => update({ paragraphSpacing: Number(e.target.value) })}
                          className="w-full accent-violet-600"
                        />
                      </div>
                    </div>

                    {/* Font Weight & Tablet Width */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="text-[11px]" style={{ color: t.muted }}>
                          字重
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { v: 400, label: '常规' },
                              { v: 500, label: '适中' },
                              { v: 600, label: '加粗' },
                            ] as const
                          ).map((w) => (
                            <button
                              key={w.v}
                              onClick={() => update({ fontWeight: w.v })}
                              className="py-1 rounded-lg border text-[11px]"
                              style={{
                                borderColor: (settings.fontWeight ?? 400) === w.v ? t.accent : t.border,
                                backgroundColor:
                                  (settings.fontWeight ?? 400) === w.v ? `${t.accent}16` : 'transparent',
                                color: (settings.fontWeight ?? 400) === w.v ? t.accent : t.text,
                              }}
                            >
                              {w.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px]" style={{ color: t.muted }}>
                          平板栏宽
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'narrow', label: '窄' },
                              { id: 'medium', label: '中' },
                              { id: 'wide', label: '宽' },
                            ] as { id: ContentWidth; label: string }[]
                          ).map((cw) => (
                            <button
                              key={cw.id}
                              onClick={() => update({ maxWidth: cw.id })}
                              className="py-1 rounded-lg border text-[11px]"
                              style={{
                                borderColor:
                                  (settings.maxWidth ?? 'medium') === cw.id ? t.accent : t.border,
                                backgroundColor:
                                  (settings.maxWidth ?? 'medium') === cw.id
                                    ? `${t.accent}16`
                                    : 'transparent',
                                color: (settings.maxWidth ?? 'medium') === cw.id ? t.accent : t.text,
                              }}
                            >
                              {cw.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Alignment & Indent */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() =>
                          update({ textAlign: settings.textAlign === 'left' ? 'justify' : 'left' })
                        }
                        className="py-1.5 px-2.5 rounded-lg border text-[11px] flex items-center justify-between"
                        style={{ borderColor: t.border, backgroundColor: t.bg }}
                      >
                        <span>对齐</span>
                        <span style={{ color: t.accent }}>
                          {settings.textAlign === 'left' ? '左对齐' : '两端对齐'}
                        </span>
                      </button>
                      <button
                        onClick={() => update({ firstLineIndent: !(settings.firstLineIndent ?? true) })}
                        className="py-1.5 px-2.5 rounded-lg border text-[11px] flex items-center justify-between"
                        style={{ borderColor: t.border, backgroundColor: t.bg }}
                      >
                        <span>首行缩进</span>
                        <span style={{ color: t.accent }}>
                          {(settings.firstLineIndent ?? true) ? '开' : '关'}
                        </span>
                      </button>
                    </div>

                    {/* PDF Scale & View */}
                    <div className="space-y-2 pt-2 border-t" style={{ borderColor: t.border }}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span style={{ color: t.muted }}>PDF 默认视图与缩放</span>
                        <span className="font-mono">{Math.round(settings.pdfScale * 100)}%</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'continuous' as const, label: '连续滚动' },
                          { id: 'single' as const, label: '单页翻页' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            onClick={() => update({ pdfViewMode: m.id })}
                            className="py-1.5 rounded-lg border text-[11px]"
                            style={{
                              borderColor: settings.pdfViewMode === m.id ? t.accent : t.border,
                              backgroundColor:
                                settings.pdfViewMode === m.id ? `${t.accent}16` : 'transparent',
                              color: settings.pdfViewMode === m.id ? t.accent : t.text,
                            }}
                          >
                            {m.label}
                          </button>
                        ))}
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

                    {/* Custom Ad-Word Blocking & Text Replacement Rules */}
                    <div className="space-y-2 pt-2 border-t" style={{ borderColor: t.border }}>
                      <div className="text-[11px] font-medium" style={{ color: t.muted }}>
                        广告词屏蔽 / 替换规则（阅读与听书生效）
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={ruleFind}
                          onChange={(e) => setRuleFind(e.target.value)}
                          placeholder="屏蔽/查找词（如：笔趣阁）"
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] rounded-lg border focus:outline-none"
                          style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
                        />
                        <input
                          type="text"
                          value={ruleReplace}
                          onChange={(e) => setRuleReplace(e.target.value)}
                          placeholder="替换为（留空即屏蔽）"
                          className="w-28 px-2.5 py-1.5 text-[11px] rounded-lg border focus:outline-none"
                          style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
                        />
                        <button
                          type="button"
                          disabled={!ruleFind.trim()}
                          onClick={() => {
                            const f = ruleFind.trim();
                            if (!f) return;
                            const nextRules = [
                              {
                                id: generateId(),
                                find: f,
                                replace: ruleReplace,
                                enabled: true,
                              },
                              ...(settings.textReplaceRules ?? []),
                            ];
                            update({ textReplaceRules: nextRules });
                            setRuleFind('');
                            setRuleReplace('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 disabled:opacity-40"
                          style={{
                            backgroundColor: t.accent,
                            color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                          }}
                        >
                          添加
                        </button>
                      </div>
                      {(settings.textReplaceRules ?? []).length > 0 && (
                        <div className="space-y-1 max-h-28 overflow-y-auto no-scrollbar">
                          {(settings.textReplaceRules ?? []).map((rule) => (
                            <div
                              key={rule.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px]"
                              style={{ backgroundColor: t.bg, borderColor: t.border }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  update({
                                    textReplaceRules: (settings.textReplaceRules ?? []).map((r) =>
                                      r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                                    ),
                                  })
                                }
                                className={`flex-1 min-w-0 text-left truncate ${
                                  rule.enabled ? '' : 'opacity-45 line-through'
                                }`}
                              >
                                「{rule.find}」→ {rule.replace ? `「${rule.replace}」` : '屏蔽'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  update({
                                    textReplaceRules: (settings.textReplaceRules ?? []).filter(
                                      (r) => r.id !== rule.id
                                    ),
                                  })
                                }
                                className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                                title="删除规则"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'data' && (
            <>
              <div className="space-y-2.5">
                <button
                  onClick={() => {
                    onClose();
                    onOpenAllNotes();
                  }}
                  className="w-full p-3.5 rounded-xl border flex items-center justify-between text-left hover:opacity-90"
                  style={{ borderColor: t.border, backgroundColor: t.bg }}
                >
                  <div className="flex items-center gap-3">
                    <Highlighter className="w-4 h-4 text-amber-500" />
                    <div>
                      <div className="text-xs font-semibold">全部笔记与书签</div>
                      <div className="text-[11px] mt-0.5" style={{ color: t.muted }}>
                        检索与回看全书架的高亮批注和书签
                      </div>
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onClose();
                    onTogglePrivateShelf();
                  }}
                  className="w-full p-3.5 rounded-xl border flex items-center justify-between text-left hover:opacity-90"
                  style={{ borderColor: t.border, backgroundColor: t.bg }}
                >
                  <div className="flex items-center gap-3">
                    {privateUnlocked ? (
                      <Unlock className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Lock className="w-4 h-4" style={{ color: t.accent }} />
                    )}
                    <div>
                      <div className="text-xs font-semibold">
                        {privateUnlocked ? '退出私密书架' : '私密书架（PIN 加密）'}
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: t.muted }}>
                        {settings.privatePin ? '已启用数字密码保护' : '首次点击可设置 4 位密码'}
                      </div>
                    </div>
                  </div>
                </button>

                {settings.privatePin && (
                  <button
                    onClick={() => {
                      if (window.confirm('确定清除私密书架密码吗？下次进入需重新设置。')) {
                        onResetPrivatePin();
                      }
                    }}
                    className="w-full py-2 rounded-xl border text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                    style={{ borderColor: t.border }}
                  >
                    清除私密书架密码
                  </button>
                )}
              </div>

              <div
                className="p-3.5 rounded-xl border text-xs space-y-2.5"
                style={{ borderColor: t.border, backgroundColor: t.bg }}
              >
                <div className="space-y-0.5" style={{ color: t.muted }}>
                  <div className="font-semibold" style={{ color: t.text }}>
                    整机本地备份与恢复
                  </div>
                  <div>
                    当前 {docCount} 本离线文档 · 共 {formatTotalSize(totalBytes)}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={backupBusy !== null}
                    onClick={async () => {
                      setBackupBusy('export');
                      setBackupMsg(null);
                      try {
                        const res = await exportFullLocalBackup(settings);
                        setBackupMsg({
                          type: 'ok',
                          text: `${res.locationHint}（${res.docCount} 本书，${res.noteCount} 条笔记）`,
                        });
                      } catch (e) {
                        setBackupMsg({
                          type: 'err',
                          text: e instanceof Error ? e.message : '导出备份失败',
                        });
                      } finally {
                        setBackupBusy(null);
                      }
                    }}
                    className="py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    style={{
                      backgroundColor: t.accent,
                      color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                    }}
                  >
                    {backupBusy === 'export' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>导出整机备份</span>
                  </button>

                  <button
                    disabled={backupBusy !== null}
                    onClick={() => backupFileInputRef.current?.click()}
                    className="py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    style={{ borderColor: t.border }}
                  >
                    {backupBusy === 'import' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArchiveRestore className="w-3.5 h-3.5" />
                    )}
                    <span>从备份包恢复</span>
                  </button>

                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".zip,.lingdu-backup.zip,application/zip"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setBackupBusy('import');
                      setBackupMsg(null);
                      try {
                        const res = await importFullLocalBackup(file, (restoredSettings) => {
                          onChange({ ...settings, ...restoredSettings });
                        });
                        onDataRestored();
                        setBackupMsg({
                          type: 'ok',
                          text: `恢复完成：${res.restoredDocs} 本书、${res.restoredNotes} 条笔记、${res.restoredDrafts} 份草稿`,
                        });
                      } catch (err) {
                        setBackupMsg({
                          type: 'err',
                          text: err instanceof Error ? err.message : '恢复备份失败',
                        });
                      } finally {
                        setBackupBusy(null);
                      }
                    }}
                  />
                </div>

                {backupMsg && (
                  <div
                    className={`p-2.5 rounded-lg text-[11px] flex items-start gap-1.5 ${
                      backupMsg.type === 'ok'
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {backupMsg.type === 'ok' && (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{backupMsg.text}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
