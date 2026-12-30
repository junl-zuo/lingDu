import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import {
  isDarkTheme,
  THEME_STYLES,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
  searchQuery: string;
  jumpTarget: { page?: number; nonce: number } | null;
  onUpdateSettings: (next: ReaderSettings) => void;
  onTocReady: (toc: TocItem[]) => void;
  onSearchResults: (results: SearchMatch[]) => void;
  onProgressChange: (
    progress: number,
    position: BookDocument['position'],
    excerpt: string
  ) => void;
}

const PdfPageCanvas: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  darkTheme: boolean;
  invertDark: boolean;
  cropMargins: boolean;
}> = ({ pdfDoc, pageNumber, scale, darkTheme, invertDark, cropMargins }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    pdfDoc.getPage(pageNumber).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const effectiveScale = cropMargins ? scale * 1.18 : scale;
      const viewport = page.getViewport({ scale: effectiveScale });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cropX = cropMargins ? Math.floor(viewport.width * 0.085) : 0;
      const cropY = cropMargins ? Math.floor(viewport.height * 0.055) : 0;
      const outW = Math.max(100, Math.floor(viewport.width - cropX * 2));
      const outH = Math.max(100, Math.floor(viewport.height - cropY * 2));

      canvas.width = Math.floor(outW * dpr);
      canvas.height = Math.floor(outH * dpr);
      canvas.style.width = `${outW}px`;
      canvas.style.height = `${outH}px`;

      ctx.setTransform(dpr, 0, 0, dpr, -cropX * dpr, -cropY * dpr);
      renderTask = page.render({ canvasContext: ctx, viewport });
      renderTask.promise.catch(() => {
        // ignore cancellation errors
      });
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale, cropMargins]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <canvas
        ref={canvasRef}
        className="rounded-lg shadow-md bg-white max-w-full h-auto transition-all"
        style={
          darkTheme
            ? invertDark
              ? { filter: 'invert(0.9) hue-rotate(180deg)' }
              : { filter: 'brightness(0.88) contrast(0.96)' }
            : undefined
        }
      />
      <span className="text-[11px] opacity-60 font-mono">第 {pageNumber} 页</span>
    </div>
  );
};

