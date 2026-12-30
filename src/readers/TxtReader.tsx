import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type Highlight,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';
import { cleanNovelParagraphs, renderAnnotatedParagraph } from '../utils/textCleaner';

interface TxtChapter {
  index: number;
  title: string;
  paragraphs: string[];
  rawText: string;
}

interface TxtReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
  isNovelMode?: boolean;
  highlights?: Highlight[];
  activeSpokenText?: string;
  searchQuery: string;
  jumpTarget: { chapterIndex?: number; scrollRatio?: number; nonce: number } | null;
  onTocReady: (toc: TocItem[]) => void;
  onSearchResults: (results: SearchMatch[]) => void;
  onProgressChange: (
    progress: number,
    position: BookDocument['position'],
    excerpt: string
  ) => void;
  onTextSelected: (text: string, location: { chapterIndex?: number; scrollRatio?: number }) => void;
}

const CHAPTER_REGEX =
  /^\s*(第[零一二三四五六七八九十百千万两0-9]+[章节回卷集部篇][^\n]{0,40}|Chapter\s+\d+[^\n]{0,40}|CHAPTER\s+\d+[^\n]{0,40}|序[章言]?[^\n]{0,20}|楔子[^\n]{0,20}|尾声[^\n]{0,20})\s*$/;

async function decodeSmartText(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  // If lots of replacement chars appear, try GB18030 (common for Chinese TXT novels)
  const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
  if (replacementCount > 10 && replacementCount / Math.max(utf8.length, 1) > 0.01) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function splitChapters(text: string): TxtChapter[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapters: TxtChapter[] = [];
  let currentTitle = '正文开始';
  let currentLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && CHAPTER_REGEX.test(trimmed)) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        const raw = currentLines.join('\n').trim();
        chapters.push({
          index: chapters.length,
          title: currentTitle,
          paragraphs: raw.split(/\n+/).map((p) => p.trim()).filter(Boolean),
          rawText: raw,
        });
      }
      currentTitle = trimmed;
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.some((l) => l.trim().length > 0) || chapters.length === 0) {
    const raw = currentLines.join('\n').trim();
    chapters.push({
      index: chapters.length,
      title: currentTitle,
      paragraphs: raw.split(/\n+/).map((p) => p.trim()).filter(Boolean),
      rawText: raw,
    });
  }

  // If no chapters detected and text is long, split by ~6000 chars for smooth reading
  if (chapters.length === 1 && chapters[0].rawText.length > 8000) {
    const allParas = chapters[0].paragraphs;
    const chunked: TxtChapter[] = [];
    let acc: string[] = [];
    let charCount = 0;
    for (const p of allParas) {
      acc.push(p);
      charCount += p.length;
      if (charCount >= 5500) {
        chunked.push({
          index: chunked.length,
          title: `第 ${chunked.length + 1} 节`,
          paragraphs: acc,
          rawText: acc.join('\n'),
        });
        acc = [];
        charCount = 0;
      }
    }
    if (acc.length > 0) {
      chunked.push({
        index: chunked.length,
        title: `第 ${chunked.length + 1} 节`,
        paragraphs: acc,
        rawText: acc.join('\n'),
      });
    }
    return chunked;
  }

  return chapters;
}

