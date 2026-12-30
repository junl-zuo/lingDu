import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileUp,
  Globe,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';
import type { BookDocument, DocFormat } from '../types/reader';
import {
  fetchWifiInfo,
  importFromUrl,
  importLocalFiles,
  pullWifiFiles,
  type WifiServerInfo,
} from '../utils/importService';
import { addDocumentFromBlob } from '../db/database';
import {
  crawlNovelChaptersToTxt,
  inspectRemoteUrl,
  type CatalogChapterLink,
} from '../utils/webNovelScraper';

interface ImportModalProps {
  open: boolean;
  initialTab?: 'local' | 'wechat' | 'url' | 'wifi';
  onClose: () => void;
  onImported: (docs: BookDocument[]) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialTab = 'local',
  onClose,
  onImported,
}) => {
  const [tab, setTab] = useState<'local' | 'wechat' | 'url' | 'wifi'>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // URL & Web Novel Crawler state
  const [urlInput, setUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [formatOverride, setFormatOverride] = useState<'' | DocFormat>('');
  const [catalogChapters, setCatalogChapters] = useState<CatalogChapterLink[]>([]);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(50);
  const [crawlProgress, setCrawlProgress] = useState<{
    done: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Wi-Fi state
  const [wifiBaseUrl, setWifiBaseUrl] = useState('');
  const [wifiInfo, setWifiInfo] = useState<WifiServerInfo | null>(null);
  const [wifiError, setWifiError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setSuccessMsg(null);
      setCatalogChapters([]);
      setCrawlProgress(null);
    } else {
      abortRef.current?.abort();
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'wifi') return;
    let active = true;
    const poll = async () => {
      try {
        const info = await fetchWifiInfo(wifiBaseUrl.trim().replace(/\/$/, ''));
        if (!active) return;
        setWifiInfo(info);
        setWifiError(null);
      } catch {
        if (!active) return;
        setWifiInfo(null);
        setWifiError('尚未检测到局域网传书服务。请在电脑端运行 pnpm wifi-server 后重试，或填写服务地址。');
      }
    };
    poll();
    const timer = setInterval(poll, 3500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, tab, wifiBaseUrl]);

  if (!open) return null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const docs = await importLocalFiles(files);
      onImported(docs);
      setSuccessMsg(`成功导入 ${docs.length} 个文档`);
      setTimeout(() => onClose(), 650);
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    setCatalogChapters([]);
    try {
      // If user explicitly forced a non-txt document format, download directly as file
      if (formatOverride && formatOverride !== 'txt') {
        const doc = await importFromUrl(urlInput, customTitle || undefined, formatOverride);
        onImported([doc]);
        setSuccessMsg(`已导入《${doc.title}》`);
        setUrlInput('');
        setCustomTitle('');
        setTimeout(() => onClose(), 700);
        return;
      }

      const inspected = await inspectRemoteUrl(urlInput);

      if (inspected.kind === 'file') {
        const doc = await importFromUrl(
          urlInput,
          customTitle || undefined,
          formatOverride || undefined
        );
        onImported([doc]);
        setSuccessMsg(`已从直链导入《${doc.title}》`);
        setUrlInput('');
        setCustomTitle('');
        setTimeout(() => onClose(), 700);
        return;
      }

      if (inspected.kind === 'article') {
        const finalTitle = customTitle.trim() || inspected.title || '网页正文';
        const txtContent = `${finalTitle}\n\n${inspected.articleText || ''}`;
        const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
        const doc = await addDocumentFromBlob({
          fileName: `${finalTitle}.txt`,
          blob,
          source: 'url',
          sourceUrl: urlInput.trim(),
          formatOverride: 'txt',
        });
        onImported([doc]);
        setSuccessMsg(`已智能提取网页正文并保存为本地文本《${doc.title}.txt》`);
        setUrlInput('');
        setCustomTitle('');
        setTimeout(() => onClose(), 800);
        return;
      }

      // Catalog page detected! Let user confirm range & crawl into clean local .txt
      setCatalogChapters(inspected.chapters);
      if (!customTitle.trim() && inspected.title) {
        setCustomTitle(inspected.title);
      }
      setRangeStart(1);
      setRangeEnd(Math.min(50, inspected.chapters.length));
      setSuccessMsg(`识别到小说目录《${inspected.title}》，共 ${inspected.chapters.length} 章，请确认范围后开始抓取`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '链接解析失败');
    } finally {
      setBusy(false);
    }
  };

  const handleStartCrawl = async () => {
    if (catalogChapters.length === 0) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;

    const startIdx = Math.max(0, rangeStart - 1);
    const endIdx = Math.min(catalogChapters.length - 1, Math.max(startIdx, rangeEnd - 1));
    const bookTitle = customTitle.trim() || '网络小说';

    try {
      const { txt, fetchedCount } = await crawlNovelChaptersToTxt({
        bookTitle,
        chapters: catalogChapters,
        startIndex: startIdx,
        endIndex: endIdx,
        signal: controller.signal,
        onProgress: (done, total, currentTitle) => {
          setCrawlProgress({ done, total, currentTitle });
        },
      });

      if (!txt.trim()) {
        throw new Error('未抓取到有效正文内容（目标站点可能需要登录或存在反爬限制）');
      }

      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const doc = await addDocumentFromBlob({
        fileName: `${bookTitle}.txt`,
        blob,
        source: 'url',
        sourceUrl: urlInput.trim(),
        formatOverride: 'txt',
      });
      onImported([doc]);
      setCatalogChapters([]);
      setCrawlProgress(null);
      setUrlInput('');
      setCustomTitle('');
      setSuccessMsg(`抓取完成！已将 ${fetchedCount} 章保存为本地文本《${doc.title}.txt》（可随时导出 .txt）`);
      setTimeout(() => onClose(), 900);
    } catch (e) {
      setError(e instanceof Error ? e.message : '抓取失败');
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handlePullWifi = async () => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const docs = await pullWifiFiles(wifiBaseUrl.trim().replace(/\/$/, ''));
      if (docs.length === 0) {
        setSuccessMsg('当前没有待接收的新文档');
      } else {
        onImported(docs);
        setSuccessMsg(`成功通过 Wi-Fi 接收 ${docs.length} 个文档`);
      }
      const info = await fetchWifiInfo(wifiBaseUrl.trim().replace(/\/$/, ''));
      setWifiInfo(info);
    } catch (e) {
      setError(e instanceof Error ? e.message : '接收失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden safe-bottom">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-bold tracking-tight">导入文档到书架</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1.5 bg-slate-100/80 dark:bg-slate-800/60 mx-5 mt-4 rounded-xl">
          {[
            { id: 'local' as const, label: '本地', icon: FileUp },
            { id: 'wechat' as const, label: '微信导入', icon: MessageCircle },
            { id: 'url' as const, label: '链接', icon: Link2 },
            { id: 'wifi' as const, label: 'Wi-Fi', icon: Wifi },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 text-sm font-medium rounded-lg transition-all ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5">
          {tab === 'local' && (
            <div>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFiles(e.dataTransfer.files);
                }}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-2xl p-8 text-center cursor-pointer transition-colors bg-slate-50/70 dark:bg-slate-800/40"
              >
                <FileUp className="w-10 h-10 mx-auto text-blue-500 mb-3" />
                <p className="font-semibold text-base mb-1">点击选择或拖拽文件到此处</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  支持 EPUB、TXT、Markdown、PDF、Word (.docx)、PPT (.pptx)、Excel (.xlsx/.csv)、网页 (.html)、字幕/配置文本及 ZIP 压缩包自动解压导入
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".epub,.txt,.md,.markdown,.pdf,.docx,.pptx,.xlsx,.xls,.csv,.html,.htm,.zip,.srt,.vtt,.json,.xml,.yaml,.yml,.vsbook.json,application/epub+zip,text/plain,text/markdown,text/html,application/pdf,application/json,application/zip"
                  onChange={(e) => handleFiles(e.target.files)}
                  className="hidden"
                />
              </div>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                所有文件均离线保存在本机 IndexedDB 存储中，手机/平板断网也可随时流畅阅读。
              </p>
            </div>
          )}

          {tab === 'wechat' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2.5 text-xs leading-relaxed">
                <div className="font-bold text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4" />
                  <span>从微信一键导入文档到灵读</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1.5 text-slate-700 dark:text-slate-300">
                  <li>
                    在微信聊天中点击任意文档（TXT / Markdown / PDF / Word / Excel / 灵笔书包）。
                  </li>
                  <li>
                    点击右上角 <strong>「…」</strong> → 选择 <strong>「用其他应用打开」</strong>（或长按文件选 <strong>「转发/分享到其他应用」</strong>）。
                  </li>
                  <li>
                    在应用列表中选择 <strong>「灵读」</strong>，文档将自动导入书架并立即打开阅读。
                  </li>
                </ol>
              </div>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <FileUp className="w-4 h-4" />
                <span>或从系统「微信下载目录」直接选取文件</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.md,.markdown,.pdf,.docx,.xlsx,.xls,.csv,.json,.vsbook.json"
                onChange={(e) => handleFiles(e.target.files)}
                className="hidden"
              />
            </div>
          )}

          {tab === 'url' && (
            <div className="space-y-3.5">
              <form onSubmit={handleUrlImport} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    小说网页 / 目录链接 或 文件直链 URL
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => {
                        setUrlInput(e.target.value);
                        setCatalogChapters([]);
                      }}
                      placeholder="粘贴小说目录页、章节阅读页或 .txt/.epub/.pdf 直链"
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      保存书名（可选）
                    </label>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="留空则自动识别网页/书名"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      指定格式（可选）
                    </label>
                    <select
                      value={formatOverride}
                      onChange={(e) => setFormatOverride(e.target.value as '' | DocFormat)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    >
                      <option value="">智能识别（网页/目录/直链）</option>
                      <option value="txt">TXT 文本</option>
                      <option value="epub">EPUB 电子书</option>
                      <option value="md">Markdown</option>
                      <option value="pdf">PDF 文档</option>
                      <option value="docx">Word (.docx)</option>
                      <option value="xlsx">Excel / CSV</option>
                    </select>
                  </div>
                </div>

                {catalogChapters.length === 0 && (
                  <button
                    type="submit"
                    disabled={busy || !urlInput.trim()}
                    className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>智能解析并保存为本地文本</span>
                  </button>
                )}
              </form>

              {/* Catalog Batch Crawler Panel */}
              {catalogChapters.length > 0 && (
                <div className="rounded-2xl border border-violet-200 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-violet-700 dark:text-violet-300">
                      已识别 {catalogChapters.length} 个章节
                    </span>
                    <span className="text-[11px] opacity-70 truncate max-w-[180px]">
                      首章：{catalogChapters[0]?.title}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] opacity-70 mb-1">起始章节</label>
                      <input
                        type="number"
                        min={1}
                        max={catalogChapters.length}
                        value={rangeStart}
                        onChange={(e) => setRangeStart(Math.max(1, Number(e.target.value)))}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] opacity-70 mb-1">结束章节</label>
                      <input
                        type="number"
                        min={rangeStart}
                        max={catalogChapters.length}
                        value={rangeEnd}
                        onChange={(e) =>
                          setRangeEnd(Math.min(catalogChapters.length, Math.max(rangeStart, Number(e.target.value))))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                  </div>

                  {crawlProgress && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate max-w-[75%]">
                          正在抓取：{crawlProgress.currentTitle}
                        </span>
                        <span className="font-mono font-semibold">
                          {crawlProgress.done} / {crawlProgress.total}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-violet-600 transition-all"
                          style={{
                            width: `${Math.round((crawlProgress.done / Math.max(1, crawlProgress.total)) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleStartCrawl}
                      disabled={busy}
                      className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>抓取并存为本地 .txt</span>
                    </button>
                    {busy && (
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="px-3 py-2.5 rounded-xl border border-rose-300 text-rose-600 text-xs font-semibold"
                      >
                        停止并保存
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'wifi' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  局域网传书服务地址（本机调试可留空）
                </label>
                <input
                  type="text"
                  value={wifiBaseUrl}
                  onChange={(e) => setWifiBaseUrl(e.target.value)}
                  placeholder="例如 http://192.168.1.100:4321（留空使用当前代理）"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {wifiInfo ? (
                <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      传书服务已在线
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 font-medium">
                      待接收：{wifiInfo.pendingCount} 个文件
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    在同一 Wi-Fi 下，用电脑浏览器打开以下地址即可拖拽上传文档：
                  </p>
                  <div className="space-y-1">
                    {wifiInfo.urls.map((u) => (
                      <div
                        key={u}
                        className="font-mono text-xs bg-white dark:bg-slate-900 px-3 py-2 rounded-lg border border-emerald-200/80 dark:border-emerald-800 select-all"
                      >
                        {u}
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={handlePullWifi}
                    disabled={busy}
                    className="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>立即拉取已上传的文档 ({wifiInfo.pendingCount})</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {wifiError || '正在检测局域网传书服务...'}
                  </p>
                  <p>
                    在项目根目录执行 <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700">pnpm wifi-server</code> 启动局域网传书服务（默认端口 4321）。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Feedback messages */}
          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
