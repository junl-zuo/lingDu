import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { addDocumentFromBlob, db, deleteDocument } from './db/database';
import {
  DEFAULT_READER_SETTINGS,
  isDarkTheme,
  THEME_STYLES,
  type BookDocument,
  type ReaderSettings,
  type VoiceDraft,
} from './types/reader';
import { loadReaderSettings, saveReaderSettings } from './utils/settingsStorage';
import { seedSampleDocumentsIfEmpty } from './utils/sampleDocs';
import { importLocalFiles } from './utils/importService';
import { exportDocumentAsTxt, shareDocumentToWeChat } from './utils/exportShareService';
import { checkAndAppendWebNovelUpdates } from './utils/webNovelScraper';
import {
  applyNativeStatusBar,
  hideNativeSplash,
  registerNativeAppListeners,
} from './utils/nativeBridge';
import { BookshelfView } from './components/BookshelfView';
import { ImportModal } from './components/ImportModal';
import { AllNotesModal } from './components/AllNotesModal';
import { LingBiSyncModal } from './components/LingBiSyncModal';
import { SettingsModal } from './components/SettingsModal';

const ReaderWorkspace = lazy(() =>
  import('./components/ReaderWorkspace').then((m) => ({ default: m.ReaderWorkspace })),
);
const LingBiCreatorWorkspace = lazy(() =>
  import('./components/LingBiCreatorWorkspace').then((m) => ({
    default: m.LingBiCreatorWorkspace,
  })),
);

