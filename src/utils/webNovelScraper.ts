import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface CatalogChapterLink {
  title: string;
  url: string;
}

export interface WebPageInspection {
  kind: 'file' | 'catalog' | 'article';
  title: string;
  contentType: string;
  chapters: CatalogChapterLink[];
  /** If kind === 'article', already-extracted clean text */
  articleText?: string;
}

const NOISE_LINE_RE =
  /^(?:请记住本书首发域名|手机用户请浏览|天才一秒记住|笔趣阁|本章完|未完待续|求月票|求推荐票|上一章|下一章|返回目录|加入书签|投推荐票|章节错误)/i;

const CHAPTER_LINK_RE =
  /(?:第[零一二三四五六七八九十百千万两0-9]+[章节回卷集部篇]|Chapter\s*\d+|^\d+[\.、\s]+)/i;

function decodeHtmlBuffer(buf: ArrayBuffer, contentType = ''): string {
  const ctLower = contentType.toLowerCase();
  if (ctLower.includes('gbk') || ctLower.includes('gb2312') || ctLower.includes('gb18030')) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      // fallback
    }
  }

  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const metaCharset = utf8.slice(0, 2000).match(/charset=["']?\s*([a-z0-9_-]+)/i)?.[1]?.toLowerCase();
  if (metaCharset && (metaCharset.includes('gb') || metaCharset === 'gbk' || metaCharset === 'gb2312')) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return utf8;
    }
  }

  const badCount = (utf8.match(/\uFFFD/g) || []).length;
  if (badCount > 8 && badCount / Math.max(utf8.length, 1) > 0.005) {
    try {
      return new TextDecoder('gb18030').decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Fetch remote URL bytes cleanly on both Native Android/iOS (CapacitorHttp, no CORS)
 * and Web preview (local /api/fetch-url proxy with direct fetch fallback).
 */
export async function fetchRemoteBytes(
  url: string
): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('请输入以 http:// 或 https:// 开头的有效网址');
  }

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url: trimmed,
      responseType: 'arraybuffer',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      },
    });
    if (res.status < 200 || res.status >= 400) {
      throw new Error(`目标页面访问失败 (HTTP ${res.status})`);
    }
    const contentType =
      res.headers?.['content-type'] || res.headers?.['Content-Type'] || 'text/html';
    const buffer =
      typeof res.data === 'string'
        ? base64ToArrayBuffer(res.data)
        : new TextEncoder().encode(String(res.data ?? '')).buffer;
    return { buffer, contentType };
  }

  // Web: prefer local proxy (/api/fetch-url) to bypass browser CORS
  try {
    const proxyRes = await fetch(`/api/fetch-url?url=${encodeURIComponent(trimmed)}`);
    if (proxyRes.ok) {
      return {
        buffer: await proxyRes.arrayBuffer(),
        contentType: proxyRes.headers.get('content-type') || 'text/html',
      };
    }
  } catch {
    // fallback to direct fetch
  }

  const direct = await fetch(trimmed, { mode: 'cors' });
  if (!direct.ok) {
    throw new Error(`无法抓取链接 (HTTP ${direct.status})，请确保本地已启动 Wi-Fi/代理服务`);
  }
  return {
    buffer: await direct.arrayBuffer(),
    contentType: direct.headers.get('content-type') || 'text/html',
  };
}

function cleanPageTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*[-_|–—]\s*[^-_|\n]{2,30}$/, '')
    .replace(/最新章节.*$/, '')
    .replace(/全文阅读.*$/, '')
    .replace(/无弹窗.*$/, '')
    .trim();
}

