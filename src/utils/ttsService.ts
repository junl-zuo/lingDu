import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import { parseEpubBlob } from './epubParser';
import { parsePptxBlob } from '../readers/PptxReader';
import { applyTextReplaceRules } from './textCleaner';
import type { BookDocument, TextReplaceRule } from '../types/reader';

export interface TtsChunk {
  text: string;
  /** Matches TxtReader / EpubReader / vsbook chapterIndex for automatic chapter flipping */
  chapterIndex?: number;
  /** Matches PdfReader 1-based page number for automatic page flipping */
  page?: number;
  /** 0 - 1 scroll position fallback for continuous docs (Markdown / Word) */
  scrollRatio?: number;
}

const TXT_CHAPTER_REGEX =
  /^\s*(第[零一二三四五六七八九十百千万两0-9]+[章节回卷集部篇][^\n]{0,40}|Chapter\s+\d+[^\n]{0,40}|CHAPTER\s+\d+[^\n]{0,40}|序[章言]?[^\n]{0,20}|楔子[^\n]{0,20}|尾声[^\n]{0,20})\s*$/;

function detectLang(text: string): string {
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjkCount >= Math.max(2, text.length * 0.12) ? 'zh-CN' : 'en-US';
}

function splitIntoSpeakableStrings(rawText: string): string[] {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const paragraphs = cleaned
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const chunks: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= 180) {
      chunks.push(para);
      continue;
    }
    const sentences = para.match(/[^。！？!?；;]+[。！？!?；;]?/g) || [para];
    let buffer = '';
    for (const s of sentences) {
      const part = s.trim();
      if (!part) continue;
      if ((buffer + part).length > 180 && buffer) {
        chunks.push(buffer);
        buffer = part;
      } else {
        buffer += part;
      }
    }
    if (buffer) chunks.push(buffer);
  }
  return chunks;
}

function splitTxtIntoChapters(text: string): Array<{ index: number; title: string; rawText: string }> {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapters: Array<{ index: number; title: string; rawText: string; paragraphs: string[] }> = [];
  let currentTitle = '正文开始';
  let currentLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && TXT_CHAPTER_REGEX.test(trimmed)) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        const raw = currentLines.join('\n').trim();
        chapters.push({
          index: chapters.length,
          title: currentTitle,
          rawText: raw,
          paragraphs: raw.split(/\n+/).map((p) => p.trim()).filter(Boolean),
        });
      }
      currentTitle = trimmed;
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.some((l) => l.trim().length > 0) || chapters.length === 0) {
    const raw = currentLines.join('\n').trim();
    chapters.push({
      index: chapters.length,
      title: currentTitle,
      rawText: raw,
      paragraphs: raw.split(/\n+/).map((p) => p.trim()).filter(Boolean),
    });
  }

  if (chapters.length === 1 && chapters[0].rawText.length > 8000) {
    const allParas = chapters[0].paragraphs;
    const chunked: Array<{ index: number; title: string; rawText: string }> = [];
    let acc: string[] = [];
    let charCount = 0;
    for (const p of allParas) {
      acc.push(p);
      charCount += p.length;
      if (charCount >= 5500) {
        chunked.push({
          index: chunked.length,
          title: `第 ${chunked.length + 1} 节`,
          rawText: acc.join('\n'),
        });
        acc = [];
        charCount = 0;
      }
    }
    if (acc.length > 0) {
      chunked.push({
        index: chunked.length,
        title: `第 ${chunked.length + 1} 节`,
        rawText: acc.join('\n'),
      });
    }
    return chunked;
  }

  return chapters.map(({ index, title, rawText }) => ({ index, title, rawText }));
}

