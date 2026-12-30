import React from 'react';
import {
  Bookmark as BookmarkIcon,
  Highlighter,
  ListTree,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  THEME_STYLES,
  type Bookmark,
  type Highlight,
  type ReadingTheme,
  type SearchMatch,
  type TocItem,
} from '../types/reader';

export type SidebarTab = 'toc' | 'bookmarks' | 'highlights' | 'search';

interface ReaderSidebarProps {
  open: boolean;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  onClose: () => void;
  theme: ReadingTheme;
  toc: TocItem[];
  bookmarks: Bookmark[];
  highlights: Highlight[];
  searchQuery: string;
  searchResults: SearchMatch[];
  onSearchChange: (q: string) => void;
  onSelectToc: (item: TocItem) => void;
  onSelectBookmark: (bm: Bookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onSelectHighlight: (hl: Highlight) => void;
  onDeleteHighlight: (id: string) => void;
  onSelectSearchResult: (match: SearchMatch) => void;
}

const HL_DOT: Record<Highlight['color'], string> = {
  amber: 'bg-amber-400',
  emerald: 'bg-emerald-400',
  sky: 'bg-sky-400',
  rose: 'bg-rose-400',
};

export const ReaderSidebar: React.FC<ReaderSidebarProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  theme,
  toc,
  bookmarks,
  highlights,
  searchQuery,
  searchResults,
  onSearchChange,
  onSelectToc,
  onSelectBookmark,
  onDeleteBookmark,
  onSelectHighlight,
  onDeleteHighlight,
  onSelectSearchResult,
}) => {
  const t = THEME_STYLES[theme];

  if (!open) return null;

  const tabs: { id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { id: 'toc', label: '目录', icon: ListTree, count: toc.length },
    { id: 'bookmarks', label: '书签', icon: BookmarkIcon, count: bookmarks.length },
    { id: 'highlights', label: '批注', icon: Highlighter, count: highlights.length },
    { id: 'search', label: '搜索', icon: Search },
  ];

  const panelContent = (
    <div
      className="h-full flex flex-col border-r"
      style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
    >
      {/* Header & Tabs */}
      <div className="p-3 border-b space-y-2.5 shrink-0" style={{ borderColor: t.border }}>
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sm">文档导航与笔记</span>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-500/10 transition-colors"
            aria-label="收起侧栏"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl" style={{ backgroundColor: t.bg }}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className="flex flex-col items-center justify-center py-1.5 rounded-lg text-[11px] font-medium transition-all"
                style={{
                  backgroundColor: active ? t.surface : 'transparent',
                  color: active ? t.accent : t.muted,
                }}
              >
                <Icon className="w-3.5 h-3.5 mb-0.5" />
                <span>
                  {tab.label}
                  {tab.count ? `(${tab.count})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeTab === 'toc' && (
          <>
            {toc.length === 0 ? (
              <p className="text-xs text-center py-10" style={{ color: t.muted }}>
                当前文档未检测到章节或标题目录
              </p>
            ) : (
              toc.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onSelectToc(item)}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs hover:bg-slate-500/10 transition-colors truncate"
                  style={{ paddingLeft: `${12 + Math.min(item.level - 1, 3) * 14}px` }}
                  title={item.title}
                >
                  {item.title}
                </button>
              ))
            )}
          </>
        )}

        {activeTab === 'bookmarks' && (
          <>
            {bookmarks.length === 0 ? (
              <p className="text-xs text-center py-10" style={{ color: t.muted }}>
                暂无书签，点击顶部书签按钮即可添加
              </p>
            ) : (
              bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  onClick={() => onSelectBookmark(bm)}
                  className="p-3 rounded-xl border cursor-pointer hover:opacity-90 transition-opacity space-y-1"
                  style={{ borderColor: t.border, backgroundColor: t.bg }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{bm.title}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBookmark(bm.id);
                      }}
                      className="p-1 rounded hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {bm.excerpt && (
                    <p className="text-[11px] line-clamp-2" style={{ color: t.muted }}>
                      {bm.excerpt}
                    </p>
                  )}
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'highlights' && (
          <>
            {highlights.length === 0 ? (
              <p className="text-xs text-center py-10" style={{ color: t.muted }}>
                在正文中选中文字，即可添加高亮与批注
              </p>
            ) : (
              highlights.map((hl) => (
                <div
                  key={hl.id}
                  onClick={() => onSelectHighlight(hl)}
                  className="p-3 rounded-xl border cursor-pointer space-y-1.5"
                  style={{ borderColor: t.border, backgroundColor: t.bg }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${HL_DOT[hl.color]}`} />
                      <span className="text-[10px]" style={{ color: t.muted }}>
                        {new Date(hl.createdAt).toLocaleString('zh-CN')}
                      </span>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteHighlight(hl.id);
                      }}
                      className="p-1 rounded hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <blockquote className="text-xs italic line-clamp-3 pl-2 border-l-2 border-amber-400">
                    “{hl.text}”
                  </blockquote>
                  {hl.note && (
                    <p className="text-xs font-medium pt-0.5">{hl.note}</p>
                  )}
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'search' && (
          <div className="space-y-3">
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: t.muted }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="输入关键词全文搜索..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
              />
            </div>

            {searchQuery.trim() && (
              <div className="text-[11px]" style={{ color: t.muted }}>
                找到 {searchResults.length} 处匹配
              </div>
            )}

            <div className="space-y-1.5">
              {searchResults.map((match) => (
                <button
                  key={match.id}
                  onClick={() => onSelectSearchResult(match)}
                  className="w-full text-left p-2.5 rounded-xl border hover:opacity-90 space-y-1"
                  style={{ borderColor: t.border, backgroundColor: t.bg }}
                >
                  <div className="text-[11px] font-semibold" style={{ color: t.accent }}>
                    {match.label}
                  </div>
                  <div className="text-xs line-clamp-2" style={{ color: t.text }}>
                    {match.snippet}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Tablet/Desktop Persistent Split-View Panel */}
      <aside className="hidden lg:block w-80 shrink-0 h-full">{panelContent}</aside>

      {/* Mobile Native Bottom Sheet Drawer */}
      <div
        className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-slate-950/45 backdrop-blur-xs"
        onClick={onClose}
      >
        <div
          className="w-full h-[78vh] rounded-t-3xl overflow-hidden shadow-2xl flex flex-col safe-bottom"
          style={{ backgroundColor: t.surface }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="pt-2.5 pb-1 flex justify-center shrink-0" style={{ backgroundColor: t.surface }}>
            <div className="w-10 h-1 rounded-full bg-slate-400/40" />
          </div>
          <div className="flex-1 min-h-0">{panelContent}</div>
        </div>
      </div>
    </>
  );
};
