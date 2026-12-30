import React, { useEffect, useMemo, useRef, useState } from 'react';
import mammoth from 'mammoth';
import DOMPurify from 'dompurify';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface WordReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
  searchQuery: string;
  jumpTarget: { anchorId?: string; scrollRatio?: number; nonce: number } | null;
  onTocReady: (toc: TocItem[]) => void;
  onSearchResults: (results: SearchMatch[]) => void;
  onProgressChange: (
    progress: number,
    position: BookDocument['position'],
    excerpt: string
  ) => void;
  onTextSelected: (text: string, location: { scrollRatio?: number }) => void;
}

export const WordReader: React.FC<WordReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
  onTextSelected,
}) => {
  const [html, setHtml] = useState('');
  const [plainText, setPlainText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    doc.data
      .arrayBuffer()
      .then(async (arrayBuffer) => {
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (!active) return;

        // Parse DOM to inject heading IDs for TOC navigation
        const parser = new DOMParser();
        const parsed = parser.parseFromString(DOMPurify.sanitize(result.value), 'text/html');
        const headings = parsed.querySelectorAll('h1, h2, h3, h4');
        const tocItems: TocItem[] = [];
        headings.forEach((h, idx) => {
          const id = `word-h-${idx}`;
          h.setAttribute('id', id);
          const title = h.textContent?.trim();
          if (title) {
            tocItems.push({
              id,
              title,
              level: Number(h.tagName.slice(1)) || 1,
              anchorId: id,
            });
          }
        });

        setHtml(parsed.body.innerHTML);
        setPlainText(parsed.body.textContent || '');
        onTocReady(tocItems);
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Word (.docx) 文档解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [doc.id]);

  // Search
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !plainText) {
      onSearchResults([]);
      return;
    }
    const lower = plainText.toLowerCase();
    const matches: SearchMatch[] = [];
    let idx = lower.indexOf(q);
    while (idx !== -1 && matches.length < 60) {
      const start = Math.max(0, idx - 25);
      const end = Math.min(plainText.length, idx + q.length + 45);
      matches.push({
        id: `word-m-${idx}`,
        label: `匹配 #${matches.length + 1}`,
        snippet: plainText.slice(start, end).replace(/\s+/g, ' '),
      });
      idx = lower.indexOf(q, idx + q.length);
    }
    onSearchResults(matches);
  }, [searchQuery, plainText]);

  // Jump target
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.anchorId && contentRef.current) {
      const target = contentRef.current.querySelector(`#${CSS.escape(jumpTarget.anchorId)}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (typeof jumpTarget.scrollRatio === 'number' && scrollRef.current) {
      const el = scrollRef.current;
      el.scrollTo({ top: jumpTarget.scrollRatio * (el.scrollHeight - el.clientHeight), behavior: 'smooth' });
    }
  }, [jumpTarget?.nonce]);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const el = scrollRef.current;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100));
    onProgressChange(pct, { scrollTop: el.scrollTop }, doc.title);
  };

  const handleSelection = () => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 2) {
      const el = scrollRef.current;
      const scrollRatio = el ? el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) : 0;
      onTextSelected(sel, { scrollRatio });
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
        正在解析 Word (.docx) 文档...
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-sm text-rose-500">
        {error}（请确认文件为标准 .docx 格式）
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      onMouseUp={handleSelection}
      onTouchEnd={handleSelection}
      className="h-full overflow-y-auto scroll-smooth"
      style={{ backgroundColor: 'transparent', color: t.text }}
    >
      <div
        ref={contentRef}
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
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
};