async function decodeSmartTxt(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if (bad > 10 && bad / Math.max(utf8.length, 1) > 0.01) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function attachScrollRatios(chunks: TtsChunk[], rules?: TextReplaceRule[]): TtsChunk[] {
  const filtered: TtsChunk[] = [];
  for (const c of chunks) {
    const text = applyTextReplaceRules(c.text, rules).trim();
    if (!text) continue;
    filtered.push({ ...c, text });
  }
  const total = Math.max(1, filtered.length - 1);
  return filtered.map((c, idx) => ({
    ...c,
    scrollRatio: c.scrollRatio ?? idx / total,
  }));
}

/**
 * Extract clean speakable chunks with chapter/page location metadata
 * so TTS automatically turns pages and chapters without stopping.
 */
export async function extractReadableChunks(
  doc: BookDocument,
  replaceRules?: TextReplaceRule[]
): Promise<TtsChunk[]> {
  if (doc.format === 'txt') {
    const text = await decodeSmartTxt(doc.data);
    const chapters = splitTxtIntoChapters(text);
    const out: TtsChunk[] = [];
    for (const chap of chapters) {
      const chapText = chap.title && chap.title !== '正文开始' ? `${chap.title}\n${chap.rawText}` : chap.rawText;
      for (const piece of splitIntoSpeakableStrings(chapText)) {
        out.push({ text: piece, chapterIndex: chap.index });
      }
    }
    return attachScrollRatios(out, replaceRules);
  }

  if (doc.format === 'md') {
    const raw = await doc.data.text();
    const stripped = raw
      .replace(/```[\s\S]*?```/g, ' 代码块已略过。 ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_~>|]+/g, ' ')
      .replace(/^[-=]{3,}$/gm, '');
    return attachScrollRatios(splitIntoSpeakableStrings(stripped).map((text) => ({ text })), replaceRules);
  }

  if (doc.format === 'vsbook') {
    const raw = await doc.data.text();
    const parsed = JSON.parse(raw);
    const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions : [];
    const sorted = [...sessions].sort((a, b) => {
      const ao = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
      const bo = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    const out: TtsChunk[] = [];
    sorted.forEach((s, chapIdx) => {
      const body =
        typeof s.fullText === 'string' && s.fullText.trim()
          ? s.fullText.trim()
          : Array.isArray(s.segments)
          ? s.segments
              .map((seg: { polishedText?: string; rawText?: string }) =>
                (seg.polishedText || seg.rawText || '').trim()
              )
              .filter(Boolean)
              .join('\n')
          : '';
      const combined = `${s.title || ''}\n${body}`.trim();
      for (const piece of splitIntoSpeakableStrings(combined)) {
        out.push({ text: piece, chapterIndex: chapIdx });
      }
    });
    return attachScrollRatios(out, replaceRules);
  }

  if (doc.format === 'docx') {
    const arrayBuffer = await doc.data.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    return attachScrollRatios(splitIntoSpeakableStrings(res.value || '').map((text) => ({ text })), replaceRules);
  }

  if (doc.format === 'pdf') {
    const buf = await doc.data.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const out: TtsChunk[] = [];
    const limit = Math.min(pdf.numPages, 1000);
    for (let p = 1; p <= limit; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const pageText = tc.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageText) {
        const pieces = splitIntoSpeakableStrings(pageText);
        for (const piece of pieces) {
          out.push({ text: piece, page: p });
        }
      }
    }
    pdf.destroy();
    return attachScrollRatios(out, replaceRules);
  }

  if (doc.format === 'epub') {
    const parsed = await parseEpubBlob(doc.data, true);
    const out: TtsChunk[] = [];
    for (const c of parsed.chapters) {
      const combined = `${c.title}\n${c.plainText}`.trim();
      for (const piece of splitIntoSpeakableStrings(combined)) {
        out.push({ text: piece, chapterIndex: c.index });
      }
    }
    return attachScrollRatios(out, replaceRules);
  }

  if (doc.format === 'pptx') {
    const slides = await parsePptxBlob(doc.data);
    const out: TtsChunk[] = [];
    for (const s of slides) {
      for (const piece of splitIntoSpeakableStrings(s.plainText)) {
        out.push({ text: piece, page: s.pageNumber });
      }
    }
    return attachScrollRatios(out, replaceRules);
  }

  if (doc.format === 'html') {
    const raw = await decodeSmartTxt(doc.data);
    const parsed = new DOMParser().parseFromString(raw, 'text/html');
    parsed.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    const text = parsed.body?.textContent || '';
    return attachScrollRatios(splitIntoSpeakableStrings(text).map((t) => ({ text: t })), replaceRules);
  }

  if (doc.format === 'xlsx') {
    const buf = await doc.data.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const lines: string[] = [];
    for (const name of wb.SheetNames) {
      lines.push(`工作表：${name}`);
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '' });
      const headers = (rows[0] || []).map((c) => String(c ?? '').trim());
      for (let i = 1; i < Math.min(rows.length, 300); i++) {
        const row = rows[i] || [];
        const desc = row
          .map((cell, idx) => {
            const val = String(cell ?? '').trim();
            if (!val) return '';
            return headers[idx] ? `${headers[idx]}：${val}` : val;
          })
          .filter(Boolean)
          .join('，');
        if (desc) lines.push(desc);
      }
    }
    return attachScrollRatios(splitIntoSpeakableStrings(lines.join('\n')).map((text) => ({ text })), replaceRules);
  }

  return [];
}

export interface TtsVoiceOption {
  name: string;
  lang: string;
}

export async function listAvailableVoices(): Promise<TtsVoiceOption[]> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await TextToSpeech.getSupportedVoices();
      return (res.voices || [])
        .filter((v) => v.lang.toLowerCase().startsWith('zh') || v.lang.toLowerCase().startsWith('en'))
        .slice(0, 12)
        .map((v) => ({ name: v.name, lang: v.lang }));
    } catch {
      return [];
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    let voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) {
      voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
          resolve(window.speechSynthesis.getVoices());
        };
        window.speechSynthesis.addEventListener?.('voiceschanged', finish);
        window.setTimeout(finish, 600);
      });
    }
    const filtered = voices.filter(
      (v) => v.lang.toLowerCase().startsWith('zh') || v.lang.toLowerCase().startsWith('en')
    );
    filtered.sort((a, b) => {
      const score = (n: string) =>
        /natural|neural|xiaoxiao|yunxi|tingting|yunjian|siri|online/i.test(n) ? 1 : 0;
      return score(b.name) - score(a.name);
    });
    return filtered.slice(0, 12).map((v) => ({ name: v.name, lang: v.lang }));
  }
  return [];
}

