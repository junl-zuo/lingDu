import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { extractReadableChunks } from './ttsService';
import type { BookDocument, Bookmark, Highlight } from '../types/reader';

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || `lingdu-file-${Date.now()}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
    reader.readAsDataURL(blob);
  });
}

async function shareBlobNativeOrWeb(params: {
  blob: Blob;
  fileName: string;
  title: string;
  text: string;
}): Promise<'shared' | 'downloaded'> {
  const safeName = sanitizeFileName(params.fileName);

  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(params.blob);
    const cachePath = `lingdu-share/${safeName}`;
    await Filesystem.writeFile({
      path: cachePath,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });
    await Share.share({
      title: params.title,
      text: params.text,
      files: [uri],
      dialogTitle: '导出 / 分享到微信或其他应用',
    });
    return 'shared';
  }

  // Web mobile browser fallback: try Web Share API with files first
  const file = new File([params.blob], safeName, {
    type: params.blob.type || 'application/octet-stream',
  });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: params.title,
      text: params.text,
      files: [file],
    });
    return 'shared';
  }

  // Desktop browser fallback: download file locally
  const url = URL.createObjectURL(params.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/**
 * Export / share the original document file to WeChat (via Android/iOS native Share Sheet).
 */
export async function shareDocumentToWeChat(doc: BookDocument): Promise<'shared' | 'downloaded'> {
  return shareBlobNativeOrWeb({
    blob: doc.data,
    fileName: doc.fileName,
    title: doc.title,
    text: `来自「灵读」分享的文档：《${doc.title}》`,
  });
}

/**
 * Export all highlights, notes, and bookmarks of a document as a Markdown file and share to WeChat.
 */
export async function shareNotesToWeChat(
  doc: BookDocument,
  bookmarks: Bookmark[],
  highlights: Highlight[]
): Promise<'shared' | 'downloaded'> {
  const lines: string[] = [
    `# 《${doc.title}》读书笔记`,
    '',
    `> 由 **灵读（LingDu）** 导出 · ${new Date().toLocaleString('zh-CN')}`,
    '',
  ];

  if (highlights.length > 0) {
    lines.push(`## 高亮与批注（${highlights.length} 条）`, '');
    highlights.forEach((hl, i) => {
      lines.push(`${i + 1}. > ${hl.text.replace(/\n+/g, ' ')}`);
      if (hl.note) {
        lines.push(`   - **批注**：${hl.note}`);
      }
      lines.push('');
    });
  }

  if (bookmarks.length > 0) {
    lines.push(`## 书签（${bookmarks.length} 个）`, '');
    bookmarks.forEach((bm, i) => {
      lines.push(`${i + 1}. **${bm.title}**${bm.excerpt ? ` — ${bm.excerpt}` : ''}`);
    });
    lines.push('');
  }

  if (highlights.length === 0 && bookmarks.length === 0) {
    lines.push('当前文档暂无高亮批注或书签。');
  }

  const mdContent = lines.join('\n');
  const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
  return shareBlobNativeOrWeb({
    blob,
    fileName: `${doc.title}-灵读笔记.md`,
    title: `《${doc.title}》读书笔记`,
    text: `来自「灵读」导出的读书笔记：《${doc.title}》`,
  });
}

/**
 * Export structured LingBi revision checklist (.md) from highlights & notes
 * so authors can review on phone/tablet and apply edits back in LingBi on PC.
 */
export async function shareLingBiRevisionList(
  doc: BookDocument,
  highlights: Highlight[],
  chapterTitles: string[]
): Promise<'shared' | 'downloaded'> {
  const lines: string[] = [
    `# 《${doc.title}》灵笔改稿清单`,
    '',
    `> 由 **灵读（LingDu）** 看稿批注生成 · ${new Date().toLocaleString('zh-CN')}  `,
    `> 共 **${highlights.length}** 处待修改批注，可对照灵笔（LingBi）逐项勾选修改。`,
    '',
  ];

  if (highlights.length === 0) {
    lines.push('暂无批注记录。在阅读正文时划词并写下修改意见，即可自动生成改稿清单。');
  } else {
    highlights.forEach((hl, i) => {
      const chapLabel =
        typeof hl.location.chapterIndex === 'number' && chapterTitles[hl.location.chapterIndex]
          ? chapterTitles[hl.location.chapterIndex]
          : typeof hl.location.page === 'number'
          ? `第 ${hl.location.page} 页`
          : '正文定位';
      lines.push(`- [ ] **#${i + 1} 【${chapLabel}】**`);
      lines.push(`  - 原文摘录：「${hl.text.replace(/\n+/g, ' ')}」`);
      lines.push(`  - 修改意见：${hl.note || '（高亮标记，待润色/核对）'}`);
      lines.push('');
    });
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  return shareBlobNativeOrWeb({
    blob,
    fileName: `${doc.title}-灵笔改稿清单.md`,
    title: `《${doc.title}》灵笔改稿清单`,
    text: `来自「灵读」的看稿修改清单：《${doc.title}》`,
  });
}

/**
 * Export any readable document directly as a local UTF-8 .txt file.
 * - On Web: immediately downloads `<title>.txt`.
 * - On Native Android/iOS: writes to Documents/LingDu/<title>.txt AND opens native share/save sheet.
 */
export async function exportDocumentAsTxt(doc: BookDocument): Promise<string> {
  let textContent = '';
  if (doc.format === 'txt' || doc.format === 'md') {
    const buf = await doc.data.arrayBuffer();
    const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    const bad = (utf8.match(/\uFFFD/g) || []).length;
    textContent =
      bad > 10 && bad / Math.max(utf8.length, 1) > 0.01
        ? new TextDecoder('gb18030').decode(buf)
        : utf8;
  } else {
    const chunks = await extractReadableChunks(doc);
    textContent = chunks.join('\n\n');
  }

  const safeName = `${sanitizeFileName(doc.title)}.txt`;
  const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });

  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(blob);
    const docPath = `LingDu/${safeName}`;
    await Filesystem.writeFile({
      path: docPath,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    const { uri } = await Filesystem.getUri({
      path: docPath,
      directory: Directory.Documents,
    });
    await Share.share({
      title: safeName,
      text: `已保存为本地文本：${safeName}`,
      files: [uri],
      dialogTitle: '保存或分享 TXT 文件',
    }).catch(() => {});
    return `已导出至系统文档目录：Documents/LingDu/${safeName}`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `已下载本地文本：${safeName}`;
}
