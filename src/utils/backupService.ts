import JSZip from 'jszip';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db } from '../db/database';
import type {
  BookDocument,
  Bookmark,
  Highlight,
  ReaderSettings,
  VoiceDraft,
} from '../types/reader';

interface BackupDocMeta extends Omit<BookDocument, 'data'> {
  zipEntryPath: string;
  mimeType: string;
}

interface LingDuBackupManifest {
  format: 'lingdu-full-backup-v1';
  exportedAt: number;
  settings: ReaderSettings;
  documents: BackupDocMeta[];
  bookmarks: Bookmark[];
  highlights: Highlight[];
  voiceDrafts: VoiceDraft[];
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('编码失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Export the entire LingDu local library (all books, reading progress,
 * bookmarks, highlights, voice drafts, and settings) as a single .lingdu-backup.zip file.
 */
export async function exportFullLocalBackup(
  settings: ReaderSettings
): Promise<{ fileName: string; docCount: number; noteCount: number; locationHint: string }> {
  const [docs, bookmarks, highlights, voiceDrafts] = await Promise.all([
    db.documents.toArray(),
    db.bookmarks.toArray(),
    db.highlights.toArray(),
    db.voiceDrafts.toArray(),
  ]);

  const zip = new JSZip();
  const docMetas: BackupDocMeta[] = [];

  for (const doc of docs) {
    const { data, ...rest } = doc;
    const safeFile = doc.fileName.replace(/[\\/:*?"<>|]/g, '_');
    const entryPath = `files/${doc.id}__${safeFile}`;
    const arrBuf = await data.arrayBuffer();
    zip.file(entryPath, arrBuf);
    docMetas.push({
      ...rest,
      zipEntryPath: entryPath,
      mimeType: data.type || 'application/octet-stream',
    });
  }

  const manifest: LingDuBackupManifest = {
    format: 'lingdu-full-backup-v1',
    exportedAt: Date.now(),
    settings,
    documents: docMetas,
    bookmarks,
    highlights,
    voiceDrafts,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `灵读整机备份-${dateStr}.lingdu-backup.zip`;

  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(zipBlob);
    const docPath = `LingDu/${fileName}`;
    await Filesystem.writeFile({
      path: docPath,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    const { uri } = await Filesystem.getUri({
      path: docPath,
      directory: Directory.Documents,
    });
    await Share.share({
      title: fileName,
      text: `灵读整机备份包（含 ${docs.length} 本书与 ${bookmarks.length + highlights.length} 条笔记）`,
      files: [uri],
      dialogTitle: '保存或分享灵读整机备份包',
    }).catch(() => {});
    return {
      fileName,
      docCount: docs.length,
      noteCount: bookmarks.length + highlights.length,
      locationHint: `已备份至 Documents/LingDu/${fileName}`,
    };
  }

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return {
    fileName,
    docCount: docs.length,
    noteCount: bookmarks.length + highlights.length,
    locationHint: `已下载备份包：${fileName}`,
  };
}

/**
 * Restore a .lingdu-backup.zip package into local IndexedDB (merges safely without wiping existing unique items).
 */
export async function importFullLocalBackup(
  file: File,
  onSettingsRestored: (settings: ReaderSettings) => void
): Promise<{ restoredDocs: number; restoredNotes: number; restoredDrafts: number }> {
  const zip = await JSZip.loadAsync(file);
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    throw new Error('所选文件不是有效的灵读整机备份包（缺少 manifest.json）');
  }

  const manifest = JSON.parse(await manifestEntry.async('text')) as LingDuBackupManifest;
  if (manifest.format !== 'lingdu-full-backup-v1') {
    throw new Error('不支持的备份包格式版本');
  }

  let restoredDocs = 0;
  for (const meta of manifest.documents || []) {
    const fileEntry = zip.file(meta.zipEntryPath);
    if (!fileEntry) continue;
    const arrBuf = await fileEntry.async('arraybuffer');
    const blob = new Blob([arrBuf], { type: meta.mimeType || 'application/octet-stream' });
    const { zipEntryPath: _p, mimeType: _m, ...docBase } = meta;
    await db.documents.put({
      ...docBase,
      data: blob,
    });
    restoredDocs++;
  }

  let restoredNotes = 0;
  for (const bm of manifest.bookmarks || []) {
    await db.bookmarks.put(bm);
    restoredNotes++;
  }
  for (const hl of manifest.highlights || []) {
    await db.highlights.put(hl);
    restoredNotes++;
  }

  let restoredDrafts = 0;
  for (const draft of manifest.voiceDrafts || []) {
    await db.voiceDrafts.put(draft);
    restoredDrafts++;
  }

  if (manifest.settings) {
    onSettingsRestored(manifest.settings);
  }

  return { restoredDocs, restoredNotes, restoredDrafts };
}
