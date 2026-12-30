import JSZip from 'jszip';
import { addDocumentFromBlob, detectFormat } from '../db/database';
import { fetchRemoteBytes } from './webNovelScraper';
import type { BookDocument, DocFormat } from '../types/reader';

export async function importLocalFiles(files: FileList | File[]): Promise<BookDocument[]> {
  const arr = Array.from(files);
  const imported: BookDocument[] = [];
  for (const file of arr) {
    const lower = file.name.toLowerCase();
    // Auto-extract supported documents inside regular .zip archives
    if (lower.endsWith('.zip') && !lower.endsWith('.lingdu-backup.zip')) {
      try {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files).filter(
          (entry) => !entry.dir && !entry.name.startsWith('__MACOSX/') && !entry.name.split('/').pop()?.startsWith('._')
        );
        let extractedAny = false;
        for (const entry of entries) {
          const baseName = entry.name.split('/').pop() || entry.name;
          const fmt = detectFormat(baseName);
          if (!fmt) continue;
          const blob = await entry.async('blob');
          const doc = await addDocumentFromBlob({
            fileName: baseName,
            blob,
            source: 'local',
            formatOverride: fmt,
          });
          imported.push(doc);
          extractedAny = true;
        }
        if (extractedAny) continue;
      } catch {
        // Fallback to normal import if archive is corrupted
      }
    }

    const doc = await addDocumentFromBlob({
      fileName: file.name,
      blob: file,
      source: 'local',
    });
    imported.push(doc);
  }
  return imported;
}

function guessFileNameFromUrl(urlStr: string, contentType?: string): string {
  try {
    const u = new URL(urlStr);
    const segments = u.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last && last.includes('.')) {
      return decodeURIComponent(last);
    }
  } catch {
    // ignore
  }
  let ext = 'txt';
  if (contentType) {
    if (contentType.includes('pdf')) ext = 'pdf';
    else if (contentType.includes('presentationml')) ext = 'pptx';
    else if (contentType.includes('text/html')) ext = 'html';
    else if (contentType.includes('markdown')) ext = 'md';
    else if (contentType.includes('wordprocessingml')) ext = 'docx';
    else if (contentType.includes('spreadsheetml') || contentType.includes('excel')) ext = 'xlsx';
    else if (contentType.includes('csv')) ext = 'csv';
  }
  return `网络文档-${new Date().toISOString().slice(0, 10)}.${ext}`;
}

export async function importFromUrl(
  rawUrl: string,
  customTitle?: string,
  formatOverride?: DocFormat
): Promise<BookDocument> {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('请输入以 http:// 或 https:// 开头的有效文档链接');
  }

  const { buffer, contentType } = await fetchRemoteBytes(trimmed);
  const blob = new Blob([buffer], { type: contentType || 'application/octet-stream' });
  const inferredName = guessFileNameFromUrl(trimmed, contentType);
  const extMatch = inferredName.match(/(\.[^.]+)$/);
  const ext = extMatch ? extMatch[1] : formatOverride ? `.${formatOverride}` : '.txt';
  const fileName = customTitle?.trim()
    ? customTitle.trim().endsWith(ext)
      ? customTitle.trim()
      : `${customTitle.trim()}${ext}`
    : inferredName;

  const detected = formatOverride || detectFormat(fileName, contentType) || 'txt';
  return addDocumentFromBlob({
    fileName,
    blob,
    source: 'url',
    sourceUrl: trimmed,
    formatOverride: detected,
  });
}

export interface WifiServerInfo {
  port: number;
  ips: string[];
  urls: string[];
  pendingCount: number;
}

export interface WifiPendingFile {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: number;
}

export async function fetchWifiInfo(baseUrl = ''): Promise<WifiServerInfo> {
  const res = await fetch(`${baseUrl}/api/wifi/info`);
  if (!res.ok) throw new Error('未连接到局域网传书服务');
  return res.json();
}

export async function pullWifiFiles(baseUrl = ''): Promise<BookDocument[]> {
  const listRes = await fetch(`${baseUrl}/api/wifi/files`);
  if (!listRes.ok) throw new Error('拉取局域网传书列表失败');
  const { files } = (await listRes.json()) as { files: WifiPendingFile[] };
  const imported: BookDocument[] = [];
  for (const item of files) {
    const fileRes = await fetch(`${baseUrl}/api/wifi/files/${item.id}`);
    if (!fileRes.ok) continue;
    const blob = await fileRes.blob();
    const doc = await addDocumentFromBlob({
      fileName: item.fileName,
      blob,
      source: 'wifi',
    });
    imported.push(doc);
    // Remove from staging queue after successful import
    await fetch(`${baseUrl}/api/wifi/files/${item.id}`, { method: 'DELETE' }).catch(() => {});
  }
  return imported;
}
