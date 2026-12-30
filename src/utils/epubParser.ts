import JSZip from 'jszip';
import DOMPurify from 'dompurify';

export interface EpubChapter {
  index: number;
  id: string;
  title: string;
  html: string;
  plainText: string;
}

export interface ParsedEpub {
  title: string;
  author?: string;
  coverDataUrl?: string;
  chapters: EpubChapter[];
}

function resolveZipPath(baseDir: string, relativePath: string): string {
  const cleanRel = relativePath.split('#')[0].split('?')[0];
  const combined = baseDir ? `${baseDir}/${cleanRel}` : cleanRel;
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function mimeFromPath(p: string): string {
  const lower = p.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export async function parseEpubBlob(blob: Blob, includeChapters = true): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(blob);

  // 1. Locate OPF path via META-INF/container.xml
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    throw new Error('无效的 EPUB 文件（缺少 container.xml）');
  }
  const containerXml = await containerFile.async('text');
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfile = containerDoc.querySelector('rootfile');
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('无效的 EPUB 文件（未找到 OPF 清单）');
  }

  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error('无法读取 EPUB OPF 清单');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const opfXml = await opfFile.async('text');
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');

  const title =
    opfDoc.querySelector('metadata title, dc\\:title, title')?.textContent?.trim() || '未命名电子书';
  const author =
    opfDoc.querySelector('metadata creator, dc\\:creator, creator')?.textContent?.trim() || undefined;

  // 2. Build manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  opfDoc.querySelectorAll('manifest item').forEach((item) => {
    const id = item.getAttribute('id') || '';
    const href = item.getAttribute('href') || '';
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    if (id && href) manifest.set(id, { href, mediaType, properties });
  });

  // 3. Extract cover image if present
  let coverDataUrl: string | undefined;
  let coverHref: string | undefined;
  const metaCover = opfDoc.querySelector('metadata meta[name="cover"]')?.getAttribute('content');
  if (metaCover && manifest.has(metaCover)) {
    coverHref = manifest.get(metaCover)?.href;
  }
  if (!coverHref) {
    for (const item of manifest.values()) {
      if (item.properties.includes('cover-image') || /cover.*\.(jpe?g|png|webp)$/i.test(item.href)) {
        coverHref = item.href;
        break;
      }
    }
  }
  if (coverHref) {
    const coverPath = resolveZipPath(opfDir, coverHref);
    const coverEntry = zip.file(coverPath);
    if (coverEntry) {
      const b64 = await coverEntry.async('base64');
      coverDataUrl = `data:${mimeFromPath(coverPath)};base64,${b64}`;
    }
  }

  if (!includeChapters) {
    return { title, author, coverDataUrl, chapters: [] };
  }

  // 4. Parse NCX / Nav titles map (href -> title)
  const navTitleMap = new Map<string, string>();
  const ncxItem = Array.from(manifest.values()).find(
    (m) => m.mediaType === 'application/x-dtbncx+xml' || m.href.endsWith('.ncx')
  );
  if (ncxItem) {
    const ncxEntry = zip.file(resolveZipPath(opfDir, ncxItem.href));
    if (ncxEntry) {
      const ncxDoc = parser.parseFromString(await ncxEntry.async('text'), 'application/xml');
      ncxDoc.querySelectorAll('navPoint').forEach((np) => {
        const label = np.querySelector('navLabel text')?.textContent?.trim();
        const src = np.querySelector('content')?.getAttribute('src');
        if (label && src) {
          const norm = resolveZipPath(opfDir, src);
          if (!navTitleMap.has(norm)) navTitleMap.set(norm, label);
        }
      });
    }
  }

  // 5. Read spine chapters in order
  const spineItems = Array.from(opfDoc.querySelectorAll('spine itemref'));
  const chapters: EpubChapter[] = [];

  for (const ref of spineItems) {
    const idref = ref.getAttribute('idref');
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;
    const chapPath = resolveZipPath(opfDir, item.href);
    const chapEntry = zip.file(chapPath);
    if (!chapEntry) continue;

    const rawXhtml = await chapEntry.async('text');
    const htmlDoc = parser.parseFromString(rawXhtml, 'text/html');
    const body = htmlDoc.body;
    if (!body) continue;

    // Resolve embedded images to base64 data URLs
    const chapDir = chapPath.includes('/') ? chapPath.slice(0, chapPath.lastIndexOf('/')) : '';
    const imgs = Array.from(body.querySelectorAll('img, image'));
    for (const img of imgs) {
      const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
      if (!src || src.startsWith('data:') || src.startsWith('http')) continue;
      const imgPath = resolveZipPath(chapDir, src);
      const imgEntry = zip.file(imgPath);
      if (imgEntry) {
        const b64 = await imgEntry.async('base64');
        img.setAttribute('src', `data:${mimeFromPath(imgPath)};base64,${b64}`);
      }
    }

    const headingTitle =
      navTitleMap.get(chapPath) ||
      body.querySelector('h1, h2, h3, title')?.textContent?.trim() ||
      `第 ${chapters.length + 1} 章`;

    const plainText = (body.textContent || '').replace(/\s+/g, ' ').trim();
    if (!plainText && imgs.length === 0) continue;

    chapters.push({
      index: chapters.length,
      id: idref,
      title: headingTitle.slice(0, 60),
      html: DOMPurify.sanitize(body.innerHTML),
      plainText,
    });
  }

  return { title, author, coverDataUrl, chapters };
}