export function extractArticleFromHtml(html: string): { title: string; text: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove scripts, styles, navs, ads
  doc
    .querySelectorAll(
      'script, style, noscript, iframe, nav, header, footer, aside, form, .ad, .ads, .advert, .comment, .comments, .recommend, .bottem, .bottem1, .bottem2, .page_chapter'
    )
    .forEach((el) => el.remove());

  const h1 = doc.querySelector('h1')?.textContent?.trim();
  const docTitle = doc.querySelector('title')?.textContent?.trim() || '';
  const title = cleanPageTitle(h1 || docTitle) || '网页正文';

  // Try common novel / article content selectors first
  const preferredSelectors = [
    '#content',
    '#chaptercontent',
    '#BookText',
    '#booktxt',
    '.read-content',
    '.chapter-content',
    '.txtnav',
    '.content',
    'article',
    'main',
  ];

  let bestEl: Element | null = null;
  for (const sel of preferredSelectors) {
    const el = doc.querySelector(sel);
    if (el && (el.textContent || '').trim().length >= 120) {
      bestEl = el;
      break;
    }
  }

  // Fallback: score divs/sections by text length minus link text length
  if (!bestEl) {
    let bestScore = 0;
    doc.querySelectorAll('div, section, article, main').forEach((el) => {
      const textLen = (el.textContent || '').trim().length;
      if (textLen < 120) return;
      let linkLen = 0;
      el.querySelectorAll('a').forEach((a) => {
        linkLen += (a.textContent || '').trim().length;
      });
      const pureLen = textLen - linkLen * 1.5;
      const pCount = el.querySelectorAll('p, br').length;
      const score = pureLen + pCount * 20;
      if (score > bestScore && linkLen / Math.max(textLen, 1) < 0.35) {
        bestScore = score;
        bestEl = el;
      }
    });
  }

  const target = bestEl || doc.body;
  // Convert <br> and block elements to newlines
  const clone = target.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, div, h1, h2, h3, li').forEach((blk) => {
    blk.prepend(document.createTextNode('\n'));
    blk.append(document.createTextNode('\n'));
  });

  const lines = (clone.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !NOISE_LINE_RE.test(l));

  return {
    title,
    text: lines.join('\n\n'),
  };
}

export function extractCatalogFromHtml(
  html: string,
  baseUrl: string
): { title: string; chapters: CatalogChapterLink[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const h1 = doc.querySelector('h1')?.textContent?.trim();
  const metaTitle =
    doc.querySelector('meta[property="og:novel:book_name"]')?.getAttribute('content')?.trim() ||
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();
  const docTitle = doc.querySelector('title')?.textContent?.trim() || '';
  const title = cleanPageTitle(metaTitle || h1 || docTitle) || '网络小说';

  const containerSelectors = [
    '#list',
    '#chapterlist',
    '.listmain',
    '.chapter-list',
    '.catalog',
    '.book-list',
    'dl',
    'ul',
  ];

  let candidateLinks: HTMLAnchorElement[] = [];

  for (const sel of containerSelectors) {
    const containers = Array.from(doc.querySelectorAll(sel));
    for (const c of containers) {
      const links = Array.from(c.querySelectorAll('a'));
      const matched = links.filter((a) => {
        const txt = (a.textContent || '').trim();
        const href = a.getAttribute('href') || '';
        return txt.length >= 2 && txt.length <= 60 && href && !href.startsWith('javascript:') && !href.startsWith('#');
      });
      const chapterLike = matched.filter((a) => CHAPTER_LINK_RE.test((a.textContent || '').trim()));
      if (chapterLike.length >= 4 && chapterLike.length > candidateLinks.length) {
        candidateLinks = matched.length <= chapterLike.length * 1.4 ? matched : chapterLike;
      }
    }
  }

  // Fallback across whole document
  if (candidateLinks.length < 4) {
    const allLinks = Array.from(doc.querySelectorAll('a')).filter((a) => {
      const txt = (a.textContent || '').trim();
      const href = a.getAttribute('href') || '';
      return (
        txt.length >= 2 &&
        txt.length <= 60 &&
        href &&
        !href.startsWith('javascript:') &&
        !href.startsWith('#') &&
        CHAPTER_LINK_RE.test(txt)
      );
    });
    if (allLinks.length >= 4) {
      candidateLinks = allLinks;
    }
  }

  // Deduplicate by resolved URL (keeping later occurrence if "最新章节" appeared at top)
  const seen = new Set<string>();
  const chapters: CatalogChapterLink[] = [];
  for (const a of candidateLinks) {
    const rawHref = a.getAttribute('href') || '';
    let resolved = '';
    try {
      resolved = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    chapters.push({
      title: (a.textContent || '').trim(),
      url: resolved,
    });
  }

  return { title, chapters };
}

/**
 * Inspect a URL to determine whether it is a direct document file,
 * a novel table-of-contents directory page, or a single article/chapter webpage.
 */
export async function inspectRemoteUrl(url: string): Promise<WebPageInspection> {
  const { buffer, contentType } = await fetchRemoteBytes(url);
  const ctLower = contentType.toLowerCase();
  const isHtml =
    ctLower.includes('text/html') ||
    ctLower.includes('application/xhtml') ||
    (!/\.(txt|md|pdf|docx|xlsx|xls|csv|epub|json)(\?|#|$)/i.test(url) &&
      new TextDecoder('utf-8').decode(buffer.slice(0, 512)).toLowerCase().includes('<html'));

  if (!isHtml) {
    return {
      kind: 'file',
      title: '',
      contentType,
      chapters: [],
    };
  }

  const html = decodeHtmlBuffer(buffer, contentType);
  const catalog = extractCatalogFromHtml(html, url);
  if (catalog.chapters.length >= 4) {
    return {
      kind: 'catalog',
      title: catalog.title,
      contentType,
      chapters: catalog.chapters,
    };
  }

  const article = extractArticleFromHtml(html);
  return {
    kind: 'article',
    title: article.title,
    contentType,
    chapters: [],
    articleText: article.text,
  };
}

/**
 * Crawl selected chapters from a catalog and assemble into a clean, chaptered UTF-8 TXT string.
 */
export async function crawlNovelChaptersToTxt(params: {
  bookTitle: string;
  chapters: CatalogChapterLink[];
  startIndex: number; // 0-based inclusive
  endIndex: number; // 0-based inclusive
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, currentTitle: string) => void;
}): Promise<{ txt: string; fetchedCount: number }> {
  const slice = params.chapters.slice(
    Math.max(0, params.startIndex),
    Math.min(params.chapters.length, params.endIndex + 1)
  );
  const total = slice.length;
  const parts: string[] = [];
  let fetchedCount = 0;

  for (let i = 0; i < slice.length; i++) {
    if (params.signal?.aborted) break;
    const chap = slice[i];
    params.onProgress?.(i, total, chap.title);

    try {
      const { buffer, contentType } = await fetchRemoteBytes(chap.url);
      const html = decodeHtmlBuffer(buffer, contentType);
      const extracted = extractArticleFromHtml(html);
      const body = extracted.text.trim();
      if (body) {
        parts.push(`${chap.title}\n\n${body}`);
        fetchedCount++;
      }
    } catch {
      parts.push(`${chap.title}\n\n（本章抓取失败，源链接：${chap.url}）`);
    }

    params.onProgress?.(i + 1, total, chap.title);

    // Polite throttle between requests
    if (i < slice.length - 1 && !params.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 220));
    }
  }

  return {
    txt: parts.join('\n\n\n'),
    fetchedCount,
  };
}

