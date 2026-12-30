import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Feather,
  FolderPlus,
  Heart,
  LayoutGrid,
  Link2,
  List,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Trash2,
  Unlock,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AppWorkspace,
  BookDocument,
  DocFormat,
  ReadingTheme,
} from '../types/reader';
import { THEME_STYLES } from '../types/reader';
import { formatFileSize } from '../db/database';
import { LingDuLogo } from './LingDuLogo';

interface BookshelfViewProps {
  documents: BookDocument[];
  workspace: AppWorkspace;
  onWorkspaceChange: (ws: AppWorkspace) => void;
  theme: ReadingTheme;
  onOpenDoc: (doc: BookDocument) => void;
  onOpenImport: (tab?: 'local' | 'wechat' | 'url' | 'wifi') => void;
  onOpenSettings: () => void;
  onOpenLingBiSync: () => void;
  onCreateCreatorBook: () => void;
  privateUnlocked: boolean;
  onTogglePrivateShelf: () => void;
  onUpdateDocMeta: (docId: string, patch: Partial<BookDocument>) => void;
  onDropFiles: (files: FileList) => void;
  onToggleFavorite: (doc: BookDocument) => void;
  onShareDoc: (doc: BookDocument) => void;
  onExportTxt: (doc: BookDocument) => void;
  onCheckUpdate: (doc: BookDocument) => void;
  onDeleteDoc: (doc: BookDocument) => void;
  onBatchDeleteDocs: (docIds: string[]) => void;
  onBatchUpdateMeta: (docIds: string[], patch: Partial<BookDocument>) => void;
}

/**
 * Refined Editorial / Morandi / Cloth-bound book cover palettes
 * (Inspired by Apple Books & WeRead — calm, literary, tactile, zero harsh neon).
 */
const EDITORIAL_COVER: Record<
  DocFormat,
  {
    label: string;
    bg: string;
    text: string;
    subtext: string;
    border: string;
    spine: string;
    accentLine: string;
  }
> = {
  txt: {
    label: 'TXT',
    bg: 'linear-gradient(155deg, #f6efe3 0%, #eae0cd 100%)',
    text: '#3b2e20',
    subtext: '#8b7358',
    border: 'rgba(139, 115, 88, 0.22)',
    spine: 'rgba(120, 96, 70, 0.14)',
    accentLine: '#b08968',
  },
  md: {
    label: 'MARKDOWN',
    bg: 'linear-gradient(155deg, #2b3448 0%, #1d2434 100%)',
    text: '#f3f4f8',
    subtext: '#9aa5be',
    border: 'rgba(255, 255, 255, 0.10)',
    spine: 'rgba(0, 0, 0, 0.28)',
    accentLine: '#8fa3d4',
  },
  pdf: {
    label: 'PDF',
    bg: 'linear-gradient(155deg, #5c2b32 0%, #3d1c22 100%)',
    text: '#faf3f3',
    subtext: '#d5a8ae',
    border: 'rgba(255, 255, 255, 0.10)',
    spine: 'rgba(0, 0, 0, 0.28)',
    accentLine: '#d68c96',
  },
  docx: {
    label: 'WORD',
    bg: 'linear-gradient(155deg, #263f59 0%, #1a2c40 100%)',
    text: '#f0f5fa',
    subtext: '#99b4cf',
    border: 'rgba(255, 255, 255, 0.10)',
    spine: 'rgba(0, 0, 0, 0.26)',
    accentLine: '#7ba7d4',
  },
  xlsx: {
    label: 'EXCEL',
    bg: 'linear-gradient(155deg, #27423a 0%, #1a2e28 100%)',
    text: '#eef6f3',
    subtext: '#96b9ae',
    border: 'rgba(255, 255, 255, 0.10)',
    spine: 'rgba(0, 0, 0, 0.26)',
    accentLine: '#78b5a2',
  },
  vsbook: {
    label: '灵笔书包',
    bg: 'linear-gradient(155deg, #1d1838 0%, #110e24 100%)',
    text: '#f2efff',
    subtext: '#9c93c9',
    border: 'rgba(139, 107, 255, 0.30)',
    spine: 'rgba(56, 232, 255, 0.18)',
    accentLine: '#38e8ff',
  },
  epub: {
    label: 'EPUB',
    bg: 'linear-gradient(155deg, #3c334a 0%, #262030 100%)',
    text: '#f5f1fa',
    subtext: '#b8aacf',
    border: 'rgba(255, 255, 255, 0.12)',
    spine: 'rgba(0, 0, 0, 0.28)',
    accentLine: '#c5a3f5',
  },
  pptx: {
    label: 'PPT',
    bg: 'linear-gradient(155deg, #613525 0%, #402116 100%)',
    text: '#fcf4f0',
    subtext: '#dbb09e',
    border: 'rgba(255, 255, 255, 0.12)',
    spine: 'rgba(0, 0, 0, 0.28)',
    accentLine: '#f09a75',
  },
  html: {
    label: 'HTML',
    bg: 'linear-gradient(155deg, #274454 0%, #192d38 100%)',
    text: '#eef7fb',
    subtext: '#9bc0d4',
    border: 'rgba(255, 255, 255, 0.12)',
    spine: 'rgba(0, 0, 0, 0.28)',
    accentLine: '#6ec4e8',
  },
};

