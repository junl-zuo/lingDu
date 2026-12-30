import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  MAX_WIDTH_PX,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';

interface PptxSlide {
  pageNumber: number;
  title: string;
  paragraphs: string[];
  notes: string;
  images: string[];
  plainText: string;
}

interface PptxReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
  searchQuery: string;
  jumpTarget: { page?: number; scrollRatio?: number; nonce: number } | null;
  onTocReady: (toc: TocItem[]) => void;
  onSearchResults: (results: SearchMatch[]) => void;
  onProgressChange: (
    progress: number,
    position: BookDocument['position'],
    excerpt: string
  ) => void;
  onTextSelected: (text: string, location: { page?: number; scrollRatio?: number }) => void;
}

function extractXmlParagraphs(xmlStr: string): string[] {
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlStr, 'application/xml');
  const pNodes = Array.from(xml.getElementsByTagNameNS('*', 'p'));
  const lines: string[] = [];
  for (const p of pNodes) {
    const tNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
    const text = tNodes.map((n) => n.textContent || '').join('').trim();
    if (text) lines.push(text);
  }
  return lines;
}

function guessImageMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export async function parsePptxBlob(blob: Blob): Promise<PptxSlide[]> {
  const zip = await JSZip.loadAsync(blob);
  const slideFiles = Object.keys(zip.files)
    .map((name) => {
      const m = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { name, num: Number(m[1]) } : null;
    })
    .filter((x): x is { name: string; num: number } => Boolean(x))
    .sort((a, b) => a.num - b.num);

  const slides: PptxSlide[] = [];

  for (let idx = 0; idx < slideFiles.length; idx++) {
    const sf = slideFiles[idx];
    const xmlStr = await zip.file(sf.name)!.async('string');
    const allLines = extractXmlParagraphs(xmlStr);
    const title = allLines[0] || `第 ${idx + 1} 页`;
    const paragraphs = allLines.length > 1 ? allLines.slice(1) : allLines;

    const images: string[] = [];
    let notes = '';

    // Parse slide relationships for embedded media and speaker notes
    const relsPath = `ppt/slides/_rels/slide${sf.num}.xml.rels`;
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
      const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
      for (const rel of rels) {
        const type = rel.getAttribute('Type') || '';
        const target = rel.getAttribute('Target') || '';
        if (!target) continue;
        const resolved = target.startsWith('../')
          ? `ppt/${target.replace(/^\.\.\//, '')}`
          : target.replace(/^\//, '');

        if (type.includes('/image')) {
          const media = zip.file(resolved);
          if (media) {
            const b64 = await media.async('base64');
            images.push(`data:${guessImageMime(resolved)};base64,${b64}`);
          }
        } else if (type.includes('/notesSlide')) {
          const notesFile = zip.file(resolved);
          if (notesFile) {
            const notesXml = await notesFile.async('string');
            const noteLines = extractXmlParagraphs(notesXml).filter(
              (l) => !/^\d+$/.test(l)
            );
            notes = noteLines.join('\n');
          }
        }
      }
    }

    const plainText = [title, ...paragraphs, notes].filter(Boolean).join('\n');
    slides.push({
      pageNumber: idx + 1,
      title,
      paragraphs,
      notes,
      images,
      plainText,
    });
  }

  return slides;
}

