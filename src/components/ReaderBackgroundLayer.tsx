import React from 'react';
import { isDarkTheme, type ReaderSettings } from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface ReaderBackgroundLayerProps {
  settings: ReaderSettings;
  /** Compact mode for mini preview card inside theme customizer */
  compact?: boolean;
}

/**
 * Renders the fixed atmospheric reading backdrop:
 * base color + optional artistic SVG scene or user custom wallpaper (with blur & veil) + paper texture.
 */
export const ReaderBackgroundLayer: React.FC<ReaderBackgroundLayerProps> = ({
  settings,
  compact = false,
}) => {
  const t = resolveEffectiveTheme(settings);
  const dark = isDarkTheme(settings.theme);
  const scene = settings.backgroundScene ?? 'none';
  const blurPx = settings.customBgBlur ?? 2;
  const maskOpacity = settings.customBgOpacity ?? 0.42;
  const textureClass =
    settings.paperTexture && settings.paperTexture !== 'none'
      ? `paper-texture-${settings.paperTexture}`
      : '';

  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden select-none"
      style={{ backgroundColor: t.bg }}
      aria-hidden="true"
    >
      {/* 1. Custom User Wallpaper */}
      {scene === 'custom-image' && settings.customBgImage && (
        <>
          <img
            src={settings.customBgImage}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              filter: blurPx > 0 ? `blur(${compact ? Math.min(blurPx, 4) : blurPx}px)` : undefined,
              transform: blurPx > 0 ? 'scale(1.06)' : undefined,
            }}
          />
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: t.bg,
              opacity: maskOpacity,
            }}
          />
        </>
      )}

      {/* 2. 水墨远山 (Ink-Wash Mountains & Mist) */}
      {scene === 'ink-mountain' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: dark
                ? 'radial-gradient(ellipse at 50% 18%, rgba(110,130,150,0.14) 0%, transparent 65%)'
                : 'radial-gradient(ellipse at 50% 15%, rgba(255,252,245,0.65) 0%, rgba(226,216,198,0.22) 100%)',
            }}
          />
          {/* Subtle red ink seal top-right */}
          {!compact && (
            <div
              className="absolute top-12 right-6 w-7 h-7 rounded-xs border flex items-center justify-center text-[10px] font-book-serif opacity-25"
              style={{
                borderColor: dark ? '#d97757' : '#a8382b',
                color: dark ? '#d97757' : '#a8382b',
              }}
            >
              灵读
            </div>
          )}
          <svg
            viewBox="0 0 800 320"
            preserveAspectRatio="none"
            className="absolute bottom-0 inset-x-0 w-full h-[38%] opacity-35"
          >
            <defs>
              <linearGradient id="ld-ink-far" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={dark ? '#94a3b8' : '#57534e'} stopOpacity="0.32" />
                <stop offset="100%" stopColor={dark ? '#94a3b8' : '#57534e'} stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="ld-ink-near" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={dark ? '#cbd5e1' : '#3f3b36'} stopOpacity="0.42" />
                <stop offset="100%" stopColor={dark ? '#cbd5e1' : '#3f3b36'} stopOpacity="0.06" />
              </linearGradient>
            </defs>
            <path
              d="M0,210 Q140,120 280,185 T560,150 T800,190 L800,320 L0,320 Z"
              fill="url(#ld-ink-far)"
            />
            <path
              d="M0,255 Q190,175 370,230 T710,195 L800,220 L800,320 L0,320 Z"
              fill="url(#ld-ink-near)"
            />
          </svg>
        </>
      )}

      {/* 3. 古卷羊皮 (Classical Parchment Vignette & Double Frame) */}
      {scene === 'parchment-scroll' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: dark
                ? 'radial-gradient(circle at 50% 45%, transparent 45%, rgba(0,0,0,0.45) 100%)'
                : 'radial-gradient(circle at 50% 45%, rgba(255,250,235,0.45) 0%, rgba(180,145,92,0.18) 100%)',
            }}
          />
          <div
            className={`absolute ${compact ? 'inset-2' : 'inset-3 sm:inset-5'} rounded-xl border pointer-events-none`}
            style={{
              borderColor: dark ? 'rgba(218,179,120,0.22)' : 'rgba(138,101,50,0.22)',
            }}
          >
            <div
              className="absolute inset-1 rounded-lg border border-dashed"
              style={{
                borderColor: dark ? 'rgba(218,179,120,0.12)' : 'rgba(138,101,50,0.14)',
              }}
            />
          </div>
        </>
      )}

      {/* 4. 晚樱浮影 (Sakura Mist & Floating Petals) */}
      {scene === 'sakura-mist' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: dark
                ? 'radial-gradient(circle at 85% 15%, rgba(244,114,182,0.14) 0%, transparent 55%), radial-gradient(circle at 15% 88%, rgba(251,113,133,0.10) 0%, transparent 50%)'
                : 'radial-gradient(circle at 85% 12%, rgba(249,168,212,0.28) 0%, transparent 55%), radial-gradient(circle at 12% 88%, rgba(253,164,175,0.22) 0%, transparent 50%)',
            }}
          />
          <svg
            viewBox="0 0 400 400"
            className="absolute top-0 right-0 w-44 h-44 sm:w-64 sm:h-64 opacity-35"
          >
            <path
              d="M400,25 C340,45 305,70 250,125 M318,74 C300,98 292,120 278,145"
              stroke={dark ? '#f9a8d4' : '#9d4edd'}
              strokeOpacity="0.35"
              strokeWidth="2.5"
              fill="none"
              strokeLinecap="round"
            />
            <ellipse cx="268" cy="112" rx="10" ry="6" transform="rotate(-25 268 112)" fill="#f472b6" opacity="0.5" />
            <ellipse cx="298" cy="92" rx="9" ry="5" transform="rotate(18 298 92)" fill="#fb7185" opacity="0.45" />
            <ellipse cx="336" cy="56" rx="11" ry="6" transform="rotate(-12 336 56)" fill="#f9a8d4" opacity="0.55" />
            <ellipse cx="235" cy="162" rx="7" ry="4" transform="rotate(35 235 162)" fill="#f472b6" opacity="0.4" />
            <ellipse cx="352" cy="135" rx="6" ry="3.5" transform="rotate(-40 352 135)" fill="#fda4af" opacity="0.45" />
          </svg>
        </>
      )}

      {/* 5. 竹影清风 (Ink Bamboo Silhouettes) */}
      {scene === 'bamboo-breeze' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: dark
                ? 'radial-gradient(circle at 80% 20%, rgba(52,211,153,0.10) 0%, transparent 55%)'
                : 'radial-gradient(circle at 85% 15%, rgba(110,200,155,0.20) 0%, transparent 55%)',
            }}
          />
          <svg
            viewBox="0 0 360 420"
            className="absolute top-0 right-0 w-44 h-52 sm:w-64 sm:h-72 opacity-25"
          >
            <g fill={dark ? '#6ee7b7' : '#1b5e43'} stroke={dark ? '#6ee7b7' : '#1b5e43'}>
              <line x1="305" y1="0" x2="295" y2="290" strokeWidth="3.2" strokeOpacity="0.45" />
              <line x1="298" y1="90" x2="240" y2="128" strokeWidth="1.6" strokeOpacity="0.4" />
              <line x1="296" y1="175" x2="250" y2="205" strokeWidth="1.5" strokeOpacity="0.35" />
              <path d="M240,128 Q210,136 185,156 Q216,149 240,128 Z" opacity="0.55" />
              <path d="M256,118 Q232,102 206,104 Q232,118 256,118 Z" opacity="0.45" />
              <path d="M250,205 Q218,214 196,236 Q226,225 250,205 Z" opacity="0.5" />
              <path d="M295,148 Q326,158 348,176 Q320,168 295,148 Z" opacity="0.4" />
            </g>
          </svg>
        </>
      )}

      {/* 6. 极光星夜 (Aurora Glow & Subtle Starfield) */}
      {scene === 'aurora-night' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: dark
                ? 'radial-gradient(ellipse at 20% 10%, rgba(56,232,255,0.16) 0%, transparent 50%), radial-gradient(ellipse at 82% 24%, rgba(139,92,246,0.18) 0%, transparent 52%), radial-gradient(ellipse at 50% 95%, rgba(16,185,129,0.10) 0%, transparent 45%)'
                : 'radial-gradient(ellipse at 20% 10%, rgba(99,102,241,0.12) 0%, transparent 50%), radial-gradient(ellipse at 82% 24%, rgba(56,189,248,0.12) 0%, transparent 52%)',
            }}
          />
          <svg viewBox="0 0 400 400" className="absolute inset-0 w-full h-full opacity-40">
            <circle cx="48" cy="64" r="1.2" fill={dark ? '#e0f2fe' : '#6366f1'} />
            <circle cx="132" cy="42" r="1.6" fill={dark ? '#a5f3fc' : '#8b5cf6'} />
            <circle cx="246" cy="78" r="1.1" fill={dark ? '#ddd6fe' : '#6366f1'} />
            <circle cx="338" cy="54" r="1.5" fill={dark ? '#e0f2fe' : '#38bdf8'} />
            <circle cx="84" cy="148" r="1.0" fill={dark ? '#bae6fd' : '#6366f1'} />
            <circle cx="312" cy="166" r="1.3" fill={dark ? '#c4b5fd' : '#8b5cf6'} />
            <circle cx="364" cy="290" r="1.1" fill={dark ? '#e0f2fe' : '#38bdf8'} />
            <circle cx="58" cy="322" r="1.4" fill={dark ? '#a5f3fc' : '#6366f1'} />
          </svg>
        </>
      )}

      {/* 7. 深夜书灯 (Warm Reading Lamp Radial Glow) */}
      {scene === 'warm-lamp' && (
        <div
          className="absolute inset-0"
          style={{
            background: dark
              ? 'radial-gradient(ellipse at 50% 18%, rgba(245,158,11,0.18) 0%, rgba(180,83,9,0.08) 42%, rgba(0,0,0,0.38) 100%)'
              : 'radial-gradient(ellipse at 50% 16%, rgba(254,243,199,0.65) 0%, rgba(217,119,6,0.10) 55%, rgba(120,53,15,0.12) 100%)',
          }}
        />
      )}

      {/* 8. Paper Texture Overlay */}
      {textureClass && <div className={`absolute inset-0 ${textureClass}`} />}
    </div>
  );
};
