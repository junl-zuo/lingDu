import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCircle2,
  Loader2,
  Mic,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';
import { db } from '../db/database';
import {
  THEME_STYLES,
  type BookDocument,
  type ReadingTheme,
  type VoiceDraft,
} from '../types/reader';
import {
  connectWithPairingToken,
  fetchLingBiBooks,
  loadLingBiSyncConfig,
  pingLingBi,
  pullBookFromLingBi,
  pushNotesToLingBi,
  pushRawChapterToLingBi,
  saveLingBiSyncConfig,
  type LingBiSyncConfig,
  type RemoteLingBiBook,
} from '../utils/lingBiSyncService';

interface LingBiSyncModalProps {
  open: boolean;
  theme: ReadingTheme;
  /** Strictly ONLY LingBi creator books (.vsbook.json) */
  creatorBooks: BookDocument[];
  /** Strictly ONLY voice-dictated raw chapters */
  voiceDrafts: VoiceDraft[];
  onClose: () => void;
  onSynced: () => void;
}

export const LingBiSyncModal: React.FC<LingBiSyncModalProps> = ({
  open,
  theme,
  creatorBooks,
  voiceDrafts,
  onClose,
  onSynced,
}) => {
  const [cfg, setCfg] = useState<LingBiSyncConfig>(() => loadLingBiSyncConfig());
  const [pairingToken, setPairingToken] = useState('');
  const [tab, setTab] = useState<'pull' | 'push'>('pull');
  const [connectedDevice, setConnectedDevice] = useState<string | null>(null);
  const [remoteBooks, setRemoteBooks] = useState<RemoteLingBiBook[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const t = THEME_STYLES[theme];

  useEffect(() => {
    if (open) {
      setCfg(loadLingBiSyncConfig());
      setMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const updateCfg = (patch: Partial<LingBiSyncConfig>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveLingBiSyncConfig(next);
  };

  const handleConnectWithToken = async () => {
    if (!pairingToken.trim()) return;
    setBusyKey('connect');
    setMsg(null);
    try {
      const res = await connectWithPairingToken(pairingToken);
      setCfg(res.config);
      const list = await fetchLingBiBooks(res.config);
      setConnectedDevice(res.deviceName);
      setRemoteBooks(list);
      setPairingToken('');
      setMsg({
        type: 'ok',
        text: `口令配对成功！已自动连上「${res.deviceName}」(${res.config.baseUrl})，发现 ${list.length} 本灵笔书本`,
      });
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : '口令配对失败' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleConnect = async () => {
    setBusyKey('connect');
    setMsg(null);
    try {
      const info = await pingLingBi(cfg);
      const list = await fetchLingBiBooks(cfg);
      setConnectedDevice(info.deviceName);
      setRemoteBooks(list);
      setMsg({
        type: 'ok',
        text: `已直连电脑「${info.deviceName}」，发现 ${list.length} 本灵笔书本`,
      });
    } catch (e) {
      setConnectedDevice(null);
      setRemoteBooks([]);
      setMsg({ type: 'err', text: e instanceof Error ? e.message : '连接失败' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePullBook = async (book: RemoteLingBiBook) => {
    setBusyKey(`pull-${book.id}`);
    setMsg(null);
    try {
      const { doc, updated } = await pullBookFromLingBi(cfg, book.id, book.name);
      onSynced();
      setMsg({
        type: 'ok',
        text: updated
          ? `已更新《${doc.title}》最新章节（保留本地阅读进度与批注）`
          : `已拉取《${doc.title}》到灵笔创作空间`,
      });
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : '拉取失败' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushRawDraft = async (draft: VoiceDraft) => {
    setBusyKey(`draft-${draft.id}`);
    setMsg(null);
    try {
      const res = await pushRawChapterToLingBi(cfg, draft);
      await db.voiceDrafts.update(draft.id, { syncedAt: Date.now() });
      onSynced();
      setMsg({
        type: 'ok',
        text: `已传回 ${res.segmentCount} 段纯原文至灵笔《${res.bookName} · ${res.chapterTitle}》（可在电脑灵笔一键 AI 校对出正文）`,
      });
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : '推送原文失败' });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushNotes = async (doc: BookDocument) => {
    setBusyKey(`notes-${doc.id}`);
    setMsg(null);
    try {
      const [hls, bms] = await Promise.all([
        db.highlights.where('docId').equals(doc.id).toArray(),
        db.bookmarks.where('docId').equals(doc.id).toArray(),
      ]);
      if (hls.length === 0 && bms.length === 0) {
        setMsg({ type: 'err', text: `《${doc.title}》当前还没有批注或书签可回传` });
        setBusyKey(null);
        return;
      }
      const res = await pushNotesToLingBi(cfg, doc, hls, bms);
      setMsg({
        type: 'ok',
        text: `已将 ${res.importedCount} 条看稿批注直传回电脑灵笔《${res.bookName}》`,
      });
    } catch (e) {
      setMsg({ type: 'err', text: e instanceof Error ? e.message : '回传批注失败' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden safe-bottom"
        style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-slate-400/35" />
        </div>

        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: t.border }}
        >
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5" style={{ color: t.accent }} />
            <div>
              <h2 className="font-bold text-base leading-tight">灵笔创作 · 零云端双向直连</h2>
              <p className="text-[11px]" style={{ color: t.muted }}>
                仅同步创作模式书本、看稿批注与口述原文（与常规阅读隔离）
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-500/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Connection Bar */}
        <div className="px-5 pt-4 pb-3 space-y-2.5 border-b shrink-0" style={{ borderColor: t.border }}>
          {/* 1-Tap Pairing Token Input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={pairingToken}
              onChange={(e) => setPairingToken(e.target.value)}
              placeholder="粘贴电脑灵笔「一键配对口令」(LINGBI::...) 自动连内网/Tailscale"
              className="flex-1 px-3 py-2 text-xs rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
            <button
              type="button"
              onClick={handleConnectWithToken}
              disabled={busyKey !== null || !pairingToken.trim()}
              className="px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-45"
              style={{ backgroundColor: `${t.accent}1a`, color: t.accent }}
            >
              口令直连
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={cfg.baseUrl}
              onChange={(e) => updateCfg({ baseUrl: e.target.value })}
              placeholder="http://192.168.1.100:43210 或 Tailscale IP"
              className="sm:col-span-2 px-3 py-2 text-xs rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={cfg.pin}
              onChange={(e) => updateCfg({ pin: e.target.value })}
              placeholder="4 位配对码"
              className="px-3 py-2 text-xs rounded-xl border font-mono text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
          </div>

          <button
            onClick={handleConnect}
            disabled={busyKey !== null}
            className="w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: t.accent,
              color: theme === 'dark' ? '#0f0d1b' : '#ffffff',
            }}
          >
            {busyKey === 'connect' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : connectedDevice ? (
              <RefreshCw className="w-4 h-4" />
            ) : (
              <Wifi className="w-4 h-4" />
            )}
            <span>
              {connectedDevice ? `已直连「${connectedDevice}」· 刷新灵笔书库` : '连接电脑端灵笔'}
            </span>
          </button>

          {/* Direction Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ backgroundColor: t.bg }}>
            <button
              onClick={() => setTab('pull')}
              className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: tab === 'pull' ? t.surface : 'transparent',
                color: tab === 'pull' ? t.accent : t.muted,
              }}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              <span>从灵笔拉书</span>
            </button>
            <button
              onClick={() => setTab('push')}
              className="py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: tab === 'push' ? t.surface : 'transparent',
                color: tab === 'push' ? t.accent : t.muted,
              }}
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              <span>回传原文与批注</span>
            </button>
          </div>
        </div>

        {/* Body List */}
        <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-3 space-y-3">
          {tab === 'pull' ? (
            remoteBooks.length === 0 ? (
              <div className="text-center py-10 text-xs space-y-1.5" style={{ color: t.muted }}>
                <p>在电脑端「灵笔」左侧书库顶部点 Wi-Fi 图标开启互传，</p>
                <p>填入上方地址与 4 位配对码即可拉取书本到创作空间。</p>
              </div>
            ) : (
              remoteBooks.map((book) => (
                <div
                  key={book.id}
                  className="p-3 rounded-2xl border flex items-center justify-between gap-3"
                  style={{ backgroundColor: t.bg, borderColor: t.border }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{book.name}</div>
                    <div className="text-[11px] mt-0.5" style={{ color: t.muted }}>
                      {book.chapterCount} 章 · {book.charCount.toLocaleString()} 字
                    </div>
                  </div>
                  <button
                    onClick={() => handlePullBook(book)}
                    disabled={busyKey !== null}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 flex items-center gap-1 disabled:opacity-50"
                    style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
                  >
                    {busyKey === `pull-${book.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                    )}
                    <span>拉取</span>
                  </button>
                </div>
              ))
            )
          ) : (
            <>
              {/* 1. Voice-dictated Raw Chapters */}
              {voiceDrafts.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold" style={{ color: t.accent }}>
                    口述新章节（纯原文 → 灵笔一键 AI 校对）
                  </div>
                  {voiceDrafts.map((draft) => (
                    <div
                      key={draft.id}
                      className="p-3 rounded-2xl border flex items-center justify-between gap-2"
                      style={{ backgroundColor: t.bg, borderColor: t.border }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-xs truncate flex items-center gap-1.5">
                          <Mic className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>
                            《{draft.bookName}》· {draft.chapterTitle}
                          </span>
                        </div>
                        <div className="text-[10.5px] mt-0.5" style={{ color: t.muted }}>
                          {draft.paragraphs.length} 段纯原文 ·{' '}
                          {draft.syncedAt ? '已传过' : '待传灵笔'}
                        </div>
                      </div>
                      <button
                        onClick={() => handlePushRawDraft(draft)}
                        disabled={busyKey !== null}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 flex items-center gap-1 disabled:opacity-50"
                        style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
                      >
                        {busyKey === `draft-${draft.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ArrowUpFromLine className="w-3 h-3" />
                        )}
                        <span>传原文</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* 2. Creator Book Review Annotations */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold" style={{ color: t.muted }}>
                  灵笔书本看稿批注回传
                </div>
                {creatorBooks.length === 0 ? (
                  <p className="text-center py-6 text-xs" style={{ color: t.muted }}>
                    创作空间暂无灵笔书本，请先从灵笔拉取
                  </p>
                ) : (
                  creatorBooks.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3 rounded-2xl border flex items-center justify-between gap-2"
                      style={{ backgroundColor: t.bg, borderColor: t.border }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm truncate">{doc.title}</div>
                        <div className="text-[11px] mt-0.5" style={{ color: t.muted }}>
                          阅读进度 {doc.progress}%
                        </div>
                      </div>
                      <button
                        onClick={() => handlePushNotes(doc)}
                        disabled={busyKey !== null}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
                        style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
                      >
                        {busyKey === `notes-${doc.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ArrowUpFromLine className="w-3 h-3" />
                        )}
                        <span>回传批注</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>

        {/* Status Message */}
        {msg && (
          <div className="px-5 pb-4 shrink-0">
            <div
              className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                msg.type === 'ok'
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                  : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
              }`}
            >
              {msg.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{msg.text}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
