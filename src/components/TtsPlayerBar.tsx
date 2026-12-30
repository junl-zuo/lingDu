import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Headphones,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import { THEME_STYLES, type ReadingTheme } from '../types/reader';
import type { TtsVoiceOption } from '../utils/ttsService';

interface TtsPlayerBarProps {
  visible: boolean;
  loading: boolean;
  playing: boolean;
  currentIndex: number;
  totalChunks: number;
  currentText: string;
  rate: number;
  voiceLabel?: string;
  voices?: TtsVoiceOption[];
  selectedVoiceName?: string;
  sleepRemainingSec: number | null;
  theme: ReadingTheme;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCycleRate: () => void;
  onSelectVoice?: (voiceName: string | undefined) => void;
  onCycleSleepTimer: () => void;
  onClose: () => void;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function cleanVoiceName(name: string): string {
  return name.replace(/Microsoft |Apple |Online \(Natural\) |Google /gi, '').trim();
}

export const TtsPlayerBar: React.FC<TtsPlayerBarProps> = ({
  visible,
  loading,
  playing,
  currentIndex,
  totalChunks,
  currentText,
  rate,
  voiceLabel,
  voices = [],
  selectedVoiceName,
  sleepRemainingSec,
  theme,
  onTogglePlay,
  onPrev,
  onNext,
  onCycleRate,
  onSelectVoice,
  onCycleSleepTimer,
  onClose,
}) => {
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);

  if (!visible) return null;

  const t = THEME_STYLES[theme];
  const pct = totalChunks > 0 ? Math.round(((currentIndex + 1) / totalChunks) * 100) : 0;

  return (
    <div
      data-no-hud-toggle
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-md rounded-3xl border shadow-2xl p-3.5 space-y-2.5 backdrop-blur-md safe-bottom"
      style={{ backgroundColor: `${t.surface}f5`, borderColor: t.border, color: t.text }}
    >
      {/* Expandable Voice Picker Drawer */}
      {voicePickerOpen && onSelectVoice && (
        <div
          className="rounded-2xl border p-2 space-y-1 max-h-44 overflow-y-auto no-scrollbar"
          style={{ backgroundColor: t.bg, borderColor: t.border }}
        >
          <div className="px-2 py-1 flex items-center justify-between text-[11px]" style={{ color: t.muted }}>
            <span className="font-semibold flex items-center gap-1">
              <Volume2 className="w-3 h-3" style={{ color: t.accent }} />
              选择朗读音色
            </span>
            <button onClick={() => setVoicePickerOpen(false)} className="hover:opacity-80">
              收起
            </button>
          </div>
          <button
            onClick={() => {
              onSelectVoice(undefined);
              setVoicePickerOpen(false);
            }}
            className="w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between hover:bg-slate-500/10"
            style={{ color: !selectedVoiceName ? t.accent : t.text }}
          >
            <span>系统自动优选</span>
            {!selectedVoiceName && <Check className="w-3.5 h-3.5" />}
          </button>
          {voices.map((v) => {
            const active = selectedVoiceName === v.name;
            return (
              <button
                key={v.name}
                onClick={() => {
                  onSelectVoice(v.name);
                  setVoicePickerOpen(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-500/10"
                style={{ color: active ? t.accent : t.text }}
              >
                <span className="truncate">{cleanVoiceName(v.name)}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono opacity-60">{v.lang}</span>
                  {active && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Top Row: Status + Current Spoken Text + Close */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Headphones className="w-3.5 h-3.5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium line-clamp-1">
              {loading
                ? '正在准备语音朗读内容...'
                : currentText || '准备就绪，点击播放开始听书'}
            </div>
            <div className="text-[10px] font-mono mt-0.5" style={{ color: t.muted }}>
              {totalChunks > 0 ? `第 ${currentIndex + 1} / ${totalChunks} 段 · ${pct}%` : '语音朗读'}
            </div>
          </div>
        </div>
        <button
          onClick={() => {
            setVoicePickerOpen(false);
            onClose();
          }}
          className="p-1.5 rounded-full hover:bg-slate-500/10 shrink-0"
          aria-label="退出听书"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Progress Bar */}
      <div
        className="h-1 w-full rounded-full overflow-hidden"
        style={{ backgroundColor: `${t.border}90` }}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: t.accent }}
        />
      </div>

      {/* Controls Row */}
      <div className="flex items-center justify-between gap-1.5 pt-0.5">
        <div className="flex items-center gap-1">
          <button
            onClick={onCycleRate}
            className="px-2 py-1.5 rounded-xl border text-[11px] font-mono font-semibold active:scale-95 transition-transform"
            style={{ borderColor: t.border, backgroundColor: t.bg }}
            title="切换语速"
          >
            {rate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>
          {onSelectVoice && voices.length > 0 && (
            <button
              onClick={() => setVoicePickerOpen((v) => !v)}
              className="px-2 py-1.5 rounded-xl border text-[10.5px] font-medium max-w-[84px] flex items-center gap-0.5 active:scale-95 transition-transform"
              style={{
                borderColor: voicePickerOpen ? t.accent : t.border,
                backgroundColor: t.bg,
                color: voicePickerOpen ? t.accent : t.muted,
              }}
              title={voiceLabel || '选择朗读音色'}
            >
              <span className="truncate">{voiceLabel || '音色'}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onPrev}
            disabled={loading || currentIndex <= 0}
            className="w-9 h-9 rounded-full hover:bg-slate-500/10 disabled:opacity-35 flex items-center justify-center active:scale-95 transition-transform"
            title="上一句"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            onClick={onTogglePlay}
            disabled={loading || totalChunks === 0}
            className="w-11 h-11 rounded-full flex items-center justify-center shadow-md active:scale-95 transition-transform disabled:opacity-40"
            style={{
              backgroundColor: t.accent,
              color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
            }}
            title={playing ? '暂停朗读' : '开始朗读'}
          >
            {playing ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={onNext}
            disabled={loading || currentIndex >= totalChunks - 1}
            className="w-9 h-9 rounded-full hover:bg-slate-500/10 disabled:opacity-35 flex items-center justify-center active:scale-95 transition-transform"
            title="下一句"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={onCycleSleepTimer}
          className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1 active:scale-95 transition-transform"
          style={{
            borderColor: sleepRemainingSec !== null ? t.accent : t.border,
            color: sleepRemainingSec !== null ? t.accent : t.muted,
            backgroundColor: t.bg,
          }}
          title="睡眠定时关闭"
        >
          <Timer className="w-3.5 h-3.5" />
          <span className="font-mono">
            {sleepRemainingSec !== null ? formatTimer(sleepRemainingSec) : '定时'}
          </span>
        </button>
      </div>
    </div>
  );
};
