import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpFromLine,
  BookOpen,
  Check,
  ChevronRight,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { db } from '../db/database';
import { generateId } from '../utils/id';
import { speakChunk, stopSpeaking } from '../utils/ttsService';
import {
  loadLingBiSyncConfig,
  syncCreatorChaptersToLingBi,
  type CreatorBibleUpdatesPayload,
  type CreatorChapterSyncPayload,
} from '../utils/lingBiSyncService';
import {
  THEME_STYLES,
  type BookDocument,
  type ReaderSettings,
} from '../types/reader';

interface LingBiVolume {
  id: string;
  name: string;
  createdAt?: number;
}

interface LingBiCharacter {
  id: string;
  name: string;
  role?: 'protagonist' | 'major' | 'supporting';
  relationToProtagonist?: string;
  traits?: string;
  notes?: string;
  lingduPendingSync?: boolean;
}

interface LingBiWorldEntry {
  id: string;
  name: string;
  category?: 'place' | 'faction' | 'item' | 'system';
  description?: string;
  lingduPendingSync?: boolean;
}

interface LingBiForeshadow {
  id: string;
  text: string;
  resolved?: boolean;
  lingduPendingSync?: boolean;
}

interface LingBiStoryBible {
  glossary?: string;
  outline?: string;
  characters?: LingBiCharacter[];
  worldEntries?: LingBiWorldEntry[];
  foreshadows?: LingBiForeshadow[];
}

interface LingBiRawSegment {
  id: string;
  text: string;
  createdAt: number;
  synced?: boolean;
  /** Optional recorded voice audio Data URL (dual audio + text!) */
  audioDataUrl?: string;
  audioMimeType?: string;
}

interface LingBiSession {
  id: string;
  bookId?: string;
  volumeId?: string;
  title: string;
  createdAt?: number;
  updatedAt?: number;
  order?: number;
  chapterStatus?: 'draft' | 'revising' | 'final';
  fullText?: string;
  segments?: Array<{ rawText?: string; polishedText?: string }>;
  /** LingDu creator metadata */
  lingduCreated?: boolean;
  lingduRawSegments?: LingBiRawSegment[];
}