export default function App() {
  const [documents, setDocuments] = useState<BookDocument[]>([]);
  const [voiceDrafts, setVoiceDrafts] = useState<VoiceDraft[]>([]);
  const [activeDoc, setActiveDoc] = useState<BookDocument | null>(null);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTab, setImportTab] = useState<'local' | 'wechat' | 'url' | 'wifi'>('local');
  const [allNotesOpen, setAllNotesOpen] = useState(false);
  const [lingBiSyncOpen, setLingBiSyncOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privateUnlocked, setPrivateUnlocked] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [createBookModalOpen, setCreateBookModalOpen] = useState(false);
  const [newBookName, setNewBookName] = useState('');
  const [globalToast, setGlobalToast] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const readerBackHandlerRef = useRef<(() => boolean) | null>(null);

  const showGlobalToast = useCallback((msg: string) => {
    setGlobalToast(msg);
    window.setTimeout(() => setGlobalToast(null), 2800);
  }, []);

  const refreshDocuments = useCallback(async () => {
    const [allDocs, allDrafts] = await Promise.all([
      db.documents.orderBy('lastOpenedAt').reverse().toArray(),
      db.voiceDrafts.orderBy('updatedAt').reverse().toArray(),
    ]);
    setDocuments(allDocs);
    setVoiceDrafts(allDrafts);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const saved = await loadReaderSettings();
        setSettings(saved);
        await applyNativeStatusBar(saved.theme);
        await seedSampleDocumentsIfEmpty();
        await refreshDocuments();
      } catch (err) {
        console.error('灵读初始化异常:', err);
      } finally {
        setReady(true);
        hideNativeSplash();
      }
    })();
  }, [refreshDocuments]);

  const handleSettingsChange = useCallback((next: ReaderSettings) => {
    setSettings(next);
    saveReaderSettings(next);
    applyNativeStatusBar(next.theme);
  }, []);

  // Android hardware back button & system "Open With 灵读" integration
  useEffect(() => {
    return registerNativeAppListeners({
      onBackButton: () => {
        if (createBookModalOpen) {
          setCreateBookModalOpen(false);
          return true;
        }
        if (pinModalOpen) {
          setPinModalOpen(false);
          return true;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return true;
        }
        if (allNotesOpen) {
          setAllNotesOpen(false);
          return true;
        }
        if (lingBiSyncOpen) {
          setLingBiSyncOpen(false);
          return true;
        }
        if (importModalOpen) {
          setImportModalOpen(false);
          return true;
        }
        if (activeDoc) {
          if (readerBackHandlerRef.current?.()) {
            return true;
          }
          setActiveDoc(null);
          refreshDocuments();
          return true;
        }
        return false;
      },
      onOpenExternalDoc: (doc) => {
        refreshDocuments();
        setActiveDoc(doc);
      },
    });
  }, [
    activeDoc,
    allNotesOpen,
    createBookModalOpen,
    importModalOpen,
    lingBiSyncOpen,
    pinModalOpen,
    refreshDocuments,
    settingsOpen,
  ]);

  const handleTogglePrivateShelf = () => {
    if (privateUnlocked) {
      setPrivateUnlocked(false);
      return;
    }
    setPinInput('');
    setPinError(null);
    setPinModalOpen(true);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (cleaned.length < 4) {
      setPinError('请输入至少 4 位数字密码');
      return;
    }
    if (!settings.privatePin) {
      handleSettingsChange({ ...settings, privatePin: cleaned });
      setPrivateUnlocked(true);
      setPinModalOpen(false);
      return;
    }
    if (cleaned === settings.privatePin) {
      setPrivateUnlocked(true);
      setPinModalOpen(false);
    } else {
      setPinError('密码不正确，请重试');
    }
  };

  const handleOpenDoc = async (doc: BookDocument) => {
    await db.documents.update(doc.id, { lastOpenedAt: Date.now() });
    const latest = await db.documents.get(doc.id);
    setActiveDoc(latest || doc);
    refreshDocuments();
  };

  const handleToggleFavorite = async (doc: BookDocument) => {
    await db.documents.update(doc.id, { favorite: !doc.favorite });
    refreshDocuments();
  };

  const handleUpdateDocMeta = async (docId: string, patch: Partial<BookDocument>) => {
    await db.documents.update(docId, patch);
    refreshDocuments();
    if (patch.isPrivate === true) {
      showGlobalToast('已移入私密书架，可在「设置 → 数据 → 私密书架」输入密码查看');
    } else if (patch.isPrivate === false) {
      showGlobalToast('已移出私密书架，恢复到常规书架');
    }
  };

  const handleShareDoc = async (doc: BookDocument) => {
    try {
      await shareDocumentToWeChat(doc);
    } catch {
      // user cancelled share sheet
    }
  };

  const handleExportTxt = async (doc: BookDocument) => {
    try {
      await exportDocumentAsTxt(doc);
    } catch (e) {
      showGlobalToast(e instanceof Error ? `导出 TXT 失败：${e.message}` : '导出失败');
    }
  };

  const handleCheckNovelUpdate = async (doc: BookDocument) => {
    if (!doc.sourceUrl) return;
    showGlobalToast(`正在检查《${doc.title}》最新章节...`);
    try {
      const existingText = await doc.data.text();
      const res = await checkAndAppendWebNovelUpdates(existingText, doc.sourceUrl, doc.title);
      if (res.addedCount > 0 && res.updatedBlob) {
        await db.documents.update(doc.id, {
          data: res.updatedBlob,
          size: res.updatedBlob.size,
          lastOpenedAt: Date.now(),
        });
        await refreshDocuments();
        showGlobalToast(`《${doc.title}》已追更 +${res.addedCount} 章（阅读进度已保留）`);
      } else {
        showGlobalToast(`《${doc.title}》已是最新章节`);
      }
    } catch (e) {
      showGlobalToast(e instanceof Error ? `追更失败：${e.message}` : '追更失败');
    }
  };

  const handleDeleteDoc = async (doc: BookDocument) => {
    if (!window.confirm(`确定要从书架删除《${doc.title}》吗？`)) return;
    await deleteDocument(doc.id);
    if (activeDoc?.id === doc.id) setActiveDoc(null);
    refreshDocuments();
  };

  const handleBatchDeleteDocs = async (docIds: string[]) => {
    if (docIds.length === 0) return;
    if (!window.confirm(`确定要批量删除选中的 ${docIds.length} 本书吗？`)) return;
    for (const id of docIds) {
      await deleteDocument(id);
    }
    if (activeDoc && docIds.includes(activeDoc.id)) setActiveDoc(null);
    await refreshDocuments();
    showGlobalToast(`已批量移除 ${docIds.length} 本书`);
  };

  const handleBatchUpdateMeta = async (docIds: string[], patch: Partial<BookDocument>) => {
    if (docIds.length === 0) return;
    for (const id of docIds) {
      await db.documents.update(id, patch);
    }
    await refreshDocuments();
    if (patch.isPrivate === true) {
      showGlobalToast(`已将 ${docIds.length} 本书移入私密书架（设置 → 数据 → 私密书架查看）`);
    } else if (patch.isPrivate === false) {
      showGlobalToast(`已将 ${docIds.length} 本书移出私密书架`);
    } else {
      showGlobalToast(`已更新 ${docIds.length} 本书`);
    }
  };

  const handleCreateCreatorBook = () => {
    setNewBookName('');
    setCreateBookModalOpen(true);
  };

  const handleConfirmCreateCreatorBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBookName.trim();
    if (!trimmed) return;
    setCreateBookModalOpen(false);
    const now = Date.now();
    const bookId = `book_ld_${now.toString(36)}`;
    const bundle = {
      format: 'voicescribe-book-backup-v1' as const,
      exportedAt: now,
      book: {
        id: bookId,
        scenarioId: 'novel',
        name: trimmed,
        createdAt: now,
        updatedAt: now,
        volumes: [{ id: `vol_${now.toString(36)}`, name: '第一卷', createdAt: now }],
        storyBible: {
          glossary: '',
          outline: '',
          characters: [],
          worldEntries: [],
          plotEvents: [],
          foreshadows: [],
          autoExtract: true,
        },
      },
      sessions: [],
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const created = await addDocumentFromBlob({
      fileName: `${trimmed}.vsbook.json`,
      blob,
      source: 'local',
      formatOverride: 'vsbook',
    });
    await refreshDocuments();
    setActiveDoc(created);
  };

  const handleDropFiles = async (files: FileList) => {
    const imported = await importLocalFiles(files);
    await refreshDocuments();
    if (imported.length === 1) {
      handleOpenDoc(imported[0]);
    }
  };

  if (!ready) {
    return (
      <div className="h-full flex items-center justify-center bg-[#f2effa] text-[#6b6584] text-sm">
        正在初始化灵读（LingDu）...
      </div>
    );
  }

  return (
    <div className={`h-full w-full ${isDarkTheme(settings.theme) ? 'dark' : ''}`}>
      {activeDoc ? (
        <Suspense
          fallback={
            <div
              className="h-full w-full flex items-center justify-center text-sm"
              style={{
                backgroundColor: THEME_STYLES[settings.theme].bg,
                color: THEME_STYLES[settings.theme].muted,
              }}
            >
              正在打开《{activeDoc.title}》...
            </div>
          }
        >
          {activeDoc.format === 'vsbook' ? (
            <LingBiCreatorWorkspace
              doc={activeDoc}
              settings={settings}
              onBack={() => {
                setActiveDoc(null);
                refreshDocuments();
              }}
              onDocUpdated={refreshDocuments}
              onOpenSyncConfig={() => setLingBiSyncOpen(true)}
            />
          ) : (
            <ReaderWorkspace
              doc={activeDoc}
              settings={settings}
              onSettingsChange={handleSettingsChange}
              onBack={() => {
                setActiveDoc(null);
                refreshDocuments();
              }}
              onDocUpdated={refreshDocuments}
              onRegisterBackHandler={(fn) => {
                readerBackHandlerRef.current = fn;
              }}
            />
          )}
        </Suspense>
      ) : (
        <BookshelfView
          documents={documents}
          workspace={settings.workspace || 'standard'}
          onWorkspaceChange={(ws) => handleSettingsChange({ ...settings, workspace: ws })}
          theme={settings.theme}
          onOpenDoc={handleOpenDoc}
          onOpenImport={(tab = 'local') => {
            setImportTab(tab);
            setImportModalOpen(true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLingBiSync={() => setLingBiSyncOpen(true)}
          onCreateCreatorBook={handleCreateCreatorBook}
          privateUnlocked={privateUnlocked}
          onTogglePrivateShelf={handleTogglePrivateShelf}
          onUpdateDocMeta={handleUpdateDocMeta}
          onDropFiles={handleDropFiles}
          onToggleFavorite={handleToggleFavorite}
          onShareDoc={handleShareDoc}
          onExportTxt={handleExportTxt}
          onCheckUpdate={handleCheckNovelUpdate}
          onDeleteDoc={handleDeleteDoc}
          onBatchDeleteDocs={handleBatchDeleteDocs}
          onBatchUpdateMeta={handleBatchUpdateMeta}
        />
      )}

      <ImportModal
        open={importModalOpen}
        initialTab={importTab}
        onClose={() => setImportModalOpen(false)}
        onImported={async (docs) => {
          await refreshDocuments();
          if (docs.length === 1) {
            handleOpenDoc(docs[0]);
          }
        }}
      />

      <AllNotesModal
        open={allNotesOpen}
        theme={settings.theme}
        documents={documents}
        onClose={() => setAllNotesOpen(false)}
        onOpenDoc={handleOpenDoc}
      />

      <LingBiSyncModal
        open={lingBiSyncOpen}
        theme={settings.theme}
        creatorBooks={documents.filter((d) => d.format === 'vsbook')}
        voiceDrafts={voiceDrafts}
        onClose={() => setLingBiSyncOpen(false)}
        onSynced={() => refreshDocuments()}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        docCount={documents.length}
        totalBytes={documents.reduce((s, d) => s + d.size, 0)}
        privateUnlocked={privateUnlocked}
        onChange={handleSettingsChange}
        onOpenAllNotes={() => setAllNotesOpen(true)}
        onTogglePrivateShelf={handleTogglePrivateShelf}
        onResetPrivatePin={() => {
          setPrivateUnlocked(false);
          handleSettingsChange({ ...settings, privatePin: undefined });
        }}
        onDataRestored={refreshDocuments}
        onClose={() => setSettingsOpen(false)}
      />

      {createBookModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setCreateBookModalOpen(false)}
        >
          <form
            onSubmit={handleConfirmCreateCreatorBook}
            className="w-full max-w-xs rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{
              backgroundColor: THEME_STYLES[settings.theme].surface,
              borderColor: THEME_STYLES[settings.theme].border,
              color: THEME_STYLES[settings.theme].text,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-base">新建灵笔书本</h3>
            <p className="text-xs" style={{ color: THEME_STYLES[settings.theme].muted }}>
              创建后可直接新建章节并语音口述，之后一键回传电脑灵笔进行 AI 转写。
            </p>
            <input
              type="text"
              autoFocus
              value={newBookName}
              onChange={(e) => setNewBookName(e.target.value)}
              placeholder="输入书名（如：长安诡事录）"
              className="w-full px-3 py-2.5 text-sm rounded-xl border focus:outline-none"
              style={{
                backgroundColor: THEME_STYLES[settings.theme].bg,
                borderColor: THEME_STYLES[settings.theme].border,
                color: THEME_STYLES[settings.theme].text,
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCreateBookModalOpen(false)}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: THEME_STYLES[settings.theme].border }}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!newBookName.trim()}
                className="py-2 rounded-xl text-xs font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: THEME_STYLES[settings.theme].accent,
                  color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                立即创建
              </button>
            </div>
          </form>
        </div>
      )}

      {pinModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setPinModalOpen(false)}
        >
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-xs rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{
              backgroundColor: THEME_STYLES[settings.theme].surface,
              borderColor: THEME_STYLES[settings.theme].border,
              color: THEME_STYLES[settings.theme].text,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5" style={{ color: THEME_STYLES[settings.theme].accent }} />
              <h3 className="font-bold text-base">
                {settings.privatePin ? '解锁私密书架' : '设置私密书架密码'}
              </h3>
            </div>
            <p className="text-xs" style={{ color: THEME_STYLES[settings.theme].muted }}>
              {settings.privatePin
                ? '请输入您的私密书架密码以查看已隐藏文档。'
                : '首次使用请设置 4 位及以上数字密码，后续可用于加密保护私密文档。'}
            </p>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError(null);
              }}
              placeholder="输入数字密码（至少 4 位）"
              className="w-full px-3 py-2.5 text-center tracking-[0.35em] font-mono text-base rounded-xl border focus:outline-none"
              style={{
                backgroundColor: THEME_STYLES[settings.theme].bg,
                borderColor: THEME_STYLES[settings.theme].border,
                color: THEME_STYLES[settings.theme].text,
              }}
            />
            {pinError && <p className="text-xs text-rose-500">{pinError}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: THEME_STYLES[settings.theme].border }}
              >
                取消
              </button>
              <button
                type="submit"
                className="py-2 rounded-xl text-xs font-semibold"
                style={{
                  backgroundColor: THEME_STYLES[settings.theme].accent,
                  color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                确认
              </button>
            </div>
          </form>
        </div>
      )}
      {globalToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2 rounded-2xl bg-slate-900/92 text-white text-xs font-medium shadow-xl text-center">
          {globalToast}
        </div>
      )}
    </div>
  );
}
