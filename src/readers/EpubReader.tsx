import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { parseEpubBlob, type EpubChapter } from '../utils/epubParser';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type Highlight,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface EpubReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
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

export const EpubReader: React.FC<EpubReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
  onTextSelected,
}) => {
  const [chapters, setChapters] = useState<EpubChapter[]>([]);
  const [currentChapter, setCurrentChapter] = useState<number>(doc.position?.chapterIndex ?? 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chapterRefs = useRef<Record<number, HTMLElement | null>>({});

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    parseEpubBlob(doc.data, true)
      .then((parsed) => {
        if (!active) return;
        setChapters(parsed.chapters);
        const initChap = Math.min(
          doc.position?.chapterIndex ?? 0,
          Math.max(0, parsed.chapters.length - 1)
        );
        setCurrentChapter(initChap);
        onTocReady(
          parsed.chapters.map((c) => ({
            id: `epub-${c.index}`,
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
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'EPUB 解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [doc.id]);

  // Search across EPUB chapters
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      onSearchResults([]);
      return;
    }
    const matches: SearchMatch[] = [];
    for (const chap of chapters) {
      const lower = chap.plainText.toLowerCase();
      let idx = lower.indexOf(q);
      let count = 0;
      while (idx !== -1 && matches.length < 80 && count < 5) {
        const start = Math.max(0, idx - 24);
        const end = Math.min(chap.plainText.length, idx + q.length + 40);
        matches.push({
          id: `epub-m-${chap.index}-${idx}`,
          label: chap.title,
          snippet: chap.plainText.slice(start, end),
          chapterIndex: chap.index,
        });
        idx = lower.indexOf(q, idx + q.length);
        count++;
      }
    }
    onSearchResults(matches);
  }, [searchQuery, chapters]);

  // Handle jump target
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
      el.scrollTo({
        top: jumpTarget.scrollRatio * (el.scrollHeight - el.clientHeight),
        behavior: 'smooth',
      });
    }
  }, [jumpTarget?.nonce]);

  useEffect(() => {
    if (settings.txtMode === 'paginated' && chapters.length > 0) {
      const chap = chapters[currentChapter];
      const pct = ((currentChapter + 1) / chapters.length) * 100;
      onProgressChange(
        pct,
        { chapterIndex: currentChapter, totalPages: chapters.length },
        chap?.title || doc.title
      );
    }
  }, [currentChapter, settings.txtMode, chapters.length]);

  const handleScroll = () => {
    if (settings.txtMode !== 'scroll' || !scrollRef.current || chapters.length === 0) return;
    const el = scrollRef.current;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100));
    let activeChap = 0;
    for (let i = 0; i < chapters.length; i++) {
      const node = chapterRefs.current[i];
      if (node && node.offsetTop <= el.scrollTop + 140) {
        activeChap = i;
      }
    }
    setCurrentChapter(activeChap);
    onProgressChange(
      pct,
      { chapterIndex: activeChap, scrollTop: el.scrollTop, totalPages: chapters.length },
      chapters[activeChap]?.title || doc.title
    );
  };

  const handleSelection = () => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 2) {
      const el = scrollRef.current;
      const scrollRatio = el ? el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) : 0;
      onTextSelected(sel, { chapterIndex: currentChapter, scrollRatio });
    }
  };

  const fontFamilyCss = useMemo(() => {
    if (settings.fontFamily === 'serif') return '"Songti SC", "Noto Serif SC", Georgia, serif';
    if (settings.fontFamily === 'mono') return 'ui-monospace, SFMono-Regular, Menlo, monospace';
    return '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
  }, [settings.fontFamily]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-sm" style={{ color: t.muted }}>
        正在解析 EPUB 电子书章节与插图...
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-sm text-rose-500">
        {error}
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
      onMouseUp={handleSelection}
      onTouchEnd={handleSelection}
      className="h-full overflow-y-auto scroll-smooth"
      style={{ backgroundColor: 'transparent', color: t.text }}
    >
      <article
        className="reader-prose mx-auto py-8"
        style={{
          maxWidth: MAX_WIDTH_PX[settings.maxWidth || 'medium'],
          paddingLeft: `${settings.paddingX}px`,
          paddingRight: `${settings.paddingX}px`,
          fontSize: `${settings.fontSize}px`,
          fontWeight: settings.fontWeight ?? 400,
          letterSpacing: `${settings.letterSpacing ?? 0.4}px`,
          lineHeight: settings.lineHeight,
          fontFamily: fontFamilyCss,
          textAlign: settings.textAlign === 'left' ? 'left' : 'justify',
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
            <div dangerouslySetInnerHTML={{ __html: chap.html }} />
          </section>
        ))}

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
              className="px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-1.5 disabled:opacity-40"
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
              className="px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-1.5 disabled:opacity-40"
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