export const PdfReader: React.FC<PdfReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onUpdateSettings,
  onTocReady,
  onSearchResults,
  onProgressChange,
}) => {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(doc.position?.page ?? 1);
  const [pageTexts, setPageTexts] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);
  const t = THEME_STYLES[settings.theme];

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = {
        dist: Math.hypot(dx, dy),
        startScale: settings.pdfScale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchStartRef.current.dist > 10) {
        const ratio = dist / pinchStartRef.current.dist;
        const nextScale = Math.min(
          2.4,
          Math.max(0.6, Number((pinchStartRef.current.startScale * ratio).toFixed(2)))
        );
        if (Math.abs(nextScale - settings.pdfScale) >= 0.08) {
          onUpdateSettings({ ...settings, pdfScale: nextScale });
        }
      }
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
  };

  useEffect(() => {
    let active = true;
    let loadedPdf: pdfjsLib.PDFDocumentProxy | null = null;
    setLoading(true);
    setError(null);

    doc.data
      .arrayBuffer()
      .then(async (buf) => {
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
        const pdf = await loadingTask.promise;
        if (!active) {
          pdf.destroy();
          return;
        }
        loadedPdf = pdf;
        setPdfDoc(pdf);
        setNumPages(pdf.numPages);
        const initialPage = Math.min(Math.max(1, doc.position?.page ?? 1), pdf.numPages);
        setCurrentPage(initialPage);

        // Extract outline or build page index
        const outline = await pdf.getOutline().catch(() => null);
        if (outline && outline.length > 0) {
          const tocItems: TocItem[] = [];
          for (let i = 0; i < outline.length; i++) {
            const item = outline[i];
            let pageNum = 1;
            try {
              if (typeof item.dest === 'string') {
                const dest = await pdf.getDestination(item.dest);
                if (dest?.[0]) {
                  pageNum = (await pdf.getPageIndex(dest[0])) + 1;
                }
              } else if (Array.isArray(item.dest) && item.dest[0]) {
                pageNum = (await pdf.getPageIndex(item.dest[0])) + 1;
              }
            } catch {
              pageNum = 1;
            }
            tocItems.push({
              id: `pdf-toc-${i}`,
              title: item.title,
              level: 1,
              page: pageNum,
            });
          }
          onTocReady(tocItems);
        } else {
          onTocReady(
            Array.from({ length: pdf.numPages }, (_, i) => ({
              id: `pdf-page-${i + 1}`,
              title: `第 ${i + 1} 页`,
              level: 1,
              page: i + 1,
            }))
          );
        }

        // Extract text in background for full-text search (up to first 120 pages for responsiveness)
        const texts: string[] = [];
        const limit = Math.min(pdf.numPages, 120);
        for (let p = 1; p <= limit; p++) {
          if (!active) break;
          try {
            const page = await pdf.getPage(p);
            const tc = await page.getTextContent();
            const joined = tc.items
              .map((it) => ('str' in it ? it.str : ''))
              .join(' ')
              .replace(/\s+/g, ' ');
            texts.push(joined);
          } catch {
            texts.push('');
          }
        }
        if (active) {
          setPageTexts(texts);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'PDF 解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
      loadedPdf?.destroy();
    };
  }, [doc.id]);

  // Full-text search
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || pageTexts.length === 0) {
      onSearchResults([]);
      return;
    }
    const matches: SearchMatch[] = [];
    pageTexts.forEach((text, i) => {
      const lower = text.toLowerCase();
      const idx = lower.indexOf(q);
      if (idx !== -1 && matches.length < 80) {
        const start = Math.max(0, idx - 25);
        const end = Math.min(text.length, idx + q.length + 45);
        matches.push({
          id: `pdf-match-${i + 1}-${idx}`,
          label: `第 ${i + 1} 页`,
          snippet: text.slice(start, end),
          page: i + 1,
        });
      }
    });
    onSearchResults(matches);
  }, [searchQuery, pageTexts]);

  // Handle jump target
  useEffect(() => {
    if (!jumpTarget?.page || numPages === 0) return;
    const p = Math.max(1, Math.min(numPages, jumpTarget.page));
    setCurrentPage(p);
    if (settings.pdfViewMode === 'continuous') {
      pageRefs.current[p]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [jumpTarget?.nonce]);

  // Report reading progress
  useEffect(() => {
    if (numPages > 0) {
      onProgressChange(
        (currentPage / numPages) * 100,
        { page: currentPage, totalPages: numPages },
        `第 ${currentPage} / ${numPages} 页`
      );
    }
  }, [currentPage, numPages]);

  const handleScroll = () => {
    if (settings.pdfViewMode !== 'continuous' || !containerRef.current || numPages === 0) return;
    const scrollTop = containerRef.current.scrollTop;
    let visible = 1;
    for (let p = 1; p <= numPages; p++) {
      const node = pageRefs.current[p];
      if (node && node.offsetTop <= scrollTop + 180) {
        visible = p;
      }
    }
    if (visible !== currentPage) {
      setCurrentPage(visible);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-sm" style={{ color: t.muted }}>
        正在渲染 PDF 文档...
      </div>
    );
  }

  if (error || !pdfDoc) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-sm text-rose-500">
        PDF 加载失败：{error || '文件可能已损坏'}
      </div>
    );
  }

  const pagesToRender =
    settings.pdfViewMode === 'single'
      ? [currentPage]
      : Array.from({ length: numPages }, (_, i) => i + 1);

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ backgroundColor: t.bg, color: t.text }}>
      {/* PDF Quick Control Bar */}
      <div
        className="px-4 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
        style={{ backgroundColor: t.surface, borderColor: t.border }}
      >
        <div className="flex items-center gap-1.5">
          <button
            disabled={currentPage <= 1}
            onClick={() => {
              const p = Math.max(1, currentPage - 1);
              setCurrentPage(p);
              if (settings.pdfViewMode === 'continuous') {
                pageRefs.current[p]?.scrollIntoView({ behavior: 'smooth' });
              }
            }}
            className="p-1.5 rounded-lg border disabled:opacity-40"
            style={{ borderColor: t.border }}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-mono px-1.5">
            {currentPage} / {numPages}
          </span>
          <button
            disabled={currentPage >= numPages}
            onClick={() => {
              const p = Math.min(numPages, currentPage + 1);
              setCurrentPage(p);
              if (settings.pdfViewMode === 'continuous') {
                pageRefs.current[p]?.scrollIntoView({ behavior: 'smooth' });
              }
            }}
            className="p-1.5 rounded-lg border disabled:opacity-40"
            style={{ borderColor: t.border }}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() =>
              onUpdateSettings({
                ...settings,
                pdfCropMargins: !settings.pdfCropMargins,
              })
            }
            className="px-2 py-1 rounded-lg border text-[11px] font-medium"
            style={{
              borderColor: settings.pdfCropMargins ? t.accent : t.border,
              backgroundColor: settings.pdfCropMargins ? `${t.accent}18` : 'transparent',
              color: settings.pdfCropMargins ? t.accent : t.text,
            }}
            title="智能裁切页面四周白边并放大正文"
          >
            去白边
          </button>
          <button
            onClick={() =>
              onUpdateSettings({
                ...settings,
                pdfScale: Math.max(0.6, Number((settings.pdfScale - 0.15).toFixed(2))),
              })
            }
            className="p-1.5 rounded-lg border"
            style={{ borderColor: t.border }}
            title="缩小"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono w-11 text-center">{Math.round(settings.pdfScale * 100)}%</span>
          <button
            onClick={() =>
              onUpdateSettings({
                ...settings,
                pdfScale: Math.min(2.4, Number((settings.pdfScale + 0.15).toFixed(2))),
              })
            }
            className="p-1.5 rounded-lg border"
            style={{ borderColor: t.border }}
            title="放大"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pages Viewport (supports 2-finger pinch-to-zoom) */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 overflow-auto p-4 sm:p-6 space-y-6"
      >
        {pagesToRender.map((pageNum) => (
          <div
            key={pageNum}
            ref={(el) => {
              pageRefs.current[pageNum] = el;
            }}
          >
            <PdfPageCanvas
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              scale={settings.pdfScale}
              darkTheme={isDarkTheme(settings.theme)}
              invertDark={Boolean(settings.pdfInvertDark)}
              cropMargins={Boolean(settings.pdfCropMargins)}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