const SOURCE_LABELS: Record<BookDocument['source'], string> = {
  local: '本地导入',
  wifi: 'Wi-Fi 传书',
  url: '网络链接',
  sample: '内置精选',
};

const BookCoverCard: React.FC<{
  doc: BookDocument;
  size?: 'sm' | 'md';
}> = ({ doc, size = 'md' }) => {
  const c = EDITORIAL_COVER[doc.format];
  const isSmall = size === 'sm';

  if (doc.coverDataUrl) {
    return (
      <div
        className={`relative overflow-hidden select-none ${
          isSmall
            ? 'w-14 h-[74px] rounded-r-md rounded-l-[2px]'
            : 'aspect-[3/4] w-full rounded-r-lg rounded-l-[3px]'
        }`}
        style={{
          boxShadow:
            '0 6px 16px -4px rgba(15, 23, 42, 0.18), 0 2px 5px -1px rgba(15, 23, 42, 0.08)',
        }}
      >
        <img src={doc.coverDataUrl} alt={doc.title} className="w-full h-full object-cover" />
        <div
          className={`absolute inset-y-0 left-0 ${isSmall ? 'w-1.5' : 'w-2.5'}`}
          style={{
            background: 'rgba(0,0,0,0.18)',
            borderRight: '1px solid rgba(255,255,255,0.2)',
          }}
        />
        {!isSmall && doc.favorite && doc.format !== 'vsbook' && (
          <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-400 absolute top-2 right-2 drop-shadow" />
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between select-none ${
        isSmall
          ? 'w-14 h-[74px] rounded-r-md rounded-l-[2px] p-1.5'
          : 'aspect-[3/4] w-full rounded-r-lg rounded-l-[3px] p-3'
      }`}
      style={{
        background: c.bg,
        color: c.text,
        boxShadow:
          '0 6px 16px -4px rgba(15, 23, 42, 0.18), 0 2px 5px -1px rgba(15, 23, 42, 0.08)',
        border: `1px solid ${c.border}`,
      }}
    >
      {/* Subtle left cloth book spine + highlight crease */}
      <div
        className={`absolute inset-y-0 left-0 ${isSmall ? 'w-1.5' : 'w-2.5'}`}
        style={{
          background: c.spine,
          borderRight: '1px solid rgba(255,255,255,0.14)',
        }}
      />

      {/* Inner editorial hairline frame (only on full shelf cover) */}
      {!isSmall && (
        <div
          className="absolute inset-2 left-3.5 rounded-[3px] pointer-events-none"
          style={{ border: `1px solid ${c.border}` }}
        />
      )}

      {/* Top accent line + favorite heart */}
      <div className={`flex items-center justify-between z-10 ${isSmall ? 'pl-1' : 'pl-2 pt-0.5'}`}>
        <span
          className="block rounded-full"
          style={{
            width: isSmall ? 12 : 18,
            height: 2,
            backgroundColor: c.accentLine,
          }}
        />
        {!isSmall && doc.favorite && doc.format !== 'vsbook' && (
          <Heart className="w-3 h-3 fill-rose-400 text-rose-400" />
        )}
      </div>

      {/* Editorial Serif Title */}
      <div className={`z-10 my-auto ${isSmall ? 'pl-1' : 'pl-2 pr-1'}`}>
        <div
          className={`font-book-serif font-bold tracking-wide leading-snug ${
            isSmall ? 'text-[9px] line-clamp-2' : 'text-[13px] sm:text-sm line-clamp-3'
          }`}
        >
          {doc.title}
        </div>
      </div>

      {/* Minimalist Bottom Format Stamp */}
      <div className={`z-10 flex items-center justify-between ${isSmall ? 'pl-1' : 'pl-2 pb-0.5'}`}>
        <span
          className={`font-mono tracking-[0.14em] uppercase ${
            isSmall ? 'text-[7px]' : 'text-[9px]'
          }`}
          style={{ color: c.subtext }}
        >
          {c.label}
        </span>
      </div>
    </div>
  );
};

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  documents,
  workspace,
  onWorkspaceChange,
  theme,
  onOpenDoc,
  onOpenImport,
  onOpenSettings,
  onOpenLingBiSync,
  onCreateCreatorBook,
  privateUnlocked,
  onTogglePrivateShelf,
  onUpdateDocMeta,
  onDropFiles,
  onToggleFavorite,
  onShareDoc,
  onExportTxt,
  onCheckUpdate,
  onDeleteDoc,
  onBatchDeleteDocs,
  onBatchUpdateMeta,
}) => {
  const isCreator = workspace === 'creator';
  const [filter, setFilter] = useState<'all' | 'favorite' | DocFormat>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');

  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [viewStyle, setViewStyle] = useState<'shelf' | 'list'>('shelf');
  const [actionDoc, setActionDoc] = useState<BookDocument | null>(null);
  const [dragging, setDragging] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchFolderOpen, setBatchFolderOpen] = useState(false);
  const [batchFolderInput, setBatchFolderInput] = useState('');
  const [renameDoc, setRenameDoc] = useState<BookDocument | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const t = THEME_STYLES[theme];

  const visiblePool = useMemo(
    () =>
      documents.filter((d) => {
        const matchesSpace = isCreator ? d.format === 'vsbook' : d.format !== 'vsbook';
        if (!matchesSpace) return false;
        return privateUnlocked ? Boolean(d.isPrivate) : !d.isPrivate;
      }),
    [documents, privateUnlocked, isCreator]
  );

  const folders = useMemo(() => {
    const set = new Set<string>();
    visiblePool.forEach((d) => {
      if (d.folder?.trim()) set.add(d.folder.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [visiblePool]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      all: visiblePool.length,
      favorite: visiblePool.filter((d) => d.favorite).length,
      txt: 0,
      epub: 0,
      md: 0,
      pdf: 0,
      docx: 0,
      pptx: 0,
      xlsx: 0,
      html: 0,
      vsbook: 0,
    };
    visiblePool.forEach((d) => {
      map[d.format] = (map[d.format] || 0) + 1;
    });
    return map;
  }, [visiblePool]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visiblePool
      .filter((doc) => {
        if (selectedFolder !== 'all' && (doc.folder || '') !== selectedFolder) return false;
        if (!isCreator && filter === 'favorite' && !doc.favorite) return false;
        if (filter !== 'all' && filter !== 'favorite' && doc.format !== filter) return false;
        if (q && !doc.title.toLowerCase().includes(q) && !doc.fileName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }, [visiblePool, selectedFolder, filter, search]);

  const handleMoveFolder = (doc: BookDocument) => {
    const nextFolder = window.prompt(
      '输入分组文件夹名称（留空则移回未分组，例如：在写稿件 / 工作文档）：',
      doc.folder || ''
    );
    if (nextFolder === null) return;
    onUpdateDocMeta(doc.id, { folder: nextFolder.trim() || undefined });
  };

  const navItems: { id: 'all' | 'favorite' | DocFormat; label: string }[] = isCreator
    ? [{ id: 'all', label: '灵笔书库' }]
    : [
        { id: 'all', label: '全部' },
        { id: 'favorite', label: '收藏' },
        { id: 'epub', label: 'EPUB' },
        { id: 'txt', label: 'TXT' },
        { id: 'md', label: 'Markdown' },
        { id: 'pdf', label: 'PDF' },
        { id: 'docx', label: 'Word' },
        { id: 'pptx', label: 'PPT' },
        { id: 'xlsx', label: 'Excel' },
        { id: 'html', label: '网页' },
      ];

  return (
    <div
      className="h-full flex flex-col lg:flex-row overflow-hidden transition-colors duration-200 select-none"
      style={{ backgroundColor: t.bg, color: t.text }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Tablet / Desktop Left Sidebar Rail */}
      <aside
        className="hidden lg:flex lg:w-64 shrink-0 flex-col border-r p-4 gap-5"
        style={{ backgroundColor: t.surface, borderColor: t.border }}
      >
        <div className="flex items-center gap-3 px-2 pt-2">
          <LingDuLogo className="w-9 h-9 shrink-0 rounded-xl shadow-xs" />
          <div>
            <h1 className="font-bold text-base tracking-tight leading-tight">灵读</h1>
            <p className="text-[11px]" style={{ color: t.muted }}>
              {isCreator ? '灵笔创作联动空间' : '常规全格式阅读器'}
            </p>
          </div>
        </div>

        {/* Strict Workspace Switcher (Desktop/Tablet) */}
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-xl"
          style={{ backgroundColor: t.bg }}
        >
          <button
            onClick={() => {
              onWorkspaceChange('standard');
              setFilter('all');
            }}
            className="py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
            style={{
              backgroundColor: !isCreator ? t.surface : 'transparent',
              color: !isCreator ? t.accent : t.muted,
            }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>常规阅读</span>
          </button>
          <button
            onClick={() => {
              onWorkspaceChange('creator');
              setFilter('all');
            }}
            className="py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
            style={{
              backgroundColor: isCreator ? t.surface : 'transparent',
              color: isCreator ? t.accent : t.muted,
            }}
          >
            <Feather className="w-3.5 h-3.5" />
            <span>灵笔创作</span>
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setFilter(item.id)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors"
                style={{
                  backgroundColor: active ? `${t.accent}14` : 'transparent',
                  color: active ? t.accent : t.text,
                }}
              >
                <span>{item.label}</span>
                <span className="text-xs font-mono" style={{ color: active ? t.accent : t.muted }}>
                  {counts[item.id] ?? 0}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 pt-3 border-t" style={{ borderColor: t.border }}>
          {isCreator ? (
            <>
              <button
                onClick={onOpenLingBiSync}
                className="w-full py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: t.accent,
                  color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>灵笔直连双向互传</span>
              </button>
              <button
                onClick={onCreateCreatorBook}
                className="w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-80"
                style={{ borderColor: t.border }}
              >
                <Plus className="w-4 h-4" />
                <span>新建创作书本</span>
              </button>
            </>
          ) : (
            <button
              onClick={() => onOpenImport('local')}
              className="w-full py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: t.accent,
                color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
              }}
            >
              <Plus className="w-4 h-4" />
              <span>导入文档</span>
            </button>
          )}
          <button
            onClick={onOpenSettings}
            className="w-full py-2.5 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 hover:opacity-80"
            style={{ borderColor: t.border }}
          >
            <Settings className="w-4 h-4" />
            <span>设置</span>
          </button>
          {!isCreator && (
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => onOpenImport('wechat')}
                className="py-2 rounded-xl border text-[11px] font-medium flex flex-col items-center gap-1 hover:opacity-80"
                style={{ borderColor: t.border }}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                <span>微信</span>
              </button>
              <button
                onClick={() => onOpenImport('url')}
                className="py-2 rounded-xl border text-[11px] font-medium flex flex-col items-center gap-1 hover:opacity-80"
                style={{ borderColor: t.border }}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>链接</span>
              </button>
              <button
                onClick={() => onOpenImport('wifi')}
                className="py-2 rounded-xl border text-[11px] font-medium flex flex-col items-center gap-1 hover:opacity-80"
                style={{ borderColor: t.border }}
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Wi-Fi</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Mobile / Tablet Bookshelf */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Clean Editorial Mobile Header */}
        <header
          className="safe-top px-4 lg:px-8 pt-3.5 pb-0 shrink-0 flex flex-col gap-3"
          style={{ backgroundColor: t.surface, borderBottom: `1px solid ${t.border}` }}
        >
          <div className="flex items-center justify-between gap-2 pb-1">
            {!searchOpen ? (
              <>
                <div className="flex items-center gap-2">
                  <LingDuLogo className="w-7 h-7 rounded-[9px] lg:hidden shrink-0" />
                  {/* Mobile Top Segmented Space Switcher */}
                  <div
                    className="inline-flex lg:hidden items-center p-0.5 rounded-xl"
                    style={{ backgroundColor: t.bg }}
                  >
                    <button
                      onClick={() => {
                        onWorkspaceChange('standard');
                        setFilter('all');
                      }}
                      className="px-2.5 py-1 rounded-[9px] text-xs font-semibold whitespace-nowrap transition-all"
                      style={{
                        backgroundColor: !isCreator ? t.surface : 'transparent',
                        color: !isCreator ? t.text : t.muted,
                      }}
                    >
                      常规阅读
                    </button>
                    <button
                      onClick={() => {
                        onWorkspaceChange('creator');
                        setFilter('all');
                      }}
                      className="px-2.5 py-1 rounded-[9px] text-xs font-semibold whitespace-nowrap transition-all"
                      style={{
                        backgroundColor: isCreator ? t.surface : 'transparent',
                        color: isCreator ? t.accent : t.muted,
                      }}
                    >
                      灵笔创作
                    </button>
                  </div>
                  <h1 className="hidden lg:block font-bold text-[19px] tracking-tight">
                    {privateUnlocked ? '私密书架' : isCreator ? '灵笔创作空间' : '常规书架'}
                  </h1>
                  <span
                    className="hidden sm:inline text-xs font-mono px-1.5 py-0.5 rounded-md"
                    style={{ backgroundColor: t.bg, color: t.muted }}
                  >
                    {visiblePool.length}
                  </span>
                </div>

                <div className="flex items-center gap-0.5">
                  {privateUnlocked && (
                    <button
                      onClick={onTogglePrivateShelf}
                      className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-500/10 active:scale-95 transition-all"
                      style={{ color: t.accent }}
                      title="退出私密书架"
                    >
                      <Unlock className="w-[17px] h-[17px]" />
                    </button>
                  )}
                  {!isCreator && filteredDocs.length > 0 && (
                    <button
                      onClick={() => {
                        setBatchMode((v) => !v);
                        setSelectedIds([]);
                      }}
                      className="px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 hover:bg-slate-500/10 active:scale-95 transition-all"
                      style={{
                        color: batchMode ? t.accent : t.muted,
                        backgroundColor: batchMode ? `${t.accent}14` : 'transparent',
                      }}
                      aria-label="批量管理"
                    >
                      {batchMode ? '完成' : '管理'}
                    </button>
                  )}
                  <button
                    onClick={() => setSearchOpen(true)}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-500/10 active:scale-95 transition-all"
                    aria-label="搜索"
                  >
                    <Search className="w-[17px] h-[17px]" />
                  </button>
                  <button
                    onClick={() => setViewStyle((v) => (v === 'shelf' ? 'list' : 'shelf'))}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-500/10 active:scale-95 transition-all"
                    aria-label="切换视图"
                  >
                    {viewStyle === 'shelf' ? (
                      <List className="w-[17px] h-[17px]" />
                    ) : (
                      <LayoutGrid className="w-[17px] h-[17px]" />
                    )}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 w-full pb-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: t.muted }}
                  />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索书名或文件名..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-violet-500/40"
                    style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
                  />
                </div>
                <button
                  onClick={() => {
                    setSearch('');
                    setSearchOpen(false);
                  }}
                  className="px-2 py-1.5 text-xs font-medium"
                  style={{ color: t.muted }}
                >
                  取消
                </button>
              </div>
            )}
          </div>

          {/* Left: 全部 / 收藏 tabs; Right: Format Filter Dropdown (Mobile) */}
          {navItems.length > 1 && (() => {
            const formatItems = navItems.filter((i) => i.id !== 'all' && i.id !== 'favorite');
            const activeFormatItem = formatItems.find((i) => i.id === filter);
            return (
              <div className="flex lg:hidden items-center justify-between relative">
                <div className="flex items-center gap-5">
                  {(['all', 'favorite'] as const).map((tabId) => {
                    const active = filter === tabId;
                    const label = tabId === 'all' ? '全部' : '收藏';
                    return (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => {
                          setFilter(tabId);
                          setFilterMenuOpen(false);
                        }}
                        className="relative pb-2.5 text-[13px] whitespace-nowrap transition-colors"
                        style={{
                          color: active ? t.text : t.muted,
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        {label}
                        {active && (
                          <span
                            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-full"
                            style={{ backgroundColor: t.accent }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Far-Right Format Filter Dropdown */}
                <div className="relative pb-2">
                  <button
                    type="button"
                    onClick={() => setFilterMenuOpen((v) => !v)}
                    className="px-2.5 py-1 rounded-xl border text-xs font-medium flex items-center gap-1 active:scale-95 transition-transform"
                    style={{
                      backgroundColor: activeFormatItem ? `${t.accent}14` : t.bg,
                      borderColor: activeFormatItem ? t.accent : t.border,
                      color: activeFormatItem ? t.accent : t.muted,
                    }}
                  >
                    <span>{activeFormatItem ? activeFormatItem.label : '筛选'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        filterMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {filterMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setFilterMenuOpen(false)}
                      />
                      <div
                        className="absolute right-0 mt-1.5 w-40 rounded-2xl border shadow-2xl p-1.5 z-40 max-h-72 overflow-y-auto no-scrollbar space-y-0.5"
                        style={{
                          backgroundColor: t.surface,
                          borderColor: t.border,
                          color: t.text,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFilter('all');
                            setFilterMenuOpen(false);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between hover:bg-slate-500/10"
                          style={{
                            backgroundColor: !activeFormatItem ? `${t.accent}14` : 'transparent',
                            color: !activeFormatItem ? t.accent : t.text,
                            fontWeight: !activeFormatItem ? 600 : 400,
                          }}
                        >
                          <span>全部格式</span>
                          <span className="flex items-center gap-1.5">
                            <span className="text-[11px] font-mono opacity-65">
                              {counts.all ?? 0}
                            </span>
                            {!activeFormatItem && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                        {formatItems.map((item) => {
                          const active = filter === item.id;
                          const cnt = counts[item.id] ?? 0;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setFilter(item.id);
                                setFilterMenuOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between hover:bg-slate-500/10"
                              style={{
                                backgroundColor: active ? `${t.accent}14` : 'transparent',
                                color: active ? t.accent : t.text,
                                fontWeight: active ? 600 : 400,
                              }}
                            >
                              <span>{item.label}</span>
                              <span className="flex items-center gap-1.5">
                                <span className="text-[11px] font-mono opacity-65">{cnt}</span>
                                {active && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })()}
        </header>

        {/* Scrollable Bookshelf Body (Sorted by Recent Reading Order) */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-4 lg:px-8 py-4 space-y-4">
          {/* Private Shelf Active Indicator Banner */}
          {privateUnlocked && (
            <div
              className="px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: `${t.accent}12`,
                borderColor: `${t.accent}40`,
                color: t.text,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: t.accent }} />
                <span className="truncate font-medium">
                  当前在私密书架（仅显示已隐藏文档）
                </span>
              </div>
              <button
                onClick={onTogglePrivateShelf}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0"
                style={{ backgroundColor: t.surface, color: t.accent }}
              >
                退出返回
              </button>
            </div>
          )}
          {/* Folder Filter Pills (when user has created folders) */}
          {folders.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setSelectedFolder('all')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap border"
                style={{
                  borderColor: selectedFolder === 'all' ? t.accent : t.border,
                  color: selectedFolder === 'all' ? t.accent : t.muted,
                  backgroundColor: selectedFolder === 'all' ? `${t.accent}12` : t.surface,
                }}
              >
                全部分组
              </button>
              {folders.map((folder) => (
                <button
                  key={folder}
                  onClick={() => setSelectedFolder(folder)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap border"
                  style={{
                    borderColor: selectedFolder === folder ? t.accent : t.border,
                    color: selectedFolder === folder ? t.accent : t.muted,
                    backgroundColor: selectedFolder === folder ? `${t.accent}12` : t.surface,
                  }}
                >
                  📁 {folder}
                </button>
              ))}
            </div>
          )}

          {/* Book Grid / List */}
          {filteredDocs.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-14 px-4">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3.5"
                style={{ backgroundColor: `${t.accent}12`, color: t.accent }}
              >
                <BookOpen className="w-6 h-6" />
              </div>
              <p className="font-semibold text-[15px] mb-1.5">
                {isCreator ? '暂未拉取灵笔书本' : '书架暂无文档'}
              </p>
              <p className="text-xs mb-5 max-w-[240px] leading-relaxed" style={{ color: t.muted }}>
                {isCreator
                  ? '连接电脑端「灵笔」，一键拉取整本书籍到手机看稿与批注'
                  : '支持从本地、微信、链接或 Wi-Fi 导入 EPUB / TXT / MD / PDF / Word / Excel'}
              </p>
              <button
                onClick={() => (isCreator ? onOpenLingBiSync() : onOpenImport('local'))}
                className="px-6 py-2.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm active:scale-95 transition-transform"
                style={{
                  backgroundColor: t.accent,
                  color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                {isCreator ? <ArrowLeftRight className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
                <span>{isCreator ? '直连灵笔拉书' : '导入文档'}</span>
              </button>
            </div>
          ) : viewStyle === 'shelf' ? (
            /* Clean 3-Column Editorial Book Cover Grid */
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-6 pb-6">
              {filteredDocs.map((doc) => {
                const checked = selectedIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    onClick={() => (batchMode ? toggleSelectId(doc.id) : onOpenDoc(doc))}
                    className="group flex flex-col gap-2 cursor-pointer active:scale-[0.97] transition-transform relative"
                  >
                    <div className="relative">
                      <BookCoverCard doc={doc} size="md" />
                      {batchMode && (
                        <div
                          className="absolute top-2 right-2 w-6 h-6 rounded-full border-2 flex items-center justify-center shadow-md transition-all"
                          style={{
                            borderColor: checked ? t.accent : '#ffffffcc',
                            backgroundColor: checked ? t.accent : 'rgba(15,23,42,0.45)',
                            color: '#ffffff',
                          }}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      )}
                    </div>

                    <div className="flex items-start justify-between gap-1 px-0.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium line-clamp-1 leading-snug">
                          {doc.title}
                        </div>
                        <div className="text-[10.5px] mt-0.5" style={{ color: t.muted }}>
                          {doc.progress > 0 ? `已读 ${doc.progress}%` : '未读'}
                        </div>
                      </div>
                      {!batchMode && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionDoc(doc);
                          }}
                          className="p-1 -mr-1 rounded-md hover:bg-slate-500/10 shrink-0 opacity-60 hover:opacity-100"
                          style={{ color: t.muted }}
                          aria-label="更多操作"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Clean Mobile List View */
            <div className="space-y-2.5 pb-6">
              {filteredDocs.map((doc) => {
                const checked = selectedIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    onClick={() => (batchMode ? toggleSelectId(doc.id) : onOpenDoc(doc))}
                    className="rounded-2xl border p-3 flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition-transform"
                    style={{
                      backgroundColor: t.surface,
                      borderColor: batchMode && checked ? t.accent : t.border,
                    }}
                  >
                    {batchMode && (
                      <div
                        className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                        style={{
                          borderColor: checked ? t.accent : t.border,
                          backgroundColor: checked ? t.accent : 'transparent',
                          color: '#ffffff',
                        }}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </div>
                    )}
                    <BookCoverCard doc={doc} size="sm" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-medium text-sm truncate">{doc.title}</div>
                      <div className="text-[11px] flex items-center gap-2" style={{ color: t.muted }}>
                        <span>{doc.progress > 0 ? `已读 ${doc.progress}%` : '未读'}</span>
                        <span>·</span>
                        <span>{formatFileSize(doc.size)}</span>
                        <span>·</span>
                        <span>{SOURCE_LABELS[doc.source]}</span>
                      </div>
                    </div>
                    {!batchMode && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionDoc(doc);
                        }}
                        className="p-2 rounded-xl hover:bg-slate-500/10 shrink-0"
                        style={{ color: t.muted }}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Batch Management Action Bar (replaces bottom nav when batchMode is active) */}
        {batchMode && !isCreator ? (
          <div
            className="safe-bottom px-3 py-2.5 border-t flex items-center justify-between gap-2 shrink-0 backdrop-blur-md"
            style={{ backgroundColor: `${t.surface}f8`, borderColor: t.border }}
          >
            <button
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === filteredDocs.length
                    ? []
                    : filteredDocs.map((d) => d.id)
                )
              }
              className="px-2.5 py-1.5 rounded-xl border text-xs font-medium"
              style={{ borderColor: t.border }}
            >
              {selectedIds.length === filteredDocs.length ? '取消全选' : '全选'}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                disabled={selectedIds.length === 0}
                onClick={() => {
                  setBatchFolderInput('');
                  setBatchFolderOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-40"
                style={{ borderColor: t.border }}
              >
                分组
              </button>
              <button
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onBatchUpdateMeta(selectedIds, { isPrivate: !privateUnlocked });
                  setBatchMode(false);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-40"
                style={{ borderColor: t.border }}
              >
                {privateUnlocked ? '移出私密' : '移入私密'}
              </button>
              <button
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onBatchDeleteDocs(selectedIds);
                  setBatchMode(false);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                删除({selectedIds.length})
              </button>
              <button
                onClick={() => {
                  setBatchMode(false);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold"
                style={{ color: t.accent }}
              >
                完成
              </button>
            </div>
          </div>
        ) : (
        /* Refined Minimalist Mobile Bottom Tab Bar */
        <nav
          className="lg:hidden safe-bottom px-2 pt-2 pb-1.5 border-t grid grid-cols-4 items-center shrink-0 backdrop-blur-md"
          style={{ backgroundColor: `${t.surface}f5`, borderColor: t.border }}
        >
          <button
            onClick={() => setFilter('all')}
            className="flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            style={{ color: isCreator || filter !== 'favorite' ? t.accent : t.muted }}
          >
            <BookOpen
              className="w-[20px] h-[20px]"
              strokeWidth={isCreator || filter !== 'favorite' ? 2.2 : 1.7}
            />
            <span className="text-[10px] font-medium">{isCreator ? '书库' : '书架'}</span>
          </button>

          {isCreator ? (
            <button
              onClick={onOpenLingBiSync}
              className="flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
              style={{ color: t.muted }}
            >
              <ArrowLeftRight className="w-[20px] h-[20px]" strokeWidth={1.8} />
              <span className="text-[10px] font-medium">直连</span>
            </button>
          ) : (
            <button
              onClick={() => setFilter('favorite')}
              className="flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
              style={{ color: filter === 'favorite' ? t.accent : t.muted }}
            >
              <Heart
                className={`w-[20px] h-[20px] ${filter === 'favorite' ? 'fill-current' : ''}`}
                strokeWidth={1.7}
              />
              <span className="text-[10px] font-medium">收藏</span>
            </button>
          )}

          <button
            onClick={() => (isCreator ? onCreateCreatorBook() : onOpenImport('local'))}
            className="flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            style={{ color: t.muted }}
          >
            <Plus className="w-[20px] h-[20px]" strokeWidth={2} />
            <span className="text-[10px] font-medium">{isCreator ? '新建' : '导入'}</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
            style={{ color: t.muted }}
          >
            <Settings className="w-[20px] h-[20px]" strokeWidth={1.7} />
            <span className="text-[10px] font-medium">设置</span>
          </button>
        </nav>
        )}
      </main>

      {/* Rename Book Modal */}
      {renameDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setRenameDoc(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = renameInput.trim();
              if (!trimmed) return;
              onUpdateDocMeta(renameDoc.id, { title: trimmed });
              setRenameDoc(null);
            }}
            className="w-full max-w-xs rounded-2xl border p-5 space-y-3.5 shadow-2xl"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-base">重命名书名</h3>
            <input
              type="text"
              autoFocus
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              placeholder="输入新书名"
              className="w-full px-3 py-2 text-sm rounded-xl border focus:outline-none"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRenameDoc(null)}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: t.border }}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!renameInput.trim()}
                className="py-2 rounded-xl text-xs font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: t.accent,
                  color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Batch Folder Assignment Modal */}
      {batchFolderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setBatchFolderOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onBatchUpdateMeta(selectedIds, { folder: batchFolderInput.trim() || undefined });
              setBatchFolderOpen(false);
              setBatchMode(false);
              setSelectedIds([]);
            }}
            className="w-full max-w-xs rounded-2xl border p-5 space-y-3.5 shadow-2xl"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-base">批量设置书架分组</h3>
            <input
              type="text"
              autoFocus
              value={batchFolderInput}
              onChange={(e) => setBatchFolderInput(e.target.value)}
              placeholder="输入分组名（留空则移出分组）"
              className="w-full px-3 py-2 text-sm rounded-xl border focus:outline-none"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBatchFolderOpen(false)}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: t.border }}
              >
                取消
              </button>
              <button
                type="submit"
                className="py-2 rounded-xl text-xs font-semibold"
                style={{
                  backgroundColor: t.accent,
                  color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                确认应用
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Native Mobile Bottom Action Sheet */}
      {actionDoc && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs"
          onClick={() => setActionDoc(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border p-4 space-y-1.5 shadow-2xl safe-bottom"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-9 h-1 rounded-full bg-slate-400/35 mx-auto mb-2 sm:hidden" />

            <div
              className="flex items-center justify-between px-1 pb-2.5 border-b"
              style={{ borderColor: t.border }}
            >
              <div className="min-w-0 pr-2">
                <div className="font-semibold text-sm truncate">{actionDoc.title}</div>
                <div className="text-[11px] mt-0.5" style={{ color: t.muted }}>
                  {actionDoc.format.toUpperCase()} · {formatFileSize(actionDoc.size)} · 已读{' '}
                  {actionDoc.progress}%
                </div>
              </div>
              <button
                onClick={() => setActionDoc(null)}
                className="p-1.5 rounded-full hover:bg-slate-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionDoc.sourceUrl && actionDoc.format === 'txt' && (
              <button
                onClick={() => {
                  const target = actionDoc;
                  setActionDoc(null);
                  onCheckUpdate(target);
                }}
                className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
              >
                <RefreshCw className="w-4 h-4 text-sky-500" />
                <span>检查新章节（一键追更）</span>
              </button>
            )}

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                onExportTxt(target);
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
            >
              <Download className="w-4 h-4 text-violet-500" />
              <span>导出为本地 TXT 文本</span>
            </button>

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                onShareDoc(target);
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
            >
              <Share2 className="w-4 h-4 text-emerald-500" />
              <span>导出 / 分享原文件到微信</span>
            </button>

            {actionDoc.format !== 'vsbook' && (
              <button
                onClick={() => {
                  const target = actionDoc;
                  setActionDoc(null);
                  onToggleFavorite(target);
                }}
                className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
              >
                <Heart className={`w-4 h-4 ${actionDoc.favorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span>{actionDoc.favorite ? '取消收藏' : '加入收藏'}</span>
              </button>
            )}

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                setRenameDoc(target);
                setRenameInput(target.title);
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
            >
              <Pencil className="w-4 h-4 text-amber-500" />
              <span>重命名书名</span>
            </button>

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                handleMoveFolder(target);
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
            >
              <FolderPlus className="w-4 h-4 text-sky-500" />
              <span>{actionDoc.folder ? `修改分组（当前：${actionDoc.folder}）` : '添加到书架分组'}</span>
            </button>

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                onUpdateDocMeta(target.id, { isPrivate: !target.isPrivate });
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium hover:bg-slate-500/10 flex items-center gap-3"
            >
              {actionDoc.isPrivate ? (
                <Unlock className="w-4 h-4 text-amber-500" />
              ) : (
                <Lock className="w-4 h-4 text-amber-500" />
              )}
              <span>{actionDoc.isPrivate ? '移出私密书架' : '移入私密书架'}</span>
            </button>

            <button
              onClick={() => {
                const target = actionDoc;
                setActionDoc(null);
                onDeleteDoc(target);
              }}
              className="w-full px-3.5 py-3 rounded-xl text-left text-sm font-medium text-rose-500 hover:bg-rose-500/10 flex items-center gap-3"
            >
              <Trash2 className="w-4 h-4" />
              <span>从书架移除</span>
            </button>
          </div>
        </div>
      )}

      {/* Drag Overlay */}
      {dragging && (
        <div className="fixed inset-0 z-50 bg-violet-600/15 backdrop-blur-xs border-4 border-dashed border-violet-500 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 px-6 py-4 rounded-2xl shadow-xl font-semibold text-violet-600 text-sm">
            松开即可导入文档到灵读书架
          </div>
        </div>
      )}
    </div>
  );
};