interface LingBiBackupBundle {
  format: 'voicescribe-book-backup-v1';
  exportedAt?: number;
  book: {
    id: string;
    name: string;
    volumes?: LingBiVolume[];
    storyBible?: LingBiStoryBible;
  };
  sessions: LingBiSession[];
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface LingBiCreatorWorkspaceProps {
  doc: BookDocument;
  settings: ReaderSettings;
  onBack: () => void;
  onDocUpdated: () => void;
  onOpenSyncConfig: () => void;
}

const STATUS_LABEL: Record<'draft' | 'revising' | 'final', { label: string; cls: string }> = {
  draft: { label: '草稿', cls: 'bg-slate-500/15 text-slate-500' },
  revising: { label: '修改中', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300' },
  final: { label: '定稿', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' },
};

const ROLE_LABEL: Record<string, string> = {
  protagonist: '主角',
  major: '重要配角',
  supporting: '配角',
};

const WORLD_CAT_LABEL: Record<string, string> = {
  place: '地点',
  faction: '势力',
  item: '物品',
  system: '体系',
};

function getSessionBaseParagraphs(s: LingBiSession): string[] {
  const text =
    typeof s.fullText === 'string' && s.fullText.trim()
      ? s.fullText.trim()
      : Array.isArray(s.segments) && s.segments.length > 0
      ? s.segments
          .map((seg) => (seg.polishedText || seg.rawText || '').trim())
          .filter(Boolean)
          .join('\n\n')
      : '';
  return text ? text.split(/\n+/).map((p) => p.trim()).filter(Boolean) : [];
}

export const LingBiCreatorWorkspace: React.FC<LingBiCreatorWorkspaceProps> = ({
  doc,
  settings,
  onBack,
  onDocUpdated,
  onOpenSyncConfig,
}) => {
  const [bundle, setBundle] = useState<LingBiBackupBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Always opens directly to TOC ('toc')! Click a chapter -> 'editor'; click Bible -> 'bible' */
  const [view, setView] = useState<'toc' | 'editor' | 'bible'>('toc');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // New chapter modal
  const [newChapOpen, setNewChapOpen] = useState(false);
  const [newChapTitle, setNewChapTitle] = useState('');
  const [newChapVolId, setNewChapVolId] = useState('');

  // StoryBible quick-add modal (replaces native window.prompt chain)
  const [bibleAddKind, setBibleAddKind] = useState<'character' | 'world' | 'foreshadow' | null>(null);
  const [bibleField1, setBibleField1] = useState('');
  const [bibleField2, setBibleField2] = useState('');
  const [bibleField3, setBibleField3] = useState('');
  const [bookSearch, setBookSearch] = useState('');

  // Bottom voice dictation + dual audio recorder & floating StoryBible sheet + Draft TTS
  const [draftInput, setDraftInput] = useState('');
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [editorBibleOpen, setEditorBibleOpen] = useState(false);
  const [ttsReading, setTtsReading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechTextAccumRef = useRef<string>('');
  const ttsRunIdRef = useRef(0);
  const editorBottomRef = useRef<HTMLDivElement>(null);

  const t = THEME_STYLES[settings.theme];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    doc.data
      .text()
      .then((raw) => {
        if (!active) return;
        const parsed = JSON.parse(raw) as LingBiBackupBundle;
        if (parsed.format !== 'voicescribe-book-backup-v1' || !parsed.book || !Array.isArray(parsed.sessions)) {
          throw new Error('不是有效的灵笔书包文件');
        }
        setBundle(parsed);
        setNewChapVolId(parsed.book.volumes?.[parsed.book.volumes.length - 1]?.id || '');
        setLoading(false);
      })
      .catch((e) => {
        if (active) {
          setError(e instanceof Error ? e.message : '解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
      ttsRunIdRef.current++;
      stopSpeaking();
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, [doc.id]);

  // Persist bundle changes back into IndexedDB
  const persistBundle = useCallback(
    async (next: LingBiBackupBundle) => {
      setBundle(next);
      const blob = new Blob([JSON.stringify(next, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      await db.documents.update(doc.id, {
        data: blob,
        size: blob.size,
        lastOpenedAt: Date.now(),
      });
      onDocUpdated();
    },
    [doc.id, onDocUpdated]
  );

  // Stop voice recognition & TTS when leaving editor
  useEffect(() => {
    if (view !== 'editor') {
      if (listening) {
        recognitionRef.current?.stop();
        setListening(false);
        setInterimText('');
      }
      if (ttsReading) {
        ttsRunIdRef.current++;
        stopSpeaking();
        setTtsReading(false);
      }
    }
  }, [view, listening, ttsReading]);

  const activeSession = useMemo(
    () => bundle?.sessions.find((s) => s.id === activeSessionId) || null,
    [bundle, activeSessionId]
  );

  const pendingSyncChapters = useMemo(() => {
    if (!bundle) return [];
    return bundle.sessions.filter((s) =>
      (s.lingduRawSegments || []).some((seg) => !seg.synced && (seg.text.trim() || seg.audioDataUrl))
    );
  }, [bundle]);

  const groupedVolumes = useMemo(() => {
    if (!bundle) return [];
    const volumes = bundle.book.volumes || [];
    const sortSessions = (list: LingBiSession[]) =>
      [...list].sort((a, b) => {
        const ao = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
        const bo = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
        if (ao !== bo) return ao - bo;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });

    const groups: Array<{ id: string; name: string; sessions: LingBiSession[] }> = [];
    const used = new Set<string>();

    for (const v of volumes) {
      const list = sortSessions(bundle.sessions.filter((s) => s.volumeId === v.id));
      list.forEach((s) => used.add(s.id));
      groups.push({ id: v.id, name: v.name, sessions: list });
    }

    const ungrouped = sortSessions(bundle.sessions.filter((s) => !used.has(s.id)));
    if (ungrouped.length > 0 || groups.length === 0) {
      groups.push({
        id: '__ungrouped__',
        name: groups.length > 0 ? '未分卷章节' : '全部章节',
        sessions: ungrouped,
      });
    }
    return groups;
  }, [bundle]);

  // Append a raw voice/typed paragraph (with optional audio attachment) into the active chapter
  const appendRawParagraph = useCallback(
    (text: string, audio?: { dataUrl: string; mimeType: string }) => {
      const cleaned = text.trim();
      if ((!cleaned && !audio) || !bundle || !activeSessionId) return;

      const now = Date.now();
      let added: LingBiRawSegment[];

      if (audio) {
        // Dual mode: keep transcribed text + audio clip together in one segment
        added = [
          {
            id: generateId(),
            text: cleaned,
            createdAt: now,
            synced: false,
            audioDataUrl: audio.dataUrl,
            audioMimeType: audio.mimeType,
          },
        ];
      } else {
        const lines = cleaned
          .replace(/\r\n/g, '\n')
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) return;
        added = lines.map((line, i) => ({
          id: generateId(),
          text: line,
          createdAt: now + i,
          synced: false,
        }));
      }

      const nextBundle: LingBiBackupBundle = {
        ...bundle,
        sessions: bundle.sessions.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                updatedAt: now,
                lingduRawSegments: [...(s.lingduRawSegments || []), ...added],
              }
            : s
        ),
      };
      persistBundle(nextBundle);
      setTimeout(() => editorBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    },
    [bundle, activeSessionId, persistBundle]
  );

  const handleDeleteSegmentAudio = (segId: string) => {
    if (!bundle || !activeSessionId) return;
    const nextBundle: LingBiBackupBundle = {
      ...bundle,
      sessions: bundle.sessions.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              updatedAt: Date.now(),
              lingduRawSegments: (s.lingduRawSegments || []).map((seg) =>
                seg.id === segId
                  ? { ...seg, audioDataUrl: undefined, audioMimeType: undefined }
                  : seg
              ),
            }
          : s
      ),
    };
    persistBundle(nextBundle);
    showToast('已删除该条录音（文字保留）');
  };

  const handleUpdateRawSegment = (segId: string, newText: string) => {
    if (!bundle || !activeSessionId) return;
    const nextBundle: LingBiBackupBundle = {
      ...bundle,
      sessions: bundle.sessions.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              updatedAt: Date.now(),
              lingduRawSegments: (s.lingduRawSegments || []).map((seg) =>
                seg.id === segId ? { ...seg, text: newText, synced: false } : seg
              ),
            }
          : s
      ),
    };
    persistBundle(nextBundle);
  };

  const handleDeleteRawSegment = (segId: string) => {
    if (!bundle || !activeSessionId) return;
    const nextBundle: LingBiBackupBundle = {
      ...bundle,
      sessions: bundle.sessions.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              updatedAt: Date.now(),
              lingduRawSegments: (s.lingduRawSegments || []).filter((seg) => seg.id !== segId),
            }
          : s
      ),
    };
    persistBundle(nextBundle);
  };

  const handleCreateChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    const nextOrder = bundle.sessions.length + 1;
    const title = newChapTitle.trim() || `第${nextOrder}章 新章节`;
    const now = Date.now();
    const newSession: LingBiSession = {
      id: `ld_chap_${generateId().slice(0, 8)}`,
      bookId: bundle.book.id,
      volumeId: newChapVolId || undefined,
      title,
      createdAt: now,
      updatedAt: now,
      order: nextOrder,
      chapterStatus: 'draft',
      fullText: '',
      segments: [],
      lingduCreated: true,
      lingduRawSegments: [],
    };
    const nextBundle: LingBiBackupBundle = {
      ...bundle,
      sessions: [...bundle.sessions, newSession],
    };
    persistBundle(nextBundle);
    setNewChapTitle('');
    setNewChapOpen(false);
    setActiveSessionId(newSession.id);
    setView('editor');
  };

  const stopDualRecording = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      // No active MediaRecorder; flush any accumulated text directly
      const txt = speechTextAccumRef.current.trim();
      speechTextAccumRef.current = '';
      if (txt) appendRawParagraph(txt);
    }
    mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    mediaStreamRef.current = null;
    setListening(false);
    setInterimText('');
  }, [appendRawParagraph]);

  const handleToggleVoice = async () => {
    if (listening) {
      stopDualRecording();
      return;
    }

    speechTextAccumRef.current = '';
    audioChunksRef.current = [];

    // 1. Start real audio MediaRecorder (for dual audio + text!)
    let startedRecorder = false;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          const finalText = speechTextAccumRef.current.trim();
          speechTextAccumRef.current = '';

          if (chunks.length > 0) {
            const audioBlob = new Blob(chunks, { type: mime });
            const reader = new FileReader();
            reader.onloadend = () => {
              const dataUrl = String(reader.result || '');
              appendRawParagraph(finalText, dataUrl ? { dataUrl, mimeType: mime } : undefined);
            };
            reader.readAsDataURL(audioBlob);
          } else if (finalText) {
            appendRawParagraph(finalText);
          }
          mediaRecorderRef.current = null;
        };
        recorder.start(500);
        mediaRecorderRef.current = recorder;
        startedRecorder = true;
      } catch {
        // mic permission denied or unavailable; still try SpeechRecognition below
      }
    }

    // 2. Simultaneously start real-time SpeechRecognition (speech-to-text!)
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    let startedSpeech = false;
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (ev) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          const transcript = res[0]?.transcript || '';
          if (res.isFinal) finalChunk += transcript;
          else interimChunk += transcript;
        }
        setInterimText(interimChunk);
        if (finalChunk.trim()) {
          speechTextAccumRef.current = speechTextAccumRef.current
            ? `${speechTextAccumRef.current} ${finalChunk.trim()}`
            : finalChunk.trim();
        }
      };

      rec.onerror = () => {
        // keep audio recorder running if active
      };

      rec.onend = () => {
        if (!startedRecorder) {
          const txt = speechTextAccumRef.current.trim();
          speechTextAccumRef.current = '';
          if (txt) appendRawParagraph(txt);
          setListening(false);
          setInterimText('');
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        startedSpeech = true;
      } catch {
        // ignore
      }
    }

    if (!startedRecorder && !startedSpeech) {
      showToast('未能开启麦克风，请检查权限或使用手机输入法语音键盘录入');
      return;
    }

    setListening(true);
  };

  const pendingBibleUpdates = useMemo<CreatorBibleUpdatesPayload | undefined>(() => {
    const b = bundle?.book.storyBible;
    if (!b) return undefined;
    const chars = (b.characters || []).filter((c) => c.lingduPendingSync);
    const wes = (b.worldEntries || []).filter((w) => w.lingduPendingSync);
    const fss = (b.foreshadows || []).filter((f) => f.lingduPendingSync);
    if (chars.length === 0 && wes.length === 0 && fss.length === 0) return undefined;
    return {
      characters: chars.map(({ lingduPendingSync: _x, ...c }) => c),
      worldEntries: wes.map(({ lingduPendingSync: _x, ...w }) => w),
      foreshadows: fss.map(({ lingduPendingSync: _x, ...f }) => f),
    };
  }, [bundle]);

  const handleToggleDraftTts = async () => {
    if (ttsReading) {
      ttsRunIdRef.current++;
      await stopSpeaking();
      setTtsReading(false);
      return;
    }
    if (!activeSession) return;
    const baseParas = getSessionBaseParagraphs(activeSession);
    const rawParas = (activeSession.lingduRawSegments || [])
      .map((s) => s.text.trim())
      .filter(Boolean);
    const all = [...baseParas, ...rawParas];
    if (all.length === 0) {
      showToast('本章暂无可朗读的文字内容');
      return;
    }
    const runId = ++ttsRunIdRef.current;
    setTtsReading(true);
    for (const para of all) {
      if (ttsRunIdRef.current !== runId) return;
      try {
        await speakChunk(para, 1.0, settings.ttsVoiceName);
      } catch {
        break;
      }
    }
    if (ttsRunIdRef.current === runId) {
      setTtsReading(false);
    }
  };

  const handleAddBibleItem = (kind: 'character' | 'world' | 'foreshadow') => {
    setBibleField1('');
    setBibleField2('');
    setBibleField3('');
    setBibleAddKind(kind);
  };

  const handleConfirmAddBibleItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !bibleAddKind) return;
    const primary = bibleField1.trim();
    if (!primary) return;

    const cur = bundle.book.storyBible || {
      glossary: '',
      outline: '',
      characters: [],
      worldEntries: [],
      foreshadows: [],
    };
    if (bibleAddKind === 'character') {
      const nextChar: LingBiCharacter = {
        id: `ld_ch_${generateId().slice(0, 8)}`,
        name: primary,
        role: 'supporting',
        relationToProtagonist: bibleField2.trim(),
        notes: bibleField3.trim(),
        lingduPendingSync: true,
      };
      persistBundle({
        ...bundle,
        book: {
          ...bundle.book,
          storyBible: { ...cur, characters: [...(cur.characters || []), nextChar] },
        },
      });
      showToast(`已新增角色「${primary}」（回传时将同步至灵笔设定集）`);
    } else if (bibleAddKind === 'world') {
      const nextWe: LingBiWorldEntry = {
        id: `ld_we_${generateId().slice(0, 8)}`,
        name: primary,
        category: 'place',
        description: bibleField2.trim(),
        lingduPendingSync: true,
      };
      persistBundle({
        ...bundle,
        book: {
          ...bundle.book,
          storyBible: { ...cur, worldEntries: [...(cur.worldEntries || []), nextWe] },
        },
      });
      showToast(`已新增词条「${primary}」（回传时将同步至灵笔）`);
    } else {
      const nextFs: LingBiForeshadow = {
        id: `ld_fs_${generateId().slice(0, 8)}`,
        text: primary,
        resolved: false,
        lingduPendingSync: true,
      };
      persistBundle({
        ...bundle,
        book: {
          ...bundle.book,
          storyBible: { ...cur, foreshadows: [nextFs, ...(cur.foreshadows || [])] },
        },
      });
      showToast('已记录新伏笔（回传时将同步至灵笔伏笔清单）');
    }
    setBibleAddKind(null);
  };

  const handleSyncToLingBi = async (onlySessionId?: string) => {
    if (!bundle) return;
    const targets = onlySessionId
      ? bundle.sessions.filter((s) => s.id === onlySessionId)
      : pendingSyncChapters;

    const payloads: CreatorChapterSyncPayload[] = targets
      .map((s) => {
        const unsynced = (s.lingduRawSegments || [])
          .filter((seg) => !seg.synced && (seg.text.trim() || seg.audioDataUrl))
          .map((seg) => {
            let audioBase64: string | undefined;
            if (seg.audioDataUrl) {
              const comma = seg.audioDataUrl.indexOf(',');
              audioBase64 = comma >= 0 ? seg.audioDataUrl.slice(comma + 1) : seg.audioDataUrl;
            }
            return {
              id: seg.id,
              text: seg.text.trim(),
              audioBase64,
              audioMimeType: seg.audioMimeType,
            };
          });
        return {
          sessionId: s.id, // Always pass stable chapter ID (for both created & continued chapters!)
          volumeId: s.volumeId,
          title: s.title,
          mode: (s.lingduCreated ? 'created' : 'continued') as 'created' | 'continued',
          rawSegments: unsynced,
        };
      })
      .filter((p) => p.rawSegments.length > 0);

    const biblePayload = onlySessionId ? undefined : pendingBibleUpdates;

    if (payloads.length === 0 && !biblePayload) {
      showToast('当前没有待回传的灵读新建/续写原文或新增设定');
      return;
    }

    const cfg = loadLingBiSyncConfig();
    if (!cfg.pin.trim()) {
      showToast('请先配置电脑端灵笔地址与 4 位配对码');
      onOpenSyncConfig();
      return;
    }

    setSyncing(true);
    try {
      const res = await syncCreatorChaptersToLingBi(cfg, {
        bookId: bundle.book.id,
        bookName: bundle.book.name,
        chapters: payloads,
        bibleUpdates: biblePayload,
      });

      const syncedIds = new Set(targets.map((s) => s.id));
      const curBible = bundle.book.storyBible;
      const nextBundle: LingBiBackupBundle = {
        ...bundle,
        book: {
          ...bundle.book,
          storyBible: curBible
            ? {
                ...curBible,
                characters: (curBible.characters || []).map((c) => ({
                  ...c,
                  lingduPendingSync: false,
                })),
                worldEntries: (curBible.worldEntries || []).map((w) => ({
                  ...w,
                  lingduPendingSync: false,
                })),
                foreshadows: (curBible.foreshadows || []).map((f) => ({
                  ...f,
                  lingduPendingSync: false,
                })),
              }
            : curBible,
        },
        sessions: bundle.sessions.map((s) =>
          syncedIds.has(s.id)
            ? {
                ...s,
                // Automatically purge phone audio on synced segments to free mobile memory (PC keeps it!)
                lingduRawSegments: (s.lingduRawSegments || []).map((seg) => ({
                  ...seg,
                  synced: true,
                  audioDataUrl: undefined,
                  audioMimeType: undefined,
                })),
              }
            : s
        ),
      };
      await persistBundle(nextBundle);
      showToast(
        `回传成功：${res.totalSegments} 段原文${
          res.savedAudioCount ? ` + ${res.savedAudioCount} 条录音（手机端已自动清理释放空间）` : ''
        }${res.addedBibleCount ? ` + ${res.addedBibleCount} 条设定` : ''}`
      );
    } catch (e) {
      showToast(e instanceof Error ? `回传失败：${e.message}` : '回传失败');
    } finally {
      setSyncing(false);
    }
  };

  const bookSearchMatches = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q || !bundle) return [];
    const results: Array<{ sessionId: string; title: string; snippet: string }> = [];
    for (const s of bundle.sessions) {
      const pcText =
        typeof s.fullText === 'string' && s.fullText.trim()
          ? s.fullText
          : (s.segments || []).map((seg) => seg.polishedText || seg.rawText || '').join('\n');
      const mobileText = (s.lingduRawSegments || []).map((seg) => seg.text || '').join('\n');
      const combined = `${s.title}\n${pcText}\n${mobileText}`;
      const idx = combined.toLowerCase().indexOf(q);
      if (idx !== -1) {
        const start = Math.max(0, idx - 22);
        const end = Math.min(combined.length, idx + q.length + 46);
        results.push({
          sessionId: s.id,
          title: s.title,
          snippet: combined.slice(start, end).replace(/\n+/g, ' '),
        });
      }
      if (results.length >= 40) break;
    }
    return results;
  }, [bookSearch, bundle]);

  if (loading) {
    return (
      <div
        className="h-full flex items-center justify-center text-sm"
        style={{ backgroundColor: t.bg, color: t.muted }}
      >
        正在打开灵笔创作目录...
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div
        className="h-full flex flex-col items-center justify-center p-6 gap-3 text-sm text-rose-500"
        style={{ backgroundColor: t.bg }}
      >
        <span>{error || '无法读取灵笔书包'}</span>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-xl border text-xs"
          style={{ borderColor: t.border, color: t.text }}
        >
          返回书架
        </button>
      </div>
    );
  }

  const bible = bundle.book.storyBible;

  // Today's written/dictated word count + total book word count
  const { todayWords, totalBookWords } = (() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();
    let todayCount = 0;
    let totalCount = 0;
    for (const s of bundle.sessions) {
      const pcText =
        typeof s.fullText === 'string' && s.fullText.trim()
          ? s.fullText
          : (s.segments || []).map((seg) => seg.polishedText || seg.rawText || '').join('');
      totalCount += pcText.replace(/\s+/g, '').length;
      for (const seg of s.lingduRawSegments || []) {
        const len = (seg.text || '').replace(/\s+/g, '').length;
        totalCount += len;
        if (seg.createdAt >= todayTs) todayCount += len;
      }
    }
    return { todayWords: todayCount, totalBookWords: totalCount };
  })();

  return (
    <div
      className="h-full flex flex-col overflow-hidden transition-colors duration-200"
      style={{ backgroundColor: t.bg, color: t.text }}
    >
      {/* Top Studio Header */}
      <header
        className="safe-top px-3 sm:px-5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ backgroundColor: t.surface, borderColor: t.border }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => {
              if (view !== 'toc') {
                setView('toc');
              } else {
                onBack();
              }
            }}
            className="w-9 h-9 rounded-full hover:bg-slate-500/10 flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            title={view === 'toc' ? '返回书架' : '返回目录'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-sm sm:text-base truncate leading-tight">
              {view === 'editor' && activeSession
                ? activeSession.title
                : view === 'bible'
                ? `${bundle.book.name} · 设定集`
                : bundle.book.name}
            </h1>
            <div
              className="text-[11px] truncate whitespace-nowrap mt-0.5"
              style={{ color: t.muted }}
            >
              {view === 'editor' && activeSession ? (
                <>
                  <span style={{ color: t.accent }} className="font-medium">
                    {activeSession.lingduCreated ? '灵读新建' : '灵读续写'}
                  </span>
                  <span className="mx-1">·</span>
                  <span>原文待转写</span>
                </>
              ) : (
                <>
                  <span>创作目录 · {bundle.sessions.length} 章</span>
                  {pendingSyncChapters.length > 0 && (
                    <>
                      <span className="mx-1">·</span>
                      <span className="text-amber-500 font-medium">
                        {pendingSyncChapters.length} 章待回传
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {view === 'editor' ? (
            <>
              <button
                onClick={() => void handleToggleDraftTts()}
                className="px-2 py-1.5 rounded-xl border text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                style={{
                  borderColor: ttsReading ? t.accent : t.border,
                  color: ttsReading ? t.accent : t.text,
                }}
                title={ttsReading ? '停止听稿' : '朗读本章听稿查错'}
              >
                {ttsReading ? <Square className="w-3 h-3 fill-current" /> : <Headphones className="w-3.5 h-3.5" />}
                <span>{ttsReading ? '停听' : '听稿'}</span>
              </button>
              <button
                onClick={() => setEditorBibleOpen(true)}
                className="px-2 py-1.5 rounded-xl border text-[11.5px] font-medium flex items-center gap-1 whitespace-nowrap"
                style={{ borderColor: t.border, color: t.text }}
                title="查看角色与设定浮窗（点击角色名可插入）"
              >
                <Users className="w-3.5 h-3.5" />
                <span>设定</span>
              </button>
            </>
          ) : (
            <button
              onClick={() => setView(view === 'bible' ? 'toc' : 'bible')}
              className="px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1"
              style={{
                borderColor: view === 'bible' ? t.accent : t.border,
                color: view === 'bible' ? t.accent : t.text,
              }}
            >
              {view === 'bible' ? (
                <>
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>目录</span>
                </>
              ) : (
                <>
                  <Users className="w-3.5 h-3.5" />
                  <span>设定</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={() => handleSyncToLingBi(view === 'editor' ? activeSession?.id : undefined)}
            disabled={syncing}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition-transform disabled:opacity-50"
            style={{
              backgroundColor: t.accent,
              color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
            }}
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowUpFromLine className="w-3.5 h-3.5" />
            )}
            <span>{view === 'editor' ? '回传本章' : `回传灵笔${pendingSyncChapters.length > 0 ? `(${pendingSyncChapters.length})` : ''}`}</span>
          </button>
        </div>
      </header>

      {/* VIEW 1: Directory (TOC) First */}
      {view === 'toc' && (
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6 space-y-5 safe-bottom">
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Quick Create New Chapter Bar + Daily Writing Stats */}
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-medium flex items-center gap-2 flex-wrap">
                  <span>
                    今日已写{' '}
                    <strong className="font-mono" style={{ color: t.accent }}>
                      {todayWords.toLocaleString()}
                    </strong>{' '}
                    字
                  </span>
                  <span style={{ color: t.muted }}>·</span>
                  <span style={{ color: t.muted }}>
                    全书 {totalBookWords.toLocaleString()} 字（{bundle.sessions.length} 章）
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: t.muted }}>
                  点击任意章节直接进入语音续写，或新建章节
                </div>
              </div>
              <button
                onClick={() => {
                  setNewChapTitle(`第${bundle.sessions.length + 1}章 `);
                  setNewChapOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95 transition-transform"
                style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
              >
                <Plus className="w-4 h-4" />
                <span>新建章节</span>
              </button>
            </div>

            {/* Full-Book Body Search Bar */}
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-55"
                style={{ color: t.muted }}
              />
              <input
                type="text"
                value={bookSearch}
                onChange={(e) => setBookSearch(e.target.value)}
                placeholder="搜索全书正文关键词（人名、地名、桥段）..."
                className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border focus:outline-none"
                style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
              />
              {bookSearch && (
                <button
                  onClick={() => setBookSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-500/10"
                >
                  <X className="w-3.5 h-3.5 opacity-60" />
                </button>
              )}
            </div>

            {bookSearch.trim() ? (
              <div className="space-y-2">
                <div className="text-xs font-medium px-1" style={{ color: t.muted }}>
                  找到 {bookSearchMatches.length} 个匹配章节
                </div>
                {bookSearchMatches.length === 0 ? (
                  <div
                    className="p-6 rounded-2xl border text-center text-xs"
                    style={{ backgroundColor: t.surface, borderColor: t.border, color: t.muted }}
                  >
                    未在全书正文中找到「{bookSearch.trim()}」
                  </div>
                ) : (
                  bookSearchMatches.map((m) => (
                    <button
                      key={m.sessionId}
                      onClick={() => {
                        setActiveSessionId(m.sessionId);
                        setView('editor');
                      }}
                      className="w-full p-3.5 rounded-2xl border text-left space-y-1 hover:opacity-95 active:scale-[0.99] transition-all"
                      style={{ backgroundColor: t.surface, borderColor: t.border }}
                    >
                      <div className="text-xs font-semibold" style={{ color: t.accent }}>
                        {m.title}
                      </div>
                      <div className="text-xs line-clamp-2 opacity-80">…{m.snippet}…</div>
                    </button>
                  ))
                )}
              </div>
            ) : (
            /* Volume -> Chapter List */
            groupedVolumes.map((group) => (
              <section key={group.id} className="space-y-2">
                <div
                  className="text-xs font-bold px-1 flex items-center justify-between"
                  style={{ color: t.muted }}
                >
                  <span>{group.name}</span>
                  <span className="font-mono">{group.sessions.length} 章</span>
                </div>

                <div
                  className="rounded-2xl border overflow-hidden divide-y"
                  style={{ backgroundColor: t.surface, borderColor: t.border }}
                >
                  {group.sessions.length === 0 ? (
                    <div className="px-4 py-5 text-xs text-center" style={{ color: t.muted }}>
                      本卷暂无章节
                    </div>
                  ) : (
                    group.sessions.map((s) => {
                      const baseChars = getSessionBaseParagraphs(s).join('').length;
                      const rawSegs = s.lingduRawSegments || [];
                      const rawChars = rawSegs.reduce((sum, seg) => sum + seg.text.length, 0);
                      const unsyncedCount = rawSegs.filter((seg) => !seg.synced && seg.text.trim()).length;
                      const st = s.chapterStatus ? STATUS_LABEL[s.chapterStatus] : null;

                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            setActiveSessionId(s.id);
                            setView('editor');
                          }}
                          className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-500/5 active:bg-slate-500/10 transition-colors"
                          style={{ borderColor: t.border }}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm truncate">{s.title}</span>
                              {s.lingduCreated && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-violet-500/15 text-violet-600 dark:text-violet-300">
                                  灵读新建
                                </span>
                              )}
                              {!s.lingduCreated && rawSegs.length > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                                  灵读续写 +{rawSegs.length}段
                                </span>
                              )}
                              {unsyncedCount > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                                  待回传
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] flex items-center gap-2" style={{ color: t.muted }}>
                              {st && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] ${st.cls}`}>
                                  {st.label}
                                </span>
                              )}
                              <span>共 {(baseChars + rawChars).toLocaleString()} 字</span>
                              {rawSegs.length > 0 && unsyncedCount === 0 && (
                                <span className="text-emerald-500 flex items-center gap-0.5">
                                  <Check className="w-3 h-3" /> 已回传
                                </span>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 shrink-0 opacity-40" />
                        </button>
                      );
                    })
                  )}
                </div>
              </section>
            ))
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: Chapter Writing & Voice Continuation Studio */}
      {view === 'editor' && activeSession && (
        <>
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-8 py-6">
            <div className="max-w-3xl mx-auto space-y-5 pb-8">
              {/* Existing LingBi Text (Context for Continuation) */}
              {getSessionBaseParagraphs(activeSession).length > 0 && (
                <div className="space-y-3.5">
                  <div className="text-[11px] font-medium" style={{ color: t.muted }}>
                    灵笔已有正文（上文参考）
                  </div>
                  <div
                    className="space-y-3.5 opacity-85"
                    style={{
                      fontSize: `${settings.fontSize}px`,
                      lineHeight: settings.lineHeight,
                    }}
                  >
                    {getSessionBaseParagraphs(activeSession).map((p, idx) => (
                      <p key={idx} className="indent-[2em] text-justify">
                        {p}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Divider */}
              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1" style={{ backgroundColor: t.border }} />
                <span
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                  style={{ backgroundColor: `${t.accent}15`, color: t.accent }}
                >
                  {activeSession.lingduCreated ? '灵读新建 · 口述原文区' : '灵读续写 · 口述原文区'}
                </span>
                <div className="h-px flex-1" style={{ backgroundColor: t.border }} />
              </div>

              {/* LingDu Voice/Typed Raw Paragraphs */}
              {(activeSession.lingduRawSegments || []).length === 0 && !interimText ? (
                <div
                  className="rounded-2xl border border-dashed p-6 text-center text-xs space-y-1.5"
                  style={{ borderColor: t.border, color: t.muted }}
                >
                  <p className="font-medium" style={{ color: t.text }}>
                    点击下方「🎤 语音录入」直接开始口述续写
                  </p>
                  <p>
                    录入的文字会自动打上「{activeSession.lingduCreated ? '灵读新建' : '灵读续写'}」原文标识，回传电脑灵笔后可一键 AI 转写为正文。
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(activeSession.lingduRawSegments || []).map((seg, idx) => (
                    <div
                      key={seg.id}
                      className="rounded-2xl border p-3.5 space-y-2"
                      style={{ backgroundColor: t.surface, borderColor: t.border }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
                          >
                            {activeSession.lingduCreated ? '灵读新建原文' : '灵读续写原文'} #{idx + 1}
                          </span>
                          <span
                            className={`text-[10px] ${
                              seg.synced ? 'text-emerald-500' : 'text-amber-500'
                            }`}
                          >
                            {seg.synced ? '已回传' : '待回传'}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteRawSegment(seg.id)}
                          className="p-1 rounded-lg hover:text-rose-500"
                          style={{ color: t.muted }}
                          title="删除此段"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        value={seg.text}
                        onChange={(e) => handleUpdateRawSegment(seg.id, e.target.value)}
                        rows={Math.max(2, Math.ceil(Math.max(seg.text.length, 20) / 28))}
                        placeholder="（可在此补充或修改语音转写文字）"
                        className="w-full bg-transparent text-sm leading-relaxed focus:outline-none resize-none"
                        style={{ color: t.text }}
                      />
                      {seg.audioDataUrl && (
                        <div
                          className="pt-2 border-t flex items-center gap-2"
                          style={{ borderColor: t.border }}
                        >
                          <audio
                            controls
                            src={seg.audioDataUrl}
                            className="h-8 flex-1 min-w-0"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteSegmentAudio(seg.id)}
                            className="px-2 py-1 rounded-lg border text-[11px] text-rose-500 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                            style={{ borderColor: t.border }}
                            title="仅删除此录音附件，保留文字"
                          >
                            删录音
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Live Interim Speech Transcript */}
              {interimText && (
                <div
                  className="rounded-2xl border p-3.5 text-sm italic animate-pulse"
                  style={{ borderColor: t.accent, backgroundColor: `${t.accent}0e`, color: t.accent }}
                >
                  正在录入：{interimText}
                </div>
              )}

              <div ref={editorBottomRef} />
            </div>
          </div>

          {/* Bottom Fixed Voice Input Studio Bar */}
          <div
            className="safe-bottom px-3 sm:px-5 py-2.5 border-t shrink-0 space-y-2 backdrop-blur-md"
            style={{ backgroundColor: `${t.surface}f8`, borderColor: t.border }}
          >
            <div className="max-w-3xl mx-auto flex items-end gap-2">
              <button
                type="button"
                onClick={handleToggleVoice}
                className={`h-11 px-4 rounded-2xl font-semibold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-95 transition-all shadow-xs ${
                  listening ? 'bg-rose-500 text-white animate-pulse' : ''
                }`}
                style={
                  !listening
                    ? {
                        backgroundColor: t.accent,
                        color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                      }
                    : undefined
                }
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{listening ? '停止录入' : '语音录入'}</span>
              </button>

              <div className="flex-1 flex items-center gap-1.5 rounded-2xl border px-3 py-1.5" style={{ backgroundColor: t.bg, borderColor: t.border }}>
                <input
                  type="text"
                  value={draftInput}
                  onChange={(e) => setDraftInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && draftInput.trim()) {
                      appendRawParagraph(draftInput);
                      setDraftInput('');
                    }
                  }}
                  placeholder="也可直接输入或用输入法语音录入..."
                  className="flex-1 bg-transparent text-sm py-1 focus:outline-none min-w-0"
                  style={{ color: t.text }}
                />
                <button
                  type="button"
                  disabled={!draftInput.trim()}
                  onClick={() => {
                    appendRawParagraph(draftInput);
                    setDraftInput('');
                  }}
                  className="p-1.5 rounded-xl disabled:opacity-35 transition-opacity"
                  style={{ color: t.accent }}
                  title="写入原文"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* VIEW 3: Story Bible (with quick add Character / World / Foreshadow synced back to LingBi!) */}
      {view === 'bible' && (
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6 safe-bottom">
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handleAddBibleItem('foreshadow')}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1"
                style={{ backgroundColor: `${t.accent}16`, color: t.accent }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>记新伏笔/灵感</span>
              </button>
              <button
                onClick={() => handleAddBibleItem('character')}
                className="px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1"
                style={{ borderColor: t.border }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新角色</span>
              </button>
              <button
                onClick={() => handleAddBibleItem('world')}
                className="px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1"
                style={{ borderColor: t.border }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新词条</span>
              </button>
            </div>

            {bible?.outline && (
              <section
                className="rounded-2xl border p-4 space-y-1.5"
                style={{ backgroundColor: t.surface, borderColor: t.border }}
              >
                <h3 className="font-bold text-xs" style={{ color: t.accent }}>
                  全书大纲
                </h3>
                <p className="text-sm whitespace-pre-wrap leading-relaxed">{bible.outline}</p>
              </section>
            )}

            {bible?.characters && bible.characters.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="font-bold text-xs px-1" style={{ color: t.accent }}>
                  角色档案 ({bible.characters.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {bible.characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-2xl border p-3.5 space-y-1"
                      style={{ backgroundColor: t.surface, borderColor: t.border }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm">{ch.name}</span>
                        {ch.role && (
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                            style={{ backgroundColor: `${t.accent}18`, color: t.accent }}
                          >
                            {ROLE_LABEL[ch.role] || ch.role}
                          </span>
                        )}
                      </div>
                      {ch.relationToProtagonist && (
                        <div className="text-xs" style={{ color: t.muted }}>
                          关系：{ch.relationToProtagonist}
                        </div>
                      )}
                      {ch.traits && (
                        <div className="text-xs" style={{ color: t.muted }}>
                          性格：{ch.traits}
                        </div>
                      )}
                      {ch.notes && <p className="text-xs leading-relaxed pt-0.5">{ch.notes}</p>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {bible?.worldEntries && bible.worldEntries.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="font-bold text-xs px-1" style={{ color: t.accent }}>
                  世界观词条 ({bible.worldEntries.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {bible.worldEntries.map((we) => (
                    <div
                      key={we.id}
                      className="rounded-2xl border p-3.5 space-y-1"
                      style={{ backgroundColor: t.surface, borderColor: t.border }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm">{we.name}</span>
                        {we.category && (
                          <span className="text-[10px]" style={{ color: t.muted }}>
                            {WORLD_CAT_LABEL[we.category] || we.category}
                          </span>
                        )}
                      </div>
                      {we.description && (
                        <p className="text-xs leading-relaxed" style={{ color: t.muted }}>
                          {we.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {bible?.foreshadows && bible.foreshadows.length > 0 && (
              <section
                className="rounded-2xl border p-4 space-y-2"
                style={{ backgroundColor: t.surface, borderColor: t.border }}
              >
                <h3 className="font-bold text-xs" style={{ color: t.accent }}>
                  伏笔清单 ({bible.foreshadows.length})
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {bible.foreshadows.map((f) => (
                    <li key={f.id} className="flex items-start gap-2">
                      <span>{f.resolved ? '✅' : '🔖'}</span>
                      <span className={f.resolved ? 'line-through opacity-60' : ''}>{f.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}

      {/* New Chapter Dialog */}
      {newChapOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setNewChapOpen(false)}
        >
          <form
            onSubmit={handleCreateChapter}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl safe-bottom"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">新建创作章节</h3>
              <button
                type="button"
                onClick={() => setNewChapOpen(false)}
                className="p-1 rounded-full hover:bg-slate-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(bundle.book.volumes || []).length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: t.muted }}>
                  所属分卷
                </label>
                <select
                  value={newChapVolId}
                  onChange={(e) => setNewChapVolId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border focus:outline-none"
                  style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
                >
                  {(bundle.book.volumes || []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: t.muted }}>
                章节标题
              </label>
              <input
                type="text"
                autoFocus
                required
                value={newChapTitle}
                onChange={(e) => setNewChapTitle(e.target.value)}
                placeholder="例如：第5章 墨渊夜雾"
                className="w-full px-3 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-violet-500/40"
                style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl text-sm font-semibold"
              style={{
                backgroundColor: t.accent,
                color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
              }}
            >
              创建并进入语音录入
            </button>
          </form>
        </div>
      )}

      {/* Floating StoryBible Reference Sheet inside Editor */}
      {editorBibleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs"
          onClick={() => setEditorBibleOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[72vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden safe-bottom"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 flex justify-center sm:hidden">
              <div className="w-10 h-1 rounded-full bg-slate-400/35" />
            </div>
            <div
              className="px-5 py-3 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: t.border }}
            >
              <div>
                <h3 className="font-bold text-sm">设定参考（点击角色/词条可插入输入框）</h3>
                <p className="text-[11px]" style={{ color: t.muted }}>
                  防止续写时写错人名或吃书
                </p>
              </div>
              <button
                onClick={() => setEditorBibleOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 text-xs">
              {bible?.characters && bible.characters.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold" style={{ color: t.accent }}>
                    角色档案（点击插入名字）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {bible.characters.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setDraftInput((prev) => `${prev}${ch.name}`);
                          showToast(`已插入角色名「${ch.name}」`);
                        }}
                        className="px-2.5 py-1.5 rounded-xl border text-left hover:opacity-85 active:scale-95 transition-transform"
                        style={{ backgroundColor: t.bg, borderColor: t.border }}
                      >
                        <span className="font-semibold">{ch.name}</span>
                        {ch.relationToProtagonist && (
                          <span className="ml-1 opacity-65">· {ch.relationToProtagonist}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {bible?.worldEntries && bible.worldEntries.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold" style={{ color: t.accent }}>
                    世界观词条（点击插入）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {bible.worldEntries.map((we) => (
                      <button
                        key={we.id}
                        type="button"
                        onClick={() => {
                          setDraftInput((prev) => `${prev}${we.name}`);
                          showToast(`已插入词条「${we.name}」`);
                        }}
                        className="px-2.5 py-1 rounded-xl border hover:opacity-85"
                        style={{ backgroundColor: t.bg, borderColor: t.border }}
                      >
                        {we.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {bible?.foreshadows && bible.foreshadows.filter((f) => !f.resolved).length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold" style={{ color: t.accent }}>
                    待回收伏笔
                  </div>
                  {bible.foreshadows
                    .filter((f) => !f.resolved)
                    .map((f) => (
                      <div
                        key={f.id}
                        className="p-2.5 rounded-xl border"
                        style={{ backgroundColor: t.bg, borderColor: t.border }}
                      >
                        🔖 {f.text}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* StoryBible Quick-Add Modal */}
      {bibleAddKind && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          onClick={() => setBibleAddKind(null)}
        >
          <form
            onSubmit={handleConfirmAddBibleItem}
            className="w-full max-w-sm rounded-2xl border p-5 space-y-3.5 shadow-2xl"
            style={{ backgroundColor: t.surface, borderColor: t.border, color: t.text }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-base">
              {bibleAddKind === 'character'
                ? '新增角色档案'
                : bibleAddKind === 'world'
                ? '新增世界观词条'
                : '记录新伏笔 / 灵感'}
            </h3>
            <input
              type="text"
              autoFocus
              value={bibleField1}
              onChange={(e) => setBibleField1(e.target.value)}
              placeholder={
                bibleAddKind === 'character'
                  ? '角色姓名（必填）'
                  : bibleAddKind === 'world'
                  ? '词条名称：地点 / 势力 / 物品（必填）'
                  : '伏笔或灵感内容（必填）'
              }
              className="w-full px-3 py-2.5 text-sm rounded-xl border focus:outline-none"
              style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
            />
            {bibleAddKind !== 'foreshadow' && (
              <input
                type="text"
                value={bibleField2}
                onChange={(e) => setBibleField2(e.target.value)}
                placeholder={
                  bibleAddKind === 'character'
                    ? '身份 / 与主角关系（可选）'
                    : '简短说明（可选）'
                }
                className="w-full px-3 py-2 text-xs rounded-xl border focus:outline-none"
                style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
              />
            )}
            {bibleAddKind === 'character' && (
              <input
                type="text"
                value={bibleField3}
                onChange={(e) => setBibleField3(e.target.value)}
                placeholder="性格 / 备注（可选）"
                className="w-full px-3 py-2 text-xs rounded-xl border focus:outline-none"
                style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
              />
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBibleAddKind(null)}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: t.border }}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!bibleField1.trim()}
                className="py-2 rounded-xl text-xs font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: t.accent,
                  color: settings.theme === 'dark' ? '#0f0d1b' : '#ffffff',
                }}
              >
                保存（待回传灵笔）
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2 rounded-2xl bg-slate-900/92 text-white text-xs font-medium shadow-xl text-center">
          {toast}
        </div>
      )}
    </div>
  );
};
