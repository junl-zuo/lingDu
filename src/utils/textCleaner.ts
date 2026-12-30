import React from 'react';
import type { Highlight, HighlightColor, TextReplaceRule } from '../types/reader';

const AD_LINE_REGEX =
  /^(?:【.*?(?:求月票|求推荐|求订阅|手机站|最新章节|无弹窗).*?】|.*?(?:求月票|求推荐票|本章完|未完待续|请收藏本站|手机用户请浏览|笔趣阁|www\.[a-z0-9-]+\.[a-z]+).*?)$/i;

/** Apply user-defined ad-word blocking / replacement rules cleanly without touching the source file */
export function applyTextReplaceRules(text: string, rules?: TextReplaceRule[]): string {
  if (!rules || rules.length === 0) return text;
  let out = text;
  for (const rule of rules) {
    if (!rule.enabled || !rule.find) continue;
    out = out.split(rule.find).join(rule.replace || '');
  }
  return out;
}

/**
 * One-click clean formatting for TXT / LingBi drafts:
 * - Filters common web-novel ad / noise lines
 * - Applies custom user ad-word blocking / replacement rules
 * - Normalizes full-width spaces and straight ASCII quotes to Chinese curly quotes
 */
export function cleanNovelParagraphs(
  paragraphs: string[],
  enabled: boolean,
  rules?: TextReplaceRule[]
): string[] {
  const hasRules = Boolean(rules && rules.some((r) => r.enabled && r.find));
  if (!enabled && !hasRules) return paragraphs;
  const result: string[] = [];
  for (const raw of paragraphs) {
    let line = hasRules ? applyTextReplaceRules(raw, rules) : raw;
    if (enabled) {
      line = line.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
      if (!line) continue;
      if (line.length < 60 && AD_LINE_REGEX.test(line)) continue;
      // Fix paired ASCII double quotes to Chinese curly quotes
      let open = true;
      line = line.replace(/"/g, () => {
        const q = open ? '“' : '”';
        open = !open;
        return q;
      });
      // Normalize repeated punctuation
      line = line.replace(/\.{3,}/g, '……');
    } else {
      line = line.trim();
      if (!line) continue;
    }
    result.push(line);
  }
  return result;
}

const HL_CLASS: Record<HighlightColor, string> = {
  amber: 'bg-amber-300/55 dark:bg-amber-500/35 rounded px-0.5',
  emerald: 'bg-emerald-300/50 dark:bg-emerald-500/35 rounded px-0.5',
  sky: 'bg-sky-300/50 dark:bg-sky-500/35 rounded px-0.5',
  rose: 'bg-rose-300/50 dark:bg-rose-500/35 rounded px-0.5',
};

/**
 * Render inline highlights for saved annotations, search queries, and active TTS spoken text.
 */
export function renderAnnotatedParagraph(
  text: string,
  highlights: Highlight[],
  searchQuery: string,
  activeSpokenText?: string
): React.ReactNode {
  const ranges: Array<{ start: number; end: number; cls: string; isTts?: boolean }> = [];

  // 1. Active TTS spoken highlight (highest priority)
  const spoken = activeSpokenText?.trim();
  if (spoken && spoken.length >= 4) {
    const probe = spoken.slice(0, Math.min(spoken.length, 32));
    const idx = text.indexOf(probe);
    if (idx !== -1) {
      ranges.push({
        start: idx,
        end: Math.min(text.length, idx + spoken.length),
        cls: 'bg-violet-500/25 underline decoration-violet-500 decoration-2 underline-offset-4 rounded px-0.5',
        isTts: true,
      });
    }
  }

  // 2. Saved highlights
  for (const hl of highlights) {
    const needle = hl.text.trim();
    if (needle.length < 2) continue;
    const idx = text.indexOf(needle);
    if (idx !== -1) {
      ranges.push({
        start: idx,
        end: idx + needle.length,
        cls: HL_CLASS[hl.color],
      });
    }
  }

  // 3. Search query highlights
  const q = searchQuery.trim();
  if (q) {
    const lower = text.toLowerCase();
    const qLower = q.toLowerCase();
    let pos = lower.indexOf(qLower);
    while (pos !== -1) {
      ranges.push({
        start: pos,
        end: pos + q.length,
        cls: 'bg-amber-300 text-slate-900 rounded px-0.5 font-medium',
      });
      pos = lower.indexOf(qLower, pos + q.length);
    }
  }

  if (ranges.length === 0) return text;

  // Sort by start and remove overlapping intervals (keeping earlier/higher-priority ranges)
  ranges.sort((a, b) => a.start - b.start);
  const merged: typeof ranges = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start >= cursor) {
      merged.push(r);
      cursor = r.end;
    }
  }

  const nodes: React.ReactNode[] = [];
  let last = 0;
  merged.forEach((r, idx) => {
    if (r.start > last) {
      nodes.push(text.slice(last, r.start));
    }
    nodes.push(
      React.createElement(
        'mark',
        {
          key: `hl-${idx}-${r.start}`,
          'data-tts-active': r.isTts ? 'true' : undefined,
          className: r.cls,
          style: { color: 'inherit' },
        },
        text.slice(r.start, r.end)
      )
    );
    last = r.end;
  });
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}
