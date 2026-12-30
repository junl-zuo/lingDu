import React, { useEffect, useMemo, useState } from 'react';
import { Bookmark as BookmarkIcon, Highlighter, Search, Trash2, X } from 'lucide-react';
import { db } from '../db/database';
import {
  THEME_STYLES,
  type BookDocument,
  type Bookmark,
  type Highlight,
  type ReadingTheme,
} from '../types/reader';

interface AllNotesModalProps {
  open: boolean;
  theme: ReadingTheme;
  documents: BookDocument[];
  onClose: () => void;
  onOpenDoc: (doc: BookDocument) => void;
}

const HL_DOT: Record<Highlight['color'], string> = {
  amber: 'bg-amber-400',
  emerald: 'bg-emerald-400',
  sky: 'bg-sky-400',
  rose: 'bg-rose-400',
};

export const AllNotesModal: React.FC<AllNotesModalProps> = ({
  open,
  theme,
  documents,
  onClose,
  onOpenDoc,
}) => {
  const [tab, setTab] = useState<'highlights' | 'bookmarks'>('highlights');
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [query, setQuery] = useState('');

  const t = THEME_STYLES[theme];

  const docMap = useMemo(() => {
    const m = new Map<string, BookDocument>();
    documents.forEach((d) => m.set(d.id, d));
    return m;
  }, [documents]);

  const loadAll = async () => {
    const [hls, bms] = await Promise.all([
      db.highlights.orderBy('createdAt').reverse().toArray(),
      db.bookmarks.orderBy('createdAt').reverse().toArray(),
    ]);
    setHighlights(hls);
    setBookmarks(bms);
  };

  useEffect(() => {
    if (open) loadAll();
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredHighlights = highlights.filter((h) => {
    if (!q) return true;
    const title = docMap.get(h.docId)?.title || '';
    return (
      h.text.toLowerCase().includes(q) ||
      h.note.toLowerCase().includes(q) ||
      title.toLowerCase().includes(q)
    );
  });

  const filteredBookmarks = bookmarks.filter((b) => {
    if (!q) return true;
    const title = docMap.get(b.docId)?.title || '';
    return (
      b.title.toLowerCase().includes(q) ||
      b.excerpt.toLowerCase().includes(q) ||
      title.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[82vh] sm:h-[75vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden safe-bottom"
        style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-400/35" />
        </div>

        <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: t.border }}>
          <div>
            <h2 className="font-bold text-base">全部笔记与书签</h2>
            <p className="text-[11px]" style={{ color: t.muted }}>
              汇总全书架 {highlights.length} 条批注 · {bookmarks.length} 个书签
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-500/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 space-y-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ backgroundColor: t.bg }}>
            <button
              onClick={() => setTab('highlights')}
              className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: tab === 'highlights' ? t.surface : 'transparent',
                color: tab === 'highlights' ? t.accent : t.muted,
              }}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>高亮批注 ({highlights.length})</span>
            </button>
            <button
              onClick={() => setTab('bookmarks')}
              className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: tab === 'bookmarks' ? t.surface : 'transparent',
                color: tab === 'bookmarks' ? t.accent : t.muted,
              }}
            >
              <BookmarkIcon className="w-3.5 h-3.5" />
              <span>书签 ({bookmarks.length})</span>
            </button>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: t.muted }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索批注原文、想法或书名..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-3 space-y-2.5">
          {tab === 'highlights' ? (
            filteredHighlights.length === 0 ? (
              <p className="text-center py-16 text-xs" style={{ color: t.muted }}>
                暂无高亮或批注记录
              </p>
            ) : (
              filteredHighlights.map((hl) => {
                const book = docMap.get(hl.docId);
                return (
                  <div
                    key={hl.id}
                    onClick={() => {
                      if (book) {
                        onClose();
                        onOpenDoc(book);
                      }
                    }}
                    className="p-3.5 rounded-2xl border cursor-pointer space-y-1.5 hover:opacity-90"
                    style={{ backgroundColor: t.bg, borderColor: t.border }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${HL_DOT[hl.color]}`} />
                        <span className="text-[11px] font-semibold truncate" style={{ color: t.accent }}>
                          《{book?.title || '已删除文档'}》
                        </span>
                      </div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await db.highlights.delete(hl.id);
                          loadAll();
                        }}
                        className="p-1 rounded hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <blockquote className="text-xs italic pl-2.5 border-l-2 border-amber-400 line-clamp-3">
                      “{hl.text}”
                    </blockquote>
                    {hl.note && <p className="text-xs font-medium">{hl.note}</p>}
                  </div>
                );
              })
            )
          ) : filteredBookmarks.length === 0 ? (
            <p className="text-center py-16 text-xs" style={{ color: t.muted }}>
              暂无书签记录
            </p>
          ) : (
            filteredBookmarks.map((bm) => {
              const book = docMap.get(bm.docId);
              return (
                <div
                  key={bm.id}
                  onClick={() => {
                    if (book) {
                      onClose();
                      onOpenDoc(book);
                    }
                  }}
                  className="p-3.5 rounded-2xl border cursor-pointer space-y-1 hover:opacity-90"
                  style={{ backgroundColor: t.bg, borderColor: t.border }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold truncate" style={{ color: t.accent }}>
                      《{book?.title || '已删除文档'}》 · {bm.title}
                    </span>
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        await db.bookmarks.delete(bm.id);
                        loadAll();
                      }}
                      className="p-1 rounded hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {bm.excerpt && (
                    <p className="text-xs line-clamp-2" style={{ color: t.muted }}>
                      {bm.excerpt}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
