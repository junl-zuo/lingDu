import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface HtmlReaderProps {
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

async function decodeSmartHtml(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const metaCharset = utf8.slice(0, 2000).match(/charset=["']?\s*([a-z0-9_-]+)/i)?.[1]?.toLowerCase();
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if (
    (metaCharset && (metaCharset.includes('gb') || metaCharset === 'gbk' || metaCharset === 'gb2312')) ||
    (bad > 8 && bad / Math.max(utf8.length, 1) > 0.008)
  ) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

export const HtmlReader: React.FC<HtmlReaderProps> = ({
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);

    decodeSmartHtml(doc.data)
      .then((raw) => {
        if (!active) return;
        const parser = new DOMParser();
        const parsed = parser.parseFromString(raw, 'text/html');
        // Strip non-content chrome
        parsed
          .querySelectorAll('script, style, link, meta, iframe, noscript')
          .forEach((el) => el.remove());

        const bodyHtml = parsed.body?.innerHTML || raw;
        const sanitized = DOMPurify.sanitize(bodyHtml, {
          FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
          FORBID_ATTR: ['style', 'onclick', 'onerror', 'onload'],
        });

        const cleanDoc = parser.parseFromString(sanitized, 'text/html');
        const headings = cleanDoc.querySelectorAll('h1, h2, h3, h4');
        const tocItems: TocItem[] = [];
        headings.forEach((h, idx) => {
          const id = `html-h-${idx}`;
          h.setAttribute('id', id);
          const title = h.textContent?.trim();
          if (title) {
            tocItems.push({
              id,
              title: title.slice(0, 60),
              level: Number(h.tagName.slice(1)),
              anchorId: id,
            });
          }
        });

        setHtml(cleanDoc.body.innerHTML);
        setPlainText(cleanDoc.body.textContent || '');
        onTocReady(tocItems);
        setLoading(false);
        if (typeof doc.position?.scrollTop === 'number' && doc.position.scrollTop > 0) {
          window.requestAnimationFrame(() => {
            if (scrollRef.current) scrollRef.current.scrollTop = doc.position!.scrollTop!;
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
    while (idx !== -1 && matches.length < 50) {
      const start = Math.max(0, idx - 24);
      const end = Math.min(plainText.length, idx + q.length + 40);
      matches.push({
        id: `html-m-${idx}`,
        label: `网页位置 ${Math.round((idx / Math.max(1, plainText.length)) * 100)}%`,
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
      el.scrollTo({
        top: jumpTarget.scrollRatio * (el.scrollHeight - el.clientHeight),
        behavior: 'smooth',
      });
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
        正在净化并排版 HTML 网页文档...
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
