import Dexie, { type Table } from 'dexie';
import type { BookDocument, Bookmark, DocFormat, Highlight, VoiceDraft } from '../types/reader';
import { generateId } from '../utils/id';
import { parseEpubBlob } from '../utils/epubParser';

class LingDuReaderDB extends Dexie {
  documents!: Table<BookDocument, string>;
  bookmarks!: Table<Bookmark, string>;
  highlights!: Table<Highlight, string>;
  voiceDrafts!: Table<VoiceDraft, string>;

  constructor() {
    super('LingDuReaderDB');
    this.version(1).stores({
      documents: 'id, title, format, source, addedAt, lastOpenedAt, favorite',
      bookmarks: 'id, docId, createdAt',
      highlights: 'id, docId, createdAt',
    });
    this.version(2).stores({
      documents: 'id, title, format, source, addedAt, lastOpenedAt, favorite, folder, isPrivate',
      bookmarks: 'id, docId, createdAt',
      highlights: 'id, docId, createdAt',
    });
    this.version(3).stores({
      documents: 'id, title, format, source, addedAt, lastOpenedAt, favorite, folder, isPrivate',
      bookmarks: 'id, docId, createdAt',
      highlights: 'id, docId, createdAt',
      voiceDrafts: 'id, bookName, updatedAt, syncedAt',
    });
  }
}

export const db = new LingDuReaderDB();

export function detectFormat(fileName: string, mimeType?: string): DocFormat | null {
  const cleanName = fileName.split('?')[0].split('#')[0].toLowerCase();
  if (cleanName.endsWith('.epub')) {
    return 'epub';
  }
  if (cleanName.endsWith('.vsbook.json')) {
    return 'vsbook';
  }
  if (cleanName.endsWith('.pptx')) {
    return 'pptx';
  }
  if (cleanName.endsWith('.html') || cleanName.endsWith('.htm')) {
    return 'html';
  }
  if (
    cleanName.endsWith('.txt') ||
    cleanName.endsWith('.log') ||
    cleanName.endsWith('.text') ||
    cleanName.endsWith('.srt') ||
    cleanName.endsWith('.vtt') ||
    cleanName.endsWith('.json') ||
    cleanName.endsWith('.xml') ||
    cleanName.endsWith('.yaml') ||
    cleanName.endsWith('.yml') ||
    cleanName.endsWith('.ini') ||
    cleanName.endsWith('.conf')
  ) {
    return 'txt';
  }
  if (cleanName.endsWith('.md') || cleanName.endsWith('.markdown') || cleanName.endsWith('.mdx')) {
    return 'md';
  }
  if (cleanName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (cleanName.endsWith('.docx')) {
    return 'docx';
  }
  if (cleanName.endsWith('.xlsx') || cleanName.endsWith('.xls') || cleanName.endsWith('.csv')) {
    return 'xlsx';
  }

  if (mimeType) {
    if (mimeType.includes('epub')) return 'epub';
    if (mimeType.includes('pdf')) return 'pdf';
    if (mimeType.includes('presentationml') || mimeType.includes('powerpoint')) return 'pptx';
    if (mimeType.includes('text/html')) return 'html';
    if (mimeType.includes('wordprocessingml')) return 'docx';
    if (mimeType.includes('spreadsheetml') || mimeType.includes('ms-excel') || mimeType.includes('csv')) {
      return 'xlsx';
    }
    if (mimeType.includes('markdown')) return 'md';
    if (mimeType.startsWith('text/')) return 'txt';
  }
  return null;
}

export function stripExtension(fileName: string): string {
  if (fileName.toLowerCase().endsWith('.vsbook.json')) {
    return fileName.slice(0, -'.vsbook.json'.length);
  }
  return fileName.replace(/\.[^/.]+$/, '');
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function addDocumentFromBlob(params: {
  fileName: string;
  blob: Blob;
  source: BookDocument['source'];
  sourceUrl?: string;
  formatOverride?: DocFormat;
}): Promise<BookDocument> {
  let format = params.formatOverride || detectFormat(params.fileName, params.blob.type) || 'txt';
  let title = stripExtension(params.fileName) || params.fileName;
  let coverDataUrl: string | undefined;

  // Auto-extract EPUB title and embedded cover image
  if (format === 'epub') {
    try {
      const meta = await parseEpubBlob(params.blob, false);
      if (meta.title && meta.title !== '未命名电子书') title = meta.title;
      coverDataUrl = meta.coverDataUrl;
    } catch {
      // fallback to fileName
    }
  }

  // Auto-detect LingBi .vsbook.json bundle even if renamed to .json, and extract book.name
  if (format === 'vsbook' || params.fileName.toLowerCase().endsWith('.json')) {
    try {
      const text = await params.blob.text();
      const parsed = JSON.parse(text);
      if (parsed?.format === 'voicescribe-book-backup-v1' && parsed?.book && Array.isArray(parsed?.sessions)) {
        format = 'vsbook';
        if (typeof parsed.book.name === 'string' && parsed.book.name.trim()) {
          title = parsed.book.name.trim();
        }
      }
    } catch {
      // not a valid JSON bundle; keep inferred format
    }
  }

  const now = Date.now();
  const doc: BookDocument = {
    id: generateId(),
    title,
    fileName: params.fileName,
    format,
    size: params.blob.size,
    source: params.source,
    sourceUrl: params.sourceUrl,
    data: params.blob,
    addedAt: now,
    lastOpenedAt: now,
    progress: 0,
    favorite: false,
    coverDataUrl,
    isPrivate: false,
  };
  await db.documents.add(doc);
  return doc;
}

export async function updateReadingProgress(
  docId: string,
  progress: number,
  position?: BookDocument['position']
) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  await db.documents.update(docId, {
    progress: clamped,
    lastOpenedAt: Date.now(),
    ...(position ? { position } : {}),
  });
}

export async function deleteDocument(docId: string) {
  await db.transaction('rw', db.documents, db.bookmarks, db.highlights, async () => {
    await db.documents.delete(docId);
    await db.bookmarks.where('docId').equals(docId).delete();
    await db.highlights.where('docId').equals(docId).delete();
  });
}