export function updateTtsMediaSession(params: {
  title: string;
  subtitle: string;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: params.title,
      artist: '灵读 · 语音听书',
      album: params.subtitle,
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
    navigator.mediaSession.playbackState = params.playing ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', params.onPlay);
    navigator.mediaSession.setActionHandler('pause', params.onPause);
    navigator.mediaSession.setActionHandler('previoustrack', params.onPrev);
    navigator.mediaSession.setActionHandler('nexttrack', params.onNext);
  } catch {
    // ignore unsupported mediaSession actions
  }
}

export async function speakChunk(
  text: string,
  rate: number,
  preferredVoiceName?: string
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  const lang = detectLang(clean);

  if (Capacitor.isNativePlatform()) {
    let voiceIndex: number | undefined;
    if (preferredVoiceName) {
      try {
        const res = await TextToSpeech.getSupportedVoices();
        const idx = (res.voices || []).findIndex((v) => v.name === preferredVoiceName);
        if (idx >= 0) voiceIndex = idx;
      } catch {
        // ignore
      }
    }
    await TextToSpeech.speak({
      text: clean,
      lang,
      rate,
      pitch: 1.0,
      volume: 1.0,
      category: 'playback',
      ...(voiceIndex !== undefined ? { voice: voiceIndex } : {}),
    });
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    throw new Error('当前环境不支持语音朗读');
  }

  return new Promise<void>((resolve, reject) => {
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = lang;
    utter.rate = rate;
    utter.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const chosen =
      (preferredVoiceName && voices.find((v) => v.name === preferredVoiceName)) ||
      voices.find(
        (v) =>
          v.lang.toLowerCase().startsWith(lang.toLowerCase()) &&
          /natural|neural|xiaoxiao|yunxi|tingting|siri/i.test(v.name)
      ) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    if (chosen) utter.voice = chosen;

    utter.onend = () => resolve();
    utter.onerror = (ev) => {
      if (ev.error === 'interrupted' || ev.error === 'canceled') {
        resolve();
      } else {
        reject(new Error(`语音合成失败 (${ev.error})`));
      }
    };
    window.speechSynthesis.speak(utter);
  });
}

export async function stopSpeaking(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await TextToSpeech.stop().catch(() => {});
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