export const TxtReader: React.FC<TxtReaderProps> = ({
  doc,
  settings,
  isNovelMode = true,
  highlights = [],
  activeSpokenText,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
  onTextSelected,
}) => {
  const [chapters, setChapters] = useState<TxtChapter[]>([]);
  const [currentChapter, setCurrentChapter] = useState<number>(doc.position?.chapterIndex ?? 0);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chapterRefs = useRef<Record<number, HTMLElement | null>>({});

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);
    decodeSmartText(doc.data)
      .then((text) => {
        if (!active) return;
        const parsed = splitChapters(text);
        setChapters(parsed);
        const initChap = Math.min(doc.position?.chapterIndex ?? 0, Math.max(0, parsed.length - 1));
        setCurrentChapter(initChap);
        onTocReady(
          parsed.map((c) => ({
            id: `chap-${c.index}`,
            title: c.title,
            level: 1,
            chapterIndex: c.index,
          }))
        );
        setLoading(false);
        // Restore last reading scroll position in continuous scroll mode
        if (settings.txtMode === 'scroll') {
          window.requestAnimationFrame(() => {
            if (!scrollRef.current) return;
            if (typeof doc.position?.scrollTop === 'number' && doc.position.scrollTop > 0) {
              scrollRef.current.scrollTop = doc.position.scrollTop;
            } else if (initChap > 0) {
              chapterRefs.current[initChap]?.scrollIntoView({ behavior: 'auto', block: 'start' });
            }
          });
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doc.id]);

  // Search across chapters
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      onSearchResults([]);
      return;
    }
    const matches: SearchMatch[] = [];
    for (const chap of chapters) {
      const lower = chap.rawText.toLowerCase();
      let idx = lower.indexOf(q);
      let countInChap = 0;
      while (idx !== -1 && matches.length < 80 && countInChap < 5) {
        const start = Math.max(0, idx - 24);
        const end = Math.min(chap.rawText.length, idx + q.length + 40);
        matches.push({
          id: `txt-${chap.index}-${idx}`,
          label: chap.title,
          snippet: chap.rawText.slice(start, end).replace(/\n/g, ' '),
          chapterIndex: chap.index,
        });
        idx = lower.indexOf(q, idx + q.length);
        countInChap++;
      }
    }
    onSearchResults(matches);
  }, [searchQuery, chapters]);

  // Handle jump target from TOC / bookmark / search
  useEffect(() => {
    if (!jumpTarget || chapters.length === 0) return;
    if (typeof jumpTarget.chapterIndex === 'number') {
      const idx = Math.max(0, Math.min(chapters.length - 1, jumpTarget.chapterIndex));
      setCurrentChapter(idx);
      if (settings.txtMode === 'scroll') {
        chapterRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (typeof jumpTarget.scrollRatio === 'number' && scrollRef.current) {
      const el = scrollRef.current;
      el.scrollTo({ top: jumpTarget.scrollRatio * (el.scrollHeight - el.clientHeight), behavior: 'smooth' });
    }
  }, [jumpTarget?.nonce]);

  // Report progress in paginated mode
  useEffect(() => {
    if (settings.txtMode === 'paginated' && chapters.length > 0) {
      const chap = chapters[currentChapter];
      const pct = ((currentChapter + 1) / chapters.length) * 100;
      onProgressChange(
        pct,
        { chapterIndex: currentChapter, totalPages: chapters.length },
        chap?.paragraphs[0]?.slice(0, 80) || chap?.title || ''
      );
    }
  }, [currentChapter, settings.txtMode, chapters.length]);

  const handleScroll = () => {
    if (settings.txtMode !== 'scroll' || !scrollRef.current || chapters.length === 0) return;
    const el = scrollRef.current;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = el.scrollTop / maxScroll;
    const pct = Math.min(100, Math.max(0, ratio * 100));

    // Estimate visible chapter
    let activeChap = 0;
    for (let i = 0; i < chapters.length; i++) {
      const node = chapterRefs.current[i];
      if (node && node.offsetTop <= el.scrollTop + 120) {
        activeChap = i;
      }
    }
    setCurrentChapter(activeChap);
    onProgressChange(
      pct,
      { chapterIndex: activeChap, scrollTop: el.scrollTop, totalPages: chapters.length },
      chapters[activeChap]?.title || ''
    );
  };

  const handleMouseUp = () => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 2) {
      const el = scrollRef.current;
      const scrollRatio = el ? el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) : 0;
      onTextSelected(sel, { chapterIndex: currentChapter, scrollRatio });
    }
  };

  // Auto-scroll active TTS spoken sentence into view
  useEffect(() => {
    if (!activeSpokenText || !scrollRef.current) return;
    const activeMark = scrollRef.current.querySelector('[data-tts-active="true"]');
    activeMark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeSpokenText]);

  const fontFamilyCss = useMemo(() => {
    if (settings.fontFamily === 'serif') return '"Songti SC", "Noto Serif SC", Georgia, serif';
    if (settings.fontFamily === 'mono') return 'ui-monospace, SFMono-Regular, Menlo, monospace';
    return '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
  }, [settings.fontFamily]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-sm" style={{ color: t.muted }}>
        正在智能识别编码并解析章节...
      </div>
    );
  }

  const visibleChapters =
    settings.txtMode === 'paginated'
      ? chapters[currentChapter]
        ? [chapters[currentChapter]]
        : []
      : chapters;

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      onMouseUp={handleMouseUp}
      onTouchEnd={handleMouseUp}
      className="h-full overflow-y-auto scroll-smooth"
      style={{ backgroundColor: 'transparent', color: t.text }}
    >
      <article
        className="mx-auto py-8"
        style={{
          maxWidth: MAX_WIDTH_PX[settings.maxWidth || 'medium'],
          paddingLeft: `${settings.paddingX}px`,
          paddingRight: `${settings.paddingX}px`,
          fontSize: `${settings.fontSize}px`,
          fontWeight: settings.fontWeight ?? 400,
          letterSpacing: `${settings.letterSpacing ?? 0.4}px`,
          lineHeight: settings.lineHeight,
          fontFamily: fontFamilyCss,
        }}
      >
        {visibleChapters.map((chap) => (
          <section
            key={chap.index}
            ref={(el) => {
              chapterRefs.current[chap.index] = el;
            }}
            className="mb-12"
          >
            <h2
              className="font-bold mb-6 pb-3 border-b"
              style={{ fontSize: '1.35em', borderColor: t.border }}
            >
              {chap.title}
            </h2>
            <div
              className="flex flex-col"
              style={{ gap: `${settings.paragraphSpacing ?? 16}px` }}
            >
              {cleanNovelParagraphs(
                chap.paragraphs,
                settings.cleanTextFormat,
                settings.textReplaceRules
              ).map((p, idx) => (
                <p
                  key={idx}
                  className={`${
                    isNovelMode && (settings.firstLineIndent ?? true) ? 'indent-[2em]' : ''
                  } ${settings.textAlign === 'left' ? 'text-left' : 'text-justify'}`}
                >
                  {renderAnnotatedParagraph(p, highlights, searchQuery, activeSpokenText)}
                </p>
              ))}
            </div>
          </section>
        ))}

        {/* Paginated Chapter Navigation */}
        {settings.txtMode === 'paginated' && chapters.length > 1 && (
          <div
            className="mt-10 pt-6 border-t flex items-center justify-between gap-4"
            style={{ borderColor: t.border }}
          >
            <button
              disabled={currentChapter <= 0}
              onClick={() => {
                setCurrentChapter((c) => Math.max(0, c - 1));
                scrollRef.current?.scrollTo({ top: 0 });
              }}
              className="px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 hover:opacity-80"
              style={{ borderColor: t.border, backgroundColor: t.surface }}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>上一章</span>
            </button>
            <span className="text-xs font-mono" style={{ color: t.muted }}>
              {currentChapter + 1} / {chapters.length}
            </span>
            <button
              disabled={currentChapter >= chapters.length - 1}
              onClick={() => {
                setCurrentChapter((c) => Math.min(chapters.length - 1, c + 1));
                scrollRef.current?.scrollTo({ top: 0 });
              }}
              className="px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 hover:opacity-80"
              style={{ borderColor: t.border, backgroundColor: t.surface }}
            >
              <span>下一章</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </article>
    </div>
  );
};