export const PptxReader: React.FC<PptxReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
  onTextSelected,
}) => {
  const [slides, setSlides] = useState<PptxSlide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Record<number, HTMLElement | null>>({});

  const t = resolveEffectiveTheme(settings);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    parsePptxBlob(doc.data)
      .then((parsed) => {
        if (!active) return;
        setSlides(parsed);
        onTocReady(
          parsed.map((s) => ({
            id: `pptx-${s.pageNumber}`,
            title: `${s.pageNumber}. ${s.title.slice(0, 36)}`,
            level: 1,
            page: s.pageNumber,
          }))
        );
        setLoading(false);
        if (doc.position?.page && doc.position.page > 1) {
          window.requestAnimationFrame(() => {
            slideRefs.current[doc.position!.page!]?.scrollIntoView({ behavior: 'auto' });
          });
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'PPTX 解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [doc.id]);

  // Full-text search
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || slides.length === 0) {
      onSearchResults([]);
      return;
    }
    const matches: SearchMatch[] = [];
    for (const s of slides) {
      const idx = s.plainText.toLowerCase().indexOf(q);
      if (idx !== -1) {
        const start = Math.max(0, idx - 20);
        const end = Math.min(s.plainText.length, idx + q.length + 45);
        matches.push({
          id: `pptx-m-${s.pageNumber}`,
          label: `第 ${s.pageNumber} 页 · ${s.title.slice(0, 20)}`,
          snippet: s.plainText.slice(start, end).replace(/\n+/g, ' '),
          page: s.pageNumber,
        });
      }
    }
    onSearchResults(matches);
  }, [searchQuery, slides]);

  // Jump target
  useEffect(() => {
    if (!jumpTarget || slides.length === 0) return;
    if (typeof jumpTarget.page === 'number') {
      slideRefs.current[jumpTarget.page]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (typeof jumpTarget.scrollRatio === 'number' && scrollRef.current) {
      const el = scrollRef.current;
      el.scrollTo({
        top: jumpTarget.scrollRatio * (el.scrollHeight - el.clientHeight),
        behavior: 'smooth',
      });
    }
  }, [jumpTarget?.nonce]);

  const handleScroll = () => {
    if (!scrollRef.current || slides.length === 0) return;
    const el = scrollRef.current;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100));

    let activePage = 1;
    for (const s of slides) {
      const node = slideRefs.current[s.pageNumber];
      if (node && node.offsetTop <= el.scrollTop + 140) {
        activePage = s.pageNumber;
      }
    }
    onProgressChange(
      pct,
      { page: activePage, totalPages: slides.length, scrollTop: el.scrollTop },
      `第 ${activePage} / ${slides.length} 页`
    );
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
        正在离线解析 PPTX 幻灯片...
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-sm text-rose-500">
        {error}（请确认文件为标准 .pptx 幻灯片格式）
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
        className="mx-auto py-8 space-y-6"
        style={{
          maxWidth: MAX_WIDTH_PX[settings.maxWidth || 'medium'],
          paddingLeft: `${settings.paddingX}px`,
          paddingRight: `${settings.paddingX}px`,
          fontFamily: fontFamilyCss,
        }}
      >
        {slides.map((slide) => (
          <section
            key={slide.pageNumber}
            ref={(el) => {
              slideRefs.current[slide.pageNumber] = el;
            }}
            className="rounded-2xl border shadow-sm overflow-hidden"
            style={{ backgroundColor: `${t.surface}eb`, borderColor: t.border }}
          >
            {/* Slide Header */}
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
              style={{ borderColor: t.border, backgroundColor: `${t.accent}10` }}
            >
              <h2 className="font-bold text-sm sm:text-base truncate">{slide.title}</h2>
              <span
                className="text-[11px] font-mono px-2 py-0.5 rounded-md shrink-0"
                style={{ backgroundColor: t.surface, color: t.accent }}
              >
                {slide.pageNumber} / {slides.length}
              </span>
            </div>

            {/* Slide Body */}
            <div
              className="p-4 sm:p-5 space-y-3"
              style={{
                fontSize: `${settings.fontSize}px`,
                lineHeight: settings.lineHeight,
              }}
            >
              {slide.paragraphs.length > 0 && (
                <ul className="space-y-2">
                  {slide.paragraphs.map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        className="w-1.5 h-1.5 rounded-full mt-2.5 shrink-0"
                        style={{ backgroundColor: t.accent }}
                      />
                      <span className="flex-1 break-words">{line}</span>
                    </li>
                  ))}
                </ul>
              )}

              {slide.images.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {slide.images.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`幻灯片 ${slide.pageNumber} 插图 ${i + 1}`}
                      className="w-full rounded-xl border object-contain max-h-80 bg-white/80"
                      style={{ borderColor: t.border }}
                    />
                  ))}
                </div>
              )}

              {slide.notes && (
                <div
                  className="mt-3 pt-3 border-t text-xs space-y-1 opacity-80"
                  style={{ borderColor: t.border, color: t.muted }}
                >
                  <div className="font-semibold" style={{ color: t.accent }}>
                    演讲者备注
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{slide.notes}</p>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
