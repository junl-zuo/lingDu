import React, { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface MarkdownReaderProps {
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

export const MarkdownReader: React.FC<MarkdownReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
  onTextSelected,
}) => {
  const [rawMd, setRawMd] = useState('');
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);
    doc.data
      .text()
      .then(async (text) => {
        if (!active) return;
        setRawMd(text);

        const tocItems: TocItem[] = [];
        let headingCounter = 0;

        const renderer = new marked.Renderer();
        renderer.heading = ({ tokens, depth }) => {
          const renderedText = renderer.parser.parseInline(tokens);
          const plainText = renderedText.replace(/<[^>]+>/g, '').trim();
          const id = `md-heading-${headingCounter++}`;
          tocItems.push({
            id,
            title: plainText,
            level: depth,
            anchorId: id,
          });
          return `<h${depth} id="${id}">${renderedText}</h${depth}>`;
        };

        renderer.code = ({ text: codeText, lang }) => {
          const validLang = lang && hljs.getLanguage(lang) ? lang : undefined;
          const highlighted = validLang
            ? hljs.highlight(codeText, { language: validLang }).value
            : hljs.highlightAuto(codeText).value;
          return `<pre><code class="hljs language-${validLang || 'plaintext'}">${highlighted}</code></pre>`;
        };

        const rawHtml = await marked.parse(text, { gfm: true, breaks: true, renderer });
        const cleanHtml = DOMPurify.sanitize(rawHtml);

        if (!active) return;
        setHtml(cleanHtml);
        onTocReady(tocItems);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doc.id]);

  // Search within raw Markdown text
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      onSearchResults([]);
      return;
    }
    const lines = rawMd.split('\n');
    const matches: SearchMatch[] = [];
    lines.forEach((line, idx) => {
      if (matches.length >= 60) return;
      if (line.toLowerCase().includes(q)) {
        matches.push({
          id: `md-line-${idx}`,
          label: `第 ${idx + 1} 行`,
          snippet: line.replace(/[#*`>]/g, '').trim().slice(0, 90),
        });
      }
    });
    onSearchResults(matches);
  }, [searchQuery, rawMd]);

  // Handle jump target
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.anchorId && contentRef.current) {
      const targetEl = contentRef.current.querySelector(`#${CSS.escape(jumpTarget.anchorId)}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        正在渲染 Markdown 文档...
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
