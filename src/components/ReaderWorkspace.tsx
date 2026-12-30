import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  FileOutput,
  Headphones,
  Highlighter,
  ListTree,
  Minus,
  Moon,
  NotebookPen,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Share2,
  Sun,
  X,
} from 'lucide-react';
import { db, updateReadingProgress } from '../db/database';
import { generateId } from '../utils/id';
import {
  exportDocumentAsTxt,
  shareDocumentToWeChat,
  shareLingBiRevisionList,
  shareNotesToWeChat,
} from '../utils/exportShareService';
import { loadLingBiSyncConfig, pushNotesToLingBi } from '../utils/lingBiSyncService';
import {
  extractReadableChunks,
  listAvailableVoices,
  speakChunk,
  stopSpeaking,
  updateTtsMediaSession,
  type TtsChunk,
  type TtsVoiceOption,
} from '../utils/ttsService';
import {
  isDarkTheme,
  type BookDocument,
  type Bookmark,
  type Highlight,
  type HighlightColor,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';
import { resolveEffectiveTheme } from '../utils/customTheme';
import { ambientAudio } from '../utils/ambientAudio';
import { recordReadingSeconds } from '../utils/readingStats';
import { ReaderSidebar, type SidebarTab } from './ReaderSidebar';
import { SettingsDrawer } from './SettingsDrawer';
import { SelectionToolbar } from './SelectionToolbar';
import { TtsPlayerBar } from './TtsPlayerBar';
import { ReaderBackgroundLayer } from './ReaderBackgroundLayer';
const TxtReader = lazy(() => import('../readers/TxtReader').then((m) => ({ default: m.TxtReader })));
const MarkdownReader = lazy(() =>
  import('../readers/MarkdownReader').then((m) => ({ default: m.MarkdownReader })),
);
const PdfReader = lazy(() => import('../readers/PdfReader').then((m) => ({ default: m.PdfReader })));
const WordReader = lazy(() => import('../readers/WordReader').then((m) => ({ default: m.WordReader })));
const ExcelReader = lazy(() =>
  import('../readers/ExcelReader').then((m) => ({ default: m.ExcelReader })),
);
const EpubReader = lazy(() => import('../readers/EpubReader').then((m) => ({ default: m.EpubReader })));
const PptxReader = lazy(() => import('../readers/PptxReader').then((m) => ({ default: m.PptxReader })));
const HtmlReader = lazy(() => import('../readers/HtmlReader').then((m) => ({ default: m.HtmlReader })));

interface ReaderWorkspaceProps {
  doc: BookDocument;
  settings: ReaderSettings;
  onSettingsChange: (next: ReaderSettings) => void;
  onBack: () => void;
  onDocUpdated: () => void;
  onRegisterBackHandler?: (fn: (() => boolean) | null) => void;
}

export const ReaderWorkspace: React.FC<ReaderWorkspaceProps> = ({
  doc,
  settings,
  onSettingsChange,
  onBack,
  onDocUpdated,
  onRegisterBackHandler,
}) => {
  const isTabletInit = typeof window !== 'undefined' ? window.innerWidth >= 1024 : false;
  const isSpreadsheet = doc.format === 'xlsx';

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(isTabletInit);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('toc');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);

  // Voice Reading (TTS) state
  const [ttsOpen, setTtsOpen] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [ttsChunks, setTtsChunks] = useState<TtsChunk[]>([]);
  const [ttsIndex, setTtsIndex] = useState(0);
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsVoices, setTtsVoices] = useState<TtsVoiceOption[]>([]);
  const [ttsSleepSec, setTtsSleepSec] = useState<number | null>(null);
  const ttsRunIdRef = useRef(0);

  // Silent Auto-Scroll state
  const [autoScrollActive, setAutoScrollActive] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(2); // 1 - 5
  const viewportRef = useRef<HTMLDivElement>(null);

  // Full-screen in-document image lightbox (works across EPUB / Word / PPTX / Markdown / HTML)
  const [lightboxImg, setLightboxImg] = useState<{ src: string; alt?: string } | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  /** Immersive mobile HUD: hidden by default on phone (except Excel), tap center to toggle */
  const [chromeVisible, setChromeVisible] = useState<boolean>(isTabletInit || isSpreadsheet);
  const [currentExcerpt, setCurrentExcerpt] = useState<string>(doc.title);
  const [clockText, setClockText] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  const [toc, setToc] = useState<TocItem[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);

  const [progress, setProgress] = useState(doc.progress);
  const [bookmarkToast, setBookmarkToast] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{
    text: string;
    location: { page?: number; chapterIndex?: number; scrollRatio?: number };
  } | null>(null);

  const [jumpTarget, setJumpTarget] = useState<{
    page?: number;
    chapterIndex?: number;
    anchorId?: string;
    scrollRatio?: number;
    sheetName?: string;
    rowIndex?: number;
    nonce: number;
  } | null>(null);

  /** Remembers location before a TOC/search/slider jump so user can return in 1 tap */
  const [returnTarget, setReturnTarget] = useState<{
    page?: number;
    chapterIndex?: number;
    scrollRatio?: number;
    progress: number;
  } | null>(null);

  const latestLocationRef = useRef<{
    position?: BookDocument['position'];
    excerpt: string;
  }>({ position: doc.position, excerpt: doc.title });

  const saveTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const t = resolveEffectiveTheme(settings);

  const loadAnnotations = useCallback(async () => {
    const [bms, hls] = await Promise.all([
      db.bookmarks.where('docId').equals(doc.id).reverse().sortBy('createdAt'),
      db.highlights.where('docId').equals(doc.id).reverse().sortBy('createdAt'),
    ]);
    setBookmarks(bms);
    setHighlights(hls);
  }, [doc.id]);

  useEffect(() => {
    setToc([]);
    setSearchQuery('');
    setSearchResults([]);
    setProgress(doc.progress);
    setCurrentExcerpt(doc.title);
    setPendingSelection(null);
    setChromeVisible(window.innerWidth >= 1024 || doc.format === 'xlsx');
    setSidebarOpen(window.innerWidth >= 1024);
    // Stop any previous TTS when switching docs
    ttsRunIdRef.current++;
    stopSpeaking();
    setTtsOpen(false);
    setTtsPlaying(false);
    setTtsChunks([]);
    setTtsIndex(0);
    setTtsSleepSec(null);
    loadAnnotations();
  }, [doc.id, doc.format, doc.title, loadAnnotations]);

  // Cleanup TTS & Ambient Audio on unmount
  useEffect(() => {
    listAvailableVoices().then(setTtsVoices).catch(() => {});
    return () => {
      ttsRunIdRef.current++;
      stopSpeaking();
      ambientAudio.stop();
    };
  }, []);

  // Track active reading time (every 15 seconds while visible)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        recordReadingSeconds(15);
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [doc.id]);

  // Keyboard / Hardware Page Flip Support (ArrowLeft / ArrowRight / PageUp / PageDown)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const isPaginatedText =
        (doc.format === 'txt' || doc.format === 'epub' || doc.format === 'vsbook') &&
        settings.txtMode === 'paginated';
      const isSinglePdf = doc.format === 'pdf' && settings.pdfViewMode === 'single';
      if (!isPaginatedText && !isSinglePdf) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        const pos = latestLocationRef.current.position;
        if (isPaginatedText) triggerJump({ chapterIndex: (pos?.chapterIndex ?? 0) + 1 });
        else triggerJump({ page: (pos?.page ?? 1) + 1 });
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        const pos = latestLocationRef.current.position;
        if (isPaginatedText) triggerJump({ chapterIndex: Math.max(0, (pos?.chapterIndex ?? 0) - 1) });
        else triggerJump({ page: Math.max(1, (pos?.page ?? 1) - 1) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc.format, settings.txtMode, settings.pdfViewMode]);

  // Live clock for immersive full-screen footer
  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      setClockText(
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      );
    };
    const timer = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Register Android back-gesture priority handler (close drawer/sidebar before exiting book)
  useEffect(() => {
    if (!onRegisterBackHandler) return;
    onRegisterBackHandler(() => {
      if (lightboxImg) {
        setLightboxImg(null);
        setLightboxZoom(1);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (shareMenuOpen) {
        setShareMenuOpen(false);
        return true;
      }
      if (sidebarOpen) {
        setSidebarOpen(false);
        return true;
      }
      if (pendingSelection) {
        setPendingSelection(null);
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [lightboxImg, onRegisterBackHandler, pendingSelection, settingsOpen, shareMenuOpen, sidebarOpen]);

  // Offline Ambient White Noise (auto-mutes while TTS is speaking & stops on exit)
  useEffect(() => {
    if (ttsPlaying) {
      ambientAudio.setSound('off');
    } else {
      ambientAudio.setSound(settings.ambientSound || 'off');
    }
    return () => {
      ambientAudio.setSound('off');
    };
  }, [settings.ambientSound, ttsPlaying]);

  // Screen Wake Lock (防息屏) when reading, listening, or auto-scrolling
  useEffect(() => {
    if (!settings.keepScreenOn && !ttsPlaying && !(autoScrollActive && !autoScrollPaused)) return;
    let wakeLock: { release: () => Promise<void> } | null = null;
    let active = true;

    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && active) {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // ignore if unsupported or hidden
      }
    };
    requestLock();

    const onVis = () => {
      if (document.visibilityState === 'visible') requestLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      wakeLock?.release().catch(() => {});
    };
  }, [settings.keepScreenOn, ttsPlaying]);

  // Silent Smooth Auto-Scroll loop
  useEffect(() => {
    if (!autoScrollActive || autoScrollPaused) return;
    let rafId = 0;
    let lastTime = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const scroller = viewportRef.current?.querySelector('.overflow-y-auto') as HTMLElement | null;
      if (scroller) {
        const pxPerSec = 18 + autoScrollSpeed * 16; // 34px/s .. 98px/s
        carry += pxPerSec * dt;
        const step = Math.floor(carry);
        if (step >= 1) {
          carry -= step;
          const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
          if (atBottom) {
            setAutoScrollPaused(true);
            setShareToast('已滚动到本页末尾');
            setTimeout(() => setShareToast(null), 2000);
            return;
          }
          scroller.scrollTop += step;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [autoScrollActive, autoScrollPaused, autoScrollSpeed]);

  const handleToggleAutoScroll = () => {
    if (autoScrollActive) {
      setAutoScrollActive(false);
      setAutoScrollPaused(false);
    } else {
      setChromeVisible(false);
      setAutoScrollPaused(false);
      setAutoScrollActive(true);
    }
  };

  // Start TTS right from the user's selected sentence ("从这里听")
  const handleStartTtsFromSelection = async (selectedText: string) => {
    const probe = selectedText.replace(/\s+/g, '').slice(0, 16);
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
    setChromeVisible(false);
    setTtsOpen(true);

    let chunks = ttsChunks;
    if (chunks.length === 0) {
      setTtsLoading(true);
      try {
        chunks = await extractReadableChunks(doc, settings.textReplaceRules);
        setTtsChunks(chunks);
      } catch (err) {
        setTtsLoading(false);
        setShareToast(err instanceof Error ? `提取朗读文本失败：${err.message}` : '无法启动语音朗读');
        setTimeout(() => setShareToast(null), 2500);
        return;
      }
      setTtsLoading(false);
    }
    if (chunks.length === 0) return;

    const curChap = latestLocationRef.current.position?.chapterIndex;
    let foundIdx = -1;
    if (probe.length >= 2) {
      // First search inside current chapter
      if (curChap !== undefined) {
        foundIdx = chunks.findIndex(
          (c) => c.chapterIndex === curChap && c.text.replace(/\s+/g, '').includes(probe)
        );
      }
      // Fallback: search whole document
      if (foundIdx < 0) {
        foundIdx = chunks.findIndex((c) => c.text.replace(/\s+/g, '').includes(probe));
      }
    }
    if (foundIdx < 0) {
      foundIdx =
        curChap !== undefined
          ? Math.max(0, chunks.findIndex((c) => c.chapterIndex === curChap))
          : Math.min(chunks.length - 1, Math.max(0, Math.floor((progress / 100) * chunks.length)));
    }
    setTtsIndex(foundIdx);
    playFromIndex(chunks, foundIdx, ttsRate, settings.ttsVoiceName);
  };

  const saveCurrentAsReturnTarget = useCallback(() => {
    const pos = latestLocationRef.current.position;
    setReturnTarget({
      page: pos?.page,
      chapterIndex: pos?.chapterIndex,
      scrollRatio: progress / 100,
      progress,
    });
  }, [progress]);

  const handleSeekProgress = (nextPct: number) => {
    if (!returnTarget) saveCurrentAsReturnTarget();
    const clamped = Math.max(0, Math.min(100, nextPct));
    setProgress(clamped);

    const pos = latestLocationRef.current.position;
    const totalPages = pos?.totalPages || toc.length;
    if (doc.format === 'pdf' && totalPages > 0) {
      const targetPage = Math.max(1, Math.min(totalPages, Math.round((clamped / 100) * totalPages)));
      triggerJump({ page: targetPage });
    } else if (
      (doc.format === 'txt' || doc.format === 'epub') &&
      settings.txtMode === 'paginated' &&
      totalPages > 0
    ) {
      const targetChap = Math.max(
        0,
        Math.min(totalPages - 1, Math.floor((clamped / 100) * totalPages))
      );
      triggerJump({ chapterIndex: targetChap });
    } else {
      triggerJump({ scrollRatio: clamped / 100 });
    }
  };

  // Sleep timer countdown
  useEffect(() => {
    if (ttsSleepSec === null || !ttsPlaying) return;
    const id = window.setInterval(() => {
      setTtsSleepSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          ttsRunIdRef.current++;
          stopSpeaking();
          setTtsPlaying(false);
          setShareToast('定时时间已到，已暂停语音朗读');
          setTimeout(() => setShareToast(null), 2500);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [ttsSleepSec, ttsPlaying]);

  const playFromIndex = useCallback(
    async (chunks: TtsChunk[], startIdx: number, rate: number, voiceName?: string) => {
      const runId = ++ttsRunIdRef.current;
      await stopSpeaking();
      if (chunks.length === 0) {
        setTtsPlaying(false);
        return;
      }
      setTtsPlaying(true);

      let lastSyncedChapter = latestLocationRef.current.position?.chapterIndex;
      let lastSyncedPage = latestLocationRef.current.position?.page;

      for (let i = startIdx; i < chunks.length; i++) {
        if (ttsRunIdRef.current !== runId) return;
        const chunk = chunks[i];
        setTtsIndex(i);

        // Auto-turn chapter / page so the screen always follows TTS seamlessly
        if (chunk.chapterIndex !== undefined && chunk.chapterIndex !== lastSyncedChapter) {
          lastSyncedChapter = chunk.chapterIndex;
          triggerJump({ chapterIndex: chunk.chapterIndex });
        } else if (chunk.page !== undefined && chunk.page !== lastSyncedPage) {
          lastSyncedPage = chunk.page;
          triggerJump({ page: chunk.page });
        } else if (
          chunk.chapterIndex === undefined &&
          chunk.page === undefined &&
          chunk.scrollRatio !== undefined &&
          (i === startIdx || i % 3 === 0)
        ) {
          triggerJump({ scrollRatio: chunk.scrollRatio });
        }

        try {
          await speakChunk(chunk.text, rate, voiceName);
        } catch (err) {
          if (ttsRunIdRef.current === runId) {
            // Brief pause & skip broken chunk instead of halting the whole book
            console.warn('TTS 朗读跳过异常段落:', err);
            await new Promise((r) => setTimeout(r, 250));
          } else {
            return;
          }
        }
      }
      if (ttsRunIdRef.current === runId) {
        setTtsPlaying(false);
        setShareToast('全书已朗读完毕');
        setTimeout(() => setShareToast(null), 2500);
      }
    },
    []
  );

  const handleOpenTts = async () => {
    setChromeVisible(false);
    setTtsOpen(true);
    if (ttsChunks.length > 0) {
      if (!ttsPlaying) {
        playFromIndex(ttsChunks, ttsIndex, ttsRate, settings.ttsVoiceName);
      }
      return;
    }
    setTtsLoading(true);
    try {
      const chunks = await extractReadableChunks(doc, settings.textReplaceRules);
      setTtsChunks(chunks);
      if (chunks.length === 0) {
        setShareToast('当前文档未提取到可朗读的文字内容');
        setTimeout(() => setShareToast(null), 2400);
        setTtsLoading(false);
        return;
      }
      // Start accurately from the current chapter or PDF page if available
      const curPos = latestLocationRef.current.position;
      let startIdx = -1;
      if (curPos?.chapterIndex !== undefined) {
        startIdx = chunks.findIndex((c) => c.chapterIndex === curPos.chapterIndex);
      } else if (curPos?.page !== undefined) {
        startIdx = chunks.findIndex((c) => c.page === curPos.page);
      }
      if (startIdx < 0) {
        startIdx = Math.min(
          chunks.length - 1,
          Math.max(0, Math.floor((progress / 100) * chunks.length))
        );
      }
      setTtsIndex(startIdx);
      setTtsLoading(false);
      playFromIndex(chunks, startIdx, ttsRate, settings.ttsVoiceName);
    } catch (err) {
      setTtsLoading(false);
      setShareToast(err instanceof Error ? `提取朗读文本失败：${err.message}` : '无法启动语音朗读');
      setTimeout(() => setShareToast(null), 2500);
    }
  };

  const handleToggleTtsPlay = () => {
    if (ttsPlaying) {
      ttsRunIdRef.current++;
      stopSpeaking();
      setTtsPlaying(false);
    } else if (ttsChunks.length > 0) {
      playFromIndex(ttsChunks, ttsIndex, ttsRate, settings.ttsVoiceName);
    }
  };

  const handleTtsStep = (delta: number) => {
    if (ttsChunks.length === 0) return;
    const nextIdx = Math.max(0, Math.min(ttsChunks.length - 1, ttsIndex + delta));
    setTtsIndex(nextIdx);
    if (ttsPlaying) {
      playFromIndex(ttsChunks, nextIdx, ttsRate, settings.ttsVoiceName);
    }
  };

  const handleCycleTtsRate = () => {
    const rates = [0.75, 1.0, 1.25, 1.5, 2.0];
    const next = rates[(rates.indexOf(ttsRate) + 1) % rates.length];
    setTtsRate(next);
    if (ttsPlaying && ttsChunks.length > 0) {
      playFromIndex(ttsChunks, ttsIndex, next, settings.ttsVoiceName);
    }
  };

  const handleSelectVoice = (voiceName: string | undefined) => {
    onSettingsChange({ ...settings, ttsVoiceName: voiceName });
    if (ttsPlaying && ttsChunks.length > 0) {
      playFromIndex(ttsChunks, ttsIndex, ttsRate, voiceName);
    }
  };

  // Update Lock Screen MediaSession controls when TTS is active
  useEffect(() => {
    if (!ttsOpen) return;
    updateTtsMediaSession({
      title: doc.title,
      subtitle: currentExcerpt,
      playing: ttsPlaying,
      onPlay: () => {
        if (!ttsPlaying && ttsChunks.length > 0) {
          playFromIndex(ttsChunks, ttsIndex, ttsRate, settings.ttsVoiceName);
        }
      },
      onPause: () => {
        ttsRunIdRef.current++;
        stopSpeaking();
        setTtsPlaying(false);
      },
      onPrev: () => handleTtsStep(-1),
      onNext: () => handleTtsStep(1),
    });
  }, [ttsOpen, ttsPlaying, ttsIndex, doc.title, currentExcerpt]);

  const handleCycleSleepTimer = () => {
    const presets: Array<number | null> = [null, 15 * 60, 30 * 60, 60 * 60];
    const curIdx = presets.findIndex((p) =>
      p === null ? ttsSleepSec === null : ttsSleepSec !== null && Math.abs(ttsSleepSec - p) < 60
    );
    const next = presets[(curIdx + 1) % presets.length];
    setTtsSleepSec(next);
  };

  const handleCloseTts = () => {
    ttsRunIdRef.current++;
    stopSpeaking();
    setTtsPlaying(false);
    setTtsOpen(false);
    setTtsSleepSec(null);
  };

  const handleProgressChange = useCallback(
    (pct: number, position: BookDocument['position'], excerpt: string) => {
      const rounded = Math.round(pct);
      setProgress(rounded);
      if (excerpt) setCurrentExcerpt(excerpt);
      latestLocationRef.current = { position, excerpt };

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        updateReadingProgress(doc.id, rounded, position).then(onDocUpdated).catch(() => {});
      }, 450);
    },
    [doc.id, onDocUpdated]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleAddBookmark = async () => {
    const loc = latestLocationRef.current;
    const bm: Bookmark = {
      id: generateId(),
      docId: doc.id,
      title: loc.position?.page
        ? `第 ${loc.position.page} 页`
        : loc.position?.sheetName
        ? `工作表 · ${loc.position.sheetName}`
        : `进度 ${progress}%`,
      excerpt: loc.excerpt || doc.title,
      location: {
        page: loc.position?.page,
        chapterIndex: loc.position?.chapterIndex,
        sheetName: loc.position?.sheetName,
        scrollRatio: progress / 100,
      },
      createdAt: Date.now(),
    };
    await db.bookmarks.add(bm);
    await loadAnnotations();
    setBookmarkToast(true);
    setTimeout(() => setBookmarkToast(false), 1500);
  };

  const handleDeleteBookmark = async (id: string) => {
    await db.bookmarks.delete(id);
    await loadAnnotations();
  };

  const handleSaveHighlight = async (color: HighlightColor, note: string) => {
    if (!pendingSelection) return;
    const hl: Highlight = {
      id: generateId(),
      docId: doc.id,
      text: pendingSelection.text,
      note,
      color,
      location: pendingSelection.location,
      createdAt: Date.now(),
    };
    await db.highlights.add(hl);
    await loadAnnotations();
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleDeleteHighlight = async (id: string) => {
    await db.highlights.delete(id);
    await loadAnnotations();
  };

  const handleExportTxt = async () => {
    setShareMenuOpen(false);
    try {
      const msg = await exportDocumentAsTxt(doc);
      setShareToast(msg);
      setTimeout(() => setShareToast(null), 2600);
    } catch (e) {
      setShareToast(e instanceof Error ? `导出 TXT 失败：${e.message}` : '导出失败');
      setTimeout(() => setShareToast(null), 2400);
    }
  };

  const handleShareDoc = async () => {
    setShareMenuOpen(false);
    try {
      const mode = await shareDocumentToWeChat(doc);
      setShareToast(mode === 'shared' ? '已调起系统分享（可选择微信发送）' : '已导出原文件到本地');
      setTimeout(() => setShareToast(null), 2400);
    } catch (e) {
      setShareToast(e instanceof Error ? `导出失败：${e.message}` : '导出取消或失败');
      setTimeout(() => setShareToast(null), 2400);
    }
  };

  const handleShareNotes = async () => {
    setShareMenuOpen(false);
    try {
      const mode = await shareNotesToWeChat(doc, bookmarks, highlights);
      setShareToast(mode === 'shared' ? '已调起分享读书笔记到微信' : '已导出读书笔记 (.md)');
      setTimeout(() => setShareToast(null), 2400);
    } catch (e) {
      setShareToast(e instanceof Error ? `导出失败：${e.message}` : '导出取消或失败');
      setTimeout(() => setShareToast(null), 2400);
    }
  };

  const handleShareLingBiRevision = async () => {
    setShareMenuOpen(false);
    try {
      const chapTitles = toc.map((item) => item.title);
      const mode = await shareLingBiRevisionList(doc, highlights, chapTitles);
      setShareToast(
        mode === 'shared' ? '已调起分享「灵笔改稿清单」到微信' : '已导出灵笔改稿清单 (.md)'
      );
      setTimeout(() => setShareToast(null), 2400);
    } catch (e) {
      setShareToast(e instanceof Error ? `导出失败：${e.message}` : '导出取消或失败');
      setTimeout(() => setShareToast(null), 2400);
    }
  };

  const handleDirectPushNotesToLingBi = async () => {
    setShareMenuOpen(false);
    const cfg = loadLingBiSyncConfig();
    if (!cfg.pin.trim()) {
      setShareToast('请先在书架顶部「灵笔互传」里配对电脑端灵笔');
      setTimeout(() => setShareToast(null), 2600);
      return;
    }
    try {
      const chapTitles = toc.map((item) => item.title);
      const res = await pushNotesToLingBi(cfg, doc, highlights, bookmarks, chapTitles);
      setShareToast(`已将 ${res.importedCount} 条批注直传回电脑灵笔《${res.bookName}》`);
      setTimeout(() => setShareToast(null), 2600);
    } catch (e) {
      setShareToast(e instanceof Error ? `直传失败：${e.message}` : '直传失败');
      setTimeout(() => setShareToast(null), 2600);
    }
  };

  const triggerJump = (target: Omit<NonNullable<typeof jumpTarget>, 'nonce'>) => {
    setJumpTarget({ ...target, nonce: Date.now() });
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const toggleNightMode = () => {
    onSettingsChange({
      ...settings,
      theme: isDarkTheme(settings.theme) ? 'light' : 'dark',
    });
  };

  /**
   * Mobile immersive tap & swipe gesture handler on the reading viewport:
   * - In paginated mode: tap left 28% = previous, right 28% = next, center 44% = toggle HUD
   * - In scroll mode: tap anywhere toggles Top Bar + Bottom Reading Dock
   * - Swipe left/right flips chapter or PDF page
   */
  const handleViewportClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isSpreadsheet) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      if (img.src) {
        setLightboxImg({ src: img.src, alt: img.alt });
        setLightboxZoom(1);
        return;
      }
    }
    if (target.closest('button, a, input, select, textarea, [data-no-hud-toggle]')) return;
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length > 0) return;

    const isPaginatedText =
      (doc.format === 'txt' || doc.format === 'vsbook' || doc.format === 'epub') &&
      settings.txtMode === 'paginated';
    const isSinglePdf = doc.format === 'pdf' && settings.pdfViewMode === 'single';

    if ((isPaginatedText || isSinglePdf) && !chromeVisible) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const pos = latestLocationRef.current.position;
      if (relX < 0.28) {
        if (isPaginatedText) triggerJump({ chapterIndex: Math.max(0, (pos?.chapterIndex ?? 0) - 1) });
        else triggerJump({ page: Math.max(1, (pos?.page ?? 1) - 1) });
        return;
      }
      if (relX > 0.72) {
        if (isPaginatedText) triggerJump({ chapterIndex: (pos?.chapterIndex ?? 0) + 1 });
        else triggerJump({ page: (pos?.page ?? 1) + 1 });
        return;
      }
    }

    setShareMenuOpen(false);
    setChromeVisible((v) => !v);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isSpreadsheet || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isSpreadsheet || !touchStartRef.current || e.changedTouches.length !== 1) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const dt = Date.now() - start.time;

    // Detect crisp horizontal swipe (fast, predominantly horizontal, > 65px)
    if (dt < 450 && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      const pos = latestLocationRef.current.position;
      if ((doc.format === 'txt' || doc.format === 'vsbook' || doc.format === 'epub') && settings.txtMode === 'paginated') {
        const cur = pos?.chapterIndex ?? 0;
        const nextIdx = dx < 0 ? cur + 1 : Math.max(0, cur - 1);
        triggerJump({ chapterIndex: nextIdx });
      } else if (doc.format === 'pdf' && settings.pdfViewMode === 'single') {
        const cur = pos?.page ?? 1;
        const nextPage = dx < 0 ? cur + 1 : Math.max(1, cur - 1);
        triggerJump({ page: nextPage });
      }
    }
  };

  return (
    <div
      className="h-full flex flex-col overflow-hidden relative transition-colors duration-200"
      style={{ backgroundColor: t.bg, color: t.text }}
    >
      {/* Fixed Personalized Reading Background Layer (Artistic Scenes / Custom Wallpaper / Texture) */}
      {!isSpreadsheet && <ReaderBackgroundLayer settings={settings} />}

      {/* Top Floating / Docked Reader Header */}
      <header
        className={`safe-top px-3 sm:px-4 py-2.5 border-b flex items-center justify-between gap-2 z-30 transition-all duration-200 backdrop-blur-md ${
          isSpreadsheet
            ? 'relative shrink-0'
            : `absolute top-0 inset-x-0 ${
                chromeVisible
                  ? 'translate-y-0 opacity-100 pointer-events-auto'
                  : '-translate-y-full opacity-0 pointer-events-none'
              }`
        }`}
        style={{ backgroundColor: `${t.surface}eb`, borderColor: t.border }}
      >
        <div className="flex items-center gap-1 min-w-0">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-full hover:bg-slate-500/10 flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            title="返回书架"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="hidden lg:flex w-10 h-10 rounded-full hover:bg-slate-500/10 items-center justify-center shrink-0"
            style={{ color: sidebarOpen ? t.accent : t.text }}
            title="目录与笔记侧栏"
          >
            <PanelLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 ml-0.5">
            <h1 className="font-semibold text-sm truncate">{doc.title}</h1>
            <div className="text-[11px] flex items-center gap-1.5" style={{ color: t.muted }}>
              <span className="uppercase font-mono">{doc.format === 'vsbook' ? '灵笔书包' : doc.format}</span>
              <span>·</span>
              <span>已读 {progress}%</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={handleOpenTts}
            className="w-10 h-10 rounded-full hover:bg-slate-500/10 flex items-center justify-center active:scale-95 transition-transform"
            style={{ color: ttsOpen ? t.accent : t.text }}
            title="语音听书朗读"
          >
            <Headphones className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              setSidebarTab('search');
              setSidebarOpen(true);
            }}
            className="w-10 h-10 rounded-full hover:bg-slate-500/10 flex items-center justify-center active:scale-95 transition-transform"
            title="全文搜索"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            onClick={handleAddBookmark}
            className="w-10 h-10 rounded-full hover:bg-slate-500/10 flex items-center justify-center active:scale-95 transition-transform"
            title="添加书签"
          >
            {bookmarkToast ? (
              <Check className="w-5 h-5 text-emerald-500" />
            ) : (
              <BookmarkPlus className="w-5 h-5" />
            )}
          </button>

          <div className="relative">
            <button
              onClick={() => setShareMenuOpen((v) => !v)}
              className="w-10 h-10 rounded-full hover:bg-slate-500/10 flex items-center justify-center active:scale-95 transition-transform"
              title="导出 / 分享到微信"
            >
              <Share2 className="w-5 h-5" />
            </button>
            {shareMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShareMenuOpen(false)} />
                <div
                  className="absolute right-0 mt-2 w-56 rounded-2xl border shadow-2xl p-1.5 z-40 space-y-1"
                  style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
                >
                  <button
                    onClick={handleExportTxt}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium hover:bg-slate-500/10 flex items-center gap-2.5"
                  >
                    <FileOutput className="w-4 h-4 text-blue-500 shrink-0" />
                    <div>
                      <div>导出为本地 .txt</div>
                      <div className="text-[10px] opacity-65">保存纯文本文件到本机</div>
                    </div>
                  </button>
                  <button
                    onClick={handleShareDoc}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium hover:bg-slate-500/10 flex items-center gap-2.5"
                  >
                    <FileOutput className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div>
                      <div>导出原文件到微信</div>
                      <div className="text-[10px] opacity-65">调起系统分享发送原文档</div>
                    </div>
                  </button>
                  <button
                    onClick={handleShareNotes}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium hover:bg-slate-500/10 flex items-center gap-2.5"
                  >
                    <NotebookPen className="w-4 h-4 text-violet-500 shrink-0" />
                    <div>
                      <div>导出批注笔记到微信</div>
                      <div className="text-[10px] opacity-65">
                        汇总 {highlights.length} 条批注与 {bookmarks.length} 个书签
                      </div>
                    </div>
                  </button>
                  {doc.format === 'vsbook' && (
                    <>
                      <button
                        onClick={handleDirectPushNotesToLingBi}
                        className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium hover:bg-slate-500/10 flex items-center gap-2.5"
                      >
                        <Share2 className="w-4 h-4 text-sky-500 shrink-0" />
                        <div>
                          <div>直传批注回电脑灵笔</div>
                          <div className="text-[10px] opacity-65">局域网 / Tailscale 零云端直传</div>
                        </div>
                      </button>
                      <button
                        onClick={handleShareLingBiRevision}
                        className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium hover:bg-slate-500/10 flex items-center gap-2.5"
                      >
                        <Highlighter className="w-4 h-4 text-cyan-500 shrink-0" />
                        <div>
                          <div>导出灵笔改稿清单</div>
                          <div className="text-[10px] opacity-65">带章节定位，回传电脑照改</div>
                        </div>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Split Workspace (Tablet: Side-by-side, Phone: Fullscreen + Bottom Sheet) */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative z-10">
        <ReaderSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          onClose={() => setSidebarOpen(false)}
          theme={settings.theme}
          toc={toc}
          bookmarks={bookmarks}
          highlights={highlights}
          searchQuery={searchQuery}
          searchResults={searchResults}
          onSearchChange={setSearchQuery}
          onSelectToc={(item) => {
            saveCurrentAsReturnTarget();
            triggerJump({
              page: item.page,
              chapterIndex: item.chapterIndex,
              anchorId: item.anchorId,
            });
          }}
          onSelectBookmark={(bm) => {
            saveCurrentAsReturnTarget();
            triggerJump({
              page: bm.location.page,
              chapterIndex: bm.location.chapterIndex,
              scrollRatio: bm.location.scrollRatio,
              sheetName: bm.location.sheetName,
            });
          }}
          onDeleteBookmark={handleDeleteBookmark}
          onSelectHighlight={(hl) => {
            saveCurrentAsReturnTarget();
            triggerJump({
              page: hl.location.page,
              chapterIndex: hl.location.chapterIndex,
              scrollRatio: hl.location.scrollRatio,
            });
          }}
          onDeleteHighlight={handleDeleteHighlight}
          onSelectSearchResult={(match) => {
            saveCurrentAsReturnTarget();
            triggerJump({
              page: match.page,
              chapterIndex: match.chapterIndex,
              anchorId: match.anchorId,
              sheetName: match.sheetName,
              rowIndex: match.rowIndex,
            });
          }}
        />

        {/* Active Format Reading Viewport */}
        <div
          ref={viewportRef}
          className={`flex-1 min-w-0 h-full overflow-hidden relative ${
            !isSpreadsheet ? 'safe-top' : ''
          }`}
          onClick={handleViewportClick}
          onTouchStart={(e) => {
            if (autoScrollActive && !autoScrollPaused) setAutoScrollPaused(true);
            handleTouchStart(e);
          }}
          onTouchEnd={handleTouchEnd}
        >
          <Suspense
            fallback={
              <div
                className="h-full w-full flex items-center justify-center text-xs"
                style={{ backgroundColor: t.bg, color: t.muted }}
              >
                正在加载文档引擎...
              </div>
            }
          >
          {doc.format === 'txt' && (
            <TxtReader
              doc={doc}
              settings={settings}
              highlights={highlights}
              activeSpokenText={ttsPlaying ? ttsChunks[ttsIndex]?.text : undefined}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}

          {doc.format === 'md' && (
            <MarkdownReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}

          {doc.format === 'pdf' && (
            <PdfReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onUpdateSettings={onSettingsChange}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
            />
          )}

          {doc.format === 'docx' && (
            <WordReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}

          {doc.format === 'xlsx' && (
            <ExcelReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
            />
          )}

          {doc.format === 'epub' && (
            <EpubReader
              doc={doc}
              settings={settings}
              highlights={highlights}
              activeSpokenText={ttsPlaying ? ttsChunks[ttsIndex]?.text : undefined}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}

          {doc.format === 'pptx' && (
            <PptxReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}

          {doc.format === 'html' && (
            <HtmlReader
              doc={doc}
              settings={settings}
              searchQuery={searchQuery}
              jumpTarget={jumpTarget}
              onTocReady={setToc}
              onSearchResults={setSearchResults}
              onProgressChange={handleProgressChange}
              onTextSelected={(text, location) => setPendingSelection({ text, location })}
            />
          )}
          </Suspense>
        </div>
      </div>

      {/* Minimalist Book Page Footer (visible in immersive full-screen reading) */}
      {!isSpreadsheet && !chromeVisible && (
        <div
          className="safe-bottom px-5 py-1.5 flex items-center justify-between gap-3 text-[11px] pointer-events-none shrink-0 relative z-10"
          style={{ backgroundColor: 'transparent', color: t.muted }}
        >
          <span className="truncate flex-1 opacity-80">{currentExcerpt}</span>
          <span className="font-mono opacity-80 shrink-0 flex items-center gap-2">
            <span>{progress}%</span>
            <span>{clockText}</span>
          </span>
        </div>
      )}

      {/* Native Mobile Bottom Reading Control Dock (slides up on tap) */}
      {!isSpreadsheet && (
        <div
          className={`fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md transition-all duration-200 safe-bottom ${
            chromeVisible
              ? 'translate-y-0 opacity-100 pointer-events-auto'
              : 'translate-y-full opacity-0 pointer-events-none'
          }`}
          style={{ backgroundColor: `${t.surface}f0`, borderColor: t.border }}
        >
          {/* Interactive Seekable Progress Strip + One-Tap Return */}
          <div className="px-5 pt-3 pb-1 flex items-center gap-2">
            <span className="text-[11px] truncate flex-1" style={{ color: t.muted }}>
              {currentExcerpt}
            </span>
            {returnTarget && (
              <button
                onClick={() => {
                  const target = returnTarget;
                  setReturnTarget(null);
                  if (target.page !== undefined) triggerJump({ page: target.page });
                  else if (target.chapterIndex !== undefined && settings.txtMode === 'paginated')
                    triggerJump({ chapterIndex: target.chapterIndex });
                  else if (target.scrollRatio !== undefined)
                    triggerJump({ scrollRatio: target.scrollRatio });
                }}
                className="px-2 py-0.5 rounded-full text-[10.5px] font-medium border shrink-0 active:scale-95 transition-transform"
                style={{
                  borderColor: t.accent,
                  color: t.accent,
                  backgroundColor: `${t.accent}14`,
                }}
              >
                ↩ 返回刚才({returnTarget.progress}%)
              </button>
            )}
            <span className="text-[11px] font-mono font-semibold shrink-0" style={{ color: t.accent }}>
              {progress}%
            </span>
          </div>
          <div className="px-5 pb-2 flex items-center">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={progress}
              onChange={(e) => handleSeekProgress(Number(e.target.value))}
              className="w-full h-1.5 accent-violet-600 cursor-pointer"
              aria-label="拖动调节阅读进度"
            />
          </div>

          {/* 5 Large Touch Reading Buttons */}
          <div className="grid grid-cols-5 px-1 pb-1.5">
            <button
              onClick={() => {
                setSidebarTab('toc');
                setSidebarOpen(true);
              }}
              className="flex flex-col items-center justify-center py-2 gap-1 active:scale-95 transition-transform"
              style={{ color: t.text }}
            >
              <ListTree className="w-5 h-5" />
              <span className="text-[10.5px] font-medium">目录</span>
            </button>

            <button
              onClick={handleOpenTts}
              className="flex flex-col items-center justify-center py-2 gap-1 active:scale-95 transition-transform"
              style={{ color: ttsOpen ? t.accent : t.text }}
            >
              <Headphones className="w-5 h-5" />
              <span className="text-[10.5px] font-medium">听书</span>
            </button>

            <button
              onClick={toggleNightMode}
              className="flex flex-col items-center justify-center py-2 gap-1 active:scale-95 transition-transform"
              style={{ color: t.text }}
            >
              {isDarkTheme(settings.theme) ? (
                <Sun className="w-5 h-5 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
              <span className="text-[10.5px] font-medium">
                {isDarkTheme(settings.theme) ? '日间' : '夜间'}
              </span>
            </button>

            <button
              onClick={() => setSettingsOpen(true)}
              className="flex flex-col items-center justify-center py-2 gap-1 active:scale-95 transition-transform"
              style={{ color: t.text }}
            >
              <Settings className="w-5 h-5" />
              <span className="text-[10.5px] font-medium">设置</span>
            </button>

            <button
              onClick={() => {
                setSidebarTab('highlights');
                setSidebarOpen(true);
              }}
              className="flex flex-col items-center justify-center py-2 gap-1 active:scale-95 transition-transform"
              style={{ color: t.text }}
            >
              <Highlighter className="w-5 h-5" />
              <span className="text-[10.5px] font-medium">
                笔记{highlights.length + bookmarks.length > 0 ? `(${highlights.length + bookmarks.length})` : ''}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Text Highlight & Annotation Bar */}
      <SelectionToolbar
        selectedText={pendingSelection?.text || ''}
        onSave={handleSaveHighlight}
        onStartTtsFromHere={handleStartTtsFromSelection}
        onDismiss={() => {
          setPendingSelection(null);
          window.getSelection()?.removeAllRanges();
        }}
      />

      {/* Minimal Floating Silent Auto-Scroll Controller */}
      {autoScrollActive && !ttsOpen && (
        <div
          data-no-hud-toggle
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 rounded-full border shadow-2xl px-3 py-1.5 flex items-center gap-2 backdrop-blur-md safe-bottom"
          style={{ backgroundColor: `${t.surface}f2`, borderColor: t.border, color: t.text }}
        >
          <button
            onClick={() => setAutoScrollSpeed((s) => Math.max(1, s - 1))}
            className="w-7 h-7 rounded-full hover:bg-slate-500/10 flex items-center justify-center"
            title="减速"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono font-semibold min-w-[34px] text-center">
            {autoScrollSpeed}档
          </span>
          <button
            onClick={() => setAutoScrollSpeed((s) => Math.min(5, s + 1))}
            className="w-7 h-7 rounded-full hover:bg-slate-500/10 flex items-center justify-center"
            title="加速"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 opacity-30" style={{ backgroundColor: t.muted }} />
          <button
            onClick={() => setAutoScrollPaused((p) => !p)}
            className="w-7 h-7 rounded-full flex items-center justify-center"
            style={{ backgroundColor: `${t.accent}1f`, color: t.accent }}
            title={autoScrollPaused ? '继续滚屏' : '暂停滚屏'}
          >
            {autoScrollPaused ? (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            ) : (
              <Pause className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
          <button
            onClick={() => {
              setAutoScrollActive(false);
              setAutoScrollPaused(false);
            }}
            className="w-7 h-7 rounded-full hover:bg-slate-500/10 flex items-center justify-center"
            title="退出自动滚屏"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Voice Reading (TTS) Player */}
      <TtsPlayerBar
        visible={ttsOpen}
        loading={ttsLoading}
        playing={ttsPlaying}
        currentIndex={ttsIndex}
        totalChunks={ttsChunks.length}
        currentText={ttsChunks[ttsIndex]?.text || ''}
        rate={ttsRate}
        voiceLabel={settings.ttsVoiceName?.replace(/Microsoft |Apple |Online \(Natural\) |Google /gi, '')}
        voices={ttsVoices}
        selectedVoiceName={settings.ttsVoiceName}
        sleepRemainingSec={ttsSleepSec}
        theme={settings.theme}
        onTogglePlay={handleToggleTtsPlay}
        onPrev={() => handleTtsStep(-1)}
        onNext={() => handleTtsStep(1)}
        onCycleRate={handleCycleTtsRate}
        onSelectVoice={handleSelectVoice}
        onCycleSleepTimer={handleCycleSleepTimer}
        onClose={handleCloseTts}
      />

      {/* Warm Blue-Light Eye-Care Filter Overlay */}
      {(settings.warmFilter ?? 0) > 0 && (
        <div
          className="fixed inset-0 z-50 pointer-events-none transition-opacity duration-150"
          style={{
            backgroundColor: '#ff9800',
            mixBlendMode: 'multiply',
            opacity: Math.min(0.28, (settings.warmFilter ?? 0) * 0.0065),
          }}
        />
      )}

      {/* Screen Brightness Dimmer Overlay */}
      {(settings.brightness ?? 1) < 0.99 && (
        <div
          className="fixed inset-0 z-50 pointer-events-none bg-black transition-opacity duration-150"
          style={{ opacity: Math.max(0, Math.min(0.65, 1 - (settings.brightness ?? 1))) }}
        />
      )}

      {/* In-Document Image Tap-to-Zoom Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-xs flex flex-col safe-top safe-bottom"
          onClick={() => {
            setLightboxImg(null);
            setLightboxZoom(1);
          }}
        >
          <div
            className="px-4 py-3 flex items-center justify-between text-white shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <button
                onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-xs font-mono"
              >
                -
              </button>
              <span className="text-xs font-mono min-w-[44px] text-center">
                {Math.round(lightboxZoom * 100)}%
              </span>
              <button
                onClick={() => setLightboxZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-xs font-mono"
              >
                +
              </button>
            </div>
            <button
              onClick={() => {
                setLightboxImg(null);
                setLightboxZoom(1);
              }}
              className="p-2 rounded-full bg-white/15 hover:bg-white/25"
              aria-label="关闭预览"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-4">
            <img
              src={lightboxImg.src}
              alt={lightboxImg.alt || '插图放大预览'}
              onClick={(e) => {
                e.stopPropagation();
                setLightboxZoom((z) => (z >= 2.5 ? 1 : Number((z + 0.75).toFixed(2))));
              }}
              className="max-w-full max-h-full object-contain rounded-lg transition-transform duration-200 cursor-zoom-in"
              style={{ transform: `scale(${lightboxZoom})` }}
            />
          </div>
        </div>
      )}

      {/* Export / Share Toast */}
      {shareToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-lg">
          {shareToast}
        </div>
      )}

      {/* Appearance Settings Bottom Sheet */}
      <SettingsDrawer
        open={settingsOpen}
        format={doc.format}
        settings={settings}
        autoScrollActive={autoScrollActive}
        onToggleAutoScroll={handleToggleAutoScroll}
        onChange={onSettingsChange}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
};