/**
 * Check a previously scraped web novel's sourceUrl for newly published chapters
 * and append only the new chapters into an updated UTF-8 TXT Blob (preserving progress & notes).
 */
export async function checkAndAppendWebNovelUpdates(
  existingText: string,
  sourceUrl: string,
  bookTitle: string,
  maxNewChapters = 50
): Promise<{ addedCount: number; totalChapters: number; updatedBlob?: Blob }> {
  const inspection = await inspectRemoteUrl(sourceUrl);
  if (inspection.kind !== 'catalog' || inspection.chapters.length === 0) {
    throw new Error('原链接未解析到连载目录，无法自动追更');
  }

  // Normalize existing chapter titles present in the local TXT
  const existingLines = new Set(
    existingText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim().replace(/\s+/g, ''))
      .filter((l) => l.length > 0 && l.length <= 60)
  );

  // Find the last chapter in the remote catalog that already exists locally
  let lastMatchedIdx = -1;
  for (let i = inspection.chapters.length - 1; i >= 0; i--) {
    const normTitle = inspection.chapters[i].title.trim().replace(/\s+/g, '');
    if (existingLines.has(normTitle)) {
      lastMatchedIdx = i;
      break;
    }
  }

  const startIndex = lastMatchedIdx >= 0 ? lastMatchedIdx + 1 : inspection.chapters.length;
  if (startIndex >= inspection.chapters.length) {
    return { addedCount: 0, totalChapters: inspection.chapters.length };
  }

  const endIndex = Math.min(inspection.chapters.length - 1, startIndex + maxNewChapters - 1);
  const crawled = await crawlNovelChaptersToTxt({
    bookTitle,
    chapters: inspection.chapters,
    startIndex,
    endIndex,
  });

  if (!crawled.txt.trim() || crawled.fetchedCount === 0) {
    return { addedCount: 0, totalChapters: inspection.chapters.length };
  }

  const merged = `${existingText.trimEnd()}\n\n\n${crawled.txt}`;
  const updatedBlob = new Blob([merged], { type: 'text/plain;charset=utf-8' });
  return {
    addedCount: crawled.fetchedCount,
    totalChapters: inspection.chapters.length,
    updatedBlob,
  };
}
