import * as XLSX from 'xlsx';
import { addDocumentFromBlob, db } from '../db/database';

const SAMPLE_TXT = `第一章 墨韵初开

深秋的江南，细雨如丝。青石板路被雨水洗得发亮，路旁的桂花树在微风中轻轻摇曳，空气里弥漫着淡淡的幽香。

书房之内，一盏暖黄色的台灯静静亮着。案头上放着几卷线装旧书，旁边是一台轻薄的平板电脑。数字时代的阅读，不再受限于纸张的重量，却依然可以保留纸墨般的温润质感。

“无论是在地铁通勤的手机屏幕上，还是在书桌前的平板双栏视图里，好的阅读器都应该让文字成为唯一的主角。”林墨在笔记本上写下这句话。

他轻轻滑动屏幕，切换至护眼绿主题，又将字号调大了一档。行距舒展，段落分明，长篇文字读起来毫不费力。

第二章 跨端之境

在移动设备百花齐放的今天，人们常常在多个终端之间流转：手机适合碎片时间翻阅小说与新闻，平板则更适合深度批注 PDF、查阅 Word 报告以及分析 Excel 表格。

灵读（LingDu）作为「灵笔（LingBi）」的姊妹产品，为此而生：
1. 手机端采用专注单栏设计与底部便捷操作栏，单手也能轻松翻页、加书签。
2. 平板端自动展开双栏布局，左侧展示大纲目录或书架列表，右侧呈现沉浸式正文内容。
3. 支持 TXT 自动分章、Markdown 语法高亮、PDF 高清渲染、Word 排版还原以及 Excel 多工作表筛选排序。

第三章 知识沉淀

阅读不止于浏览，更在于思考与沉淀。

当你读到一段触动心弦的文字，只需选中文本即可高亮标记，并随手写下批注感想。无论是技术文档的关键结论，还是文学作品的精彩隐喻，都会保存在本地 IndexedDB 知识库中，离线也能随时回溯与全文检索。

窗外雨声渐歇，东方泛起微白。新的一章，才刚刚开始。`;

const SAMPLE_MD = `# 灵读（LingDu）使用指南

欢迎使用 **灵读（LingDu）** —— 「灵笔（LingBi）」的姊妹阅读产品，专为 **iOS（手机/平板）** 与 **Android（手机/平板）** 打造的跨平台全格式离线文档阅读器。

## 核心支持格式

| 格式 | 扩展名 | 特色阅读能力 |
| :--- | :--- | :--- |
| 纯文本 | \`.txt\` | 自动章节识别、分页/滚动双模式、高亮批注 |
| Markdown | \`.md\` | GFM 表格与任务列表、代码高亮、标题大纲 |
| PDF 文档 | \`.pdf\` | 高清缩放、连续/单页视图、内置目录与全文搜索 |
| Word 文档 | \`.docx\` | 语义排版还原、标题大纲导航、批注检索 |
| Excel 表格 | \`.xlsx / .xls / .csv\` | 多 Sheet 切换、表头排序、关键词筛选与列过滤 |

## 平板与手机自适应体验

- **平板横屏/宽屏（≥ 1024px）**：自动启用双栏模式，左侧可固定展示**目录大纲 / 书签批注 / 书架列表**，右侧全幅阅读。
- **手机竖屏（< 1024px）**：自动切换为沉浸式单栏视图，顶部简洁工具栏 + 底部抽屉面板。

## 三种文件导入方式

1. **本地文件导入**：点击右上角「导入」按钮或直接拖拽文件到书架。
2. **链接导入**：粘贴任意公开的 TXT / Markdown / PDF / DOCX / XLSX 链接直接抓取并离线缓存。
3. **局域网 Wi-Fi 传书**：启动本地传书服务后，在同一 Wi-Fi 下用电脑浏览器访问提示地址即可一键推送文档到手机/平板。

## 代码块渲染示例

\`\`\`typescript
interface ReaderCapabilities {
  platforms: ('iOS' | 'iPadOS' | 'Android Phone' | 'Android Tablet')[];
  formats: ('txt' | 'md' | 'pdf' | 'docx' | 'xlsx')[];
  offlineReady: boolean;
}

const lingDu: ReaderCapabilities = {
  platforms: ['iOS', 'iPadOS', 'Android Phone', 'Android Tablet'],
  formats: ['txt', 'md', 'pdf', 'docx', 'xlsx'],
  offlineReady: true,
};
\`\`\`

> **提示**：在正文区域选中任意文字，即可弹出高亮与批注工具条；点击右上角搜索图标可进行全文关键词检索。
`;

function createSampleExcelBlob(): Blob {
  const wb = XLSX.utils.book_new();

  const salesData = [
    ['季度', '区域', '产品线', '销售额(万元)', '同比增长', '状态'],
    ['2026 Q1', '华东区', '电子书阅读器', 428.5, '+18.4%', '已完成'],
    ['2026 Q1', '华南区', '平板手写笔', 312.0, '+12.1%', '已完成'],
    ['2026 Q1', '华北区', '云端同步会员', 195.8, '+34.6%', '超额完成'],
    ['2026 Q2', '华东区', '电子书阅读器', 486.2, '+21.0%', '已完成'],
    ['2026 Q2', '西南区', '平板手写笔', 245.5, '+9.8%', '进行中'],
    ['2026 Q2', '华南区', '云端同步会员', 268.0, '+41.2%', '超额完成'],
    ['2026 Q3', '华北区', '电子书阅读器', 510.4, '+15.7%', '已完成'],
    ['2026 Q3', '华东区', '云端同步会员', 339.0, '+45.0%', '超额完成'],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(salesData);
  XLSX.utils.book_append_sheet(wb, ws1, '季度销售明细');

  const deviceData = [
    ['设备类型', '屏幕尺寸', '推荐布局', '支持手势', '离线缓存'],
    ['iPhone', '6.1" - 6.9"', '单栏沉浸式', '滑动翻页 / 边缘返回', '支持'],
    ['iPad', '10.9" - 13"', '左侧目录 + 右侧阅读双栏', '分屏多任务 / 键盘快捷键', '支持'],
    ['Android 手机', '6.3" - 6.8"', '单栏沉浸式', '音量键 / 滑动翻页', '支持'],
    ['Android 平板', '11" - 14.6"', '左侧目录 + 右侧阅读双栏', '触控笔批注 / 分屏', '支持'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(deviceData);
  XLSX.utils.book_append_sheet(wb, ws2, '终端适配清单');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/** Generate a minimal valid 2-page PDF document with ASCII text for instant testing */
function createSamplePdfBlob(): Blob {
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
  );
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

  const stream1 =
    'BT\n/F1 24 Tf\n60 760 Td\n(LingDu PDF Engine Demo) Tj\n' +
    '/F1 13 Tf\n0 -40 Td\n(Page 1 of 2 - Sister Product of LingBi for iOS & Android) Tj\n' +
    '0 -28 Td\n(Supports continuous scroll, single-page view, zoom controls,) Tj\n' +
    '0 -22 Td\n(full-text search, bookmarks, and responsive tablet split-view.) Tj\n' +
    '0 -40 Td\n(Try zooming in/out, searching "LingDu", or adding a bookmark!) Tj\nET';
  objects.push(`5 0 obj\n<< /Length ${stream1.length} >>\nstream\n${stream1}\nendstream\nendobj\n`);

  objects.push(
    '6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>\nendobj\n'
  );
  const stream2 =
    'BT\n/F1 20 Tf\n60 760 Td\n(Page 2: Architecture Overview) Tj\n' +
    '/F1 13 Tf\n0 -36 Td\n(1. Built with React, TypeScript, Tailwind CSS and Capacitor.) Tj\n' +
    '0 -24 Td\n(2. Powered by PDF.js, SheetJS (Excel), Mammoth (Word), and Marked.) Tj\n' +
    '0 -24 Td\n(3. Local offline persistence via IndexedDB (Dexie).) Tj\n' +
    '0 -24 Td\n(4. Supports local import, URL import, and LAN Wi-Fi book transfer.) Tj\nET';
  objects.push(`7 0 obj\n<< /Length ${stream2.length} >>\nstream\n${stream2}\nendstream\nendobj\n`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

function createSampleLingBiBookBlob(): Blob {
  const now = Date.now();
  const bundle = {
    format: 'voicescribe-book-backup-v1' as const,
    exportedAt: now,
    book: {
      id: 'book_sample_lingbi_01',
      scenarioId: 'novel',
      name: '青云问道录',
      createdAt: now - 86400000 * 7,
      updatedAt: now,
      volumes: [
        { id: 'vol_1', name: '第一卷 · 初入山门', createdAt: now - 86400000 * 7 },
        { id: 'vol_2', name: '第二卷 · 剑气东来', createdAt: now - 86400000 * 2 },
      ],
      storyBible: {
        glossary: '青云宗, 灵火剑, 问心台, 墨渊城, 九霄灵脉',
        outline:
          '少年林墨出身江南小城，偶得一缕上古灵火，入青云宗修行。第一卷写山门试炼与同门羁绊；第二卷写墨渊城异变，揭开三百年前宗门旧案。',
        characters: [
          {
            id: 'ch_1',
            name: '林墨',
            role: 'protagonist',
            relationToProtagonist: '主角本人',
            traits: '沉稳、重情、外柔内刚',
            notes: '身怀一缕青紫灵火，对文字与剑意皆有极高悟性，惯用一把青竹木剑。',
          },
          {
            id: 'ch_2',
            name: '苏清欢',
            role: 'major',
            relationToProtagonist: '同门师姐 / 挚友',
            traits: '明朗、毒舌、护短',
            notes: '青云宗藏书阁守阁弟子，精通阵法与古籍考据，常替林墨化解危机。',
          },
          {
            id: 'ch_3',
            name: '沈长风',
            role: 'supporting',
            relationToProtagonist: '剑阁长老 / 授业恩师',
            traits: '寡言、深沉、严苛',
            notes: '三十年前一剑断江的传奇人物，如今隐居剑阁三层，似乎知晓灵火来历。',
          },
        ],
        worldEntries: [
          {
            id: 'we_1',
            name: '青云宗',
            category: 'faction',
            description: '东洲三大正道宗门之首，依九霄灵脉而建，以剑道与符箓闻名。',
          },
          {
            id: 'we_2',
            name: '问心台',
            category: 'place',
            description: '青云宗外门试炼之地，石阶九百九十九级，踏上者心念皆映于云海。',
          },
          {
            id: 'we_3',
            name: '灵火境',
            category: 'system',
            description: '修行境界分为引气、凝火、化剑、通玄四境，每境分初、中、高三阶。',
          },
        ],
        plotEvents: [
          { id: 'pe_1', summary: '林墨在问心台触发青紫灵火，被沈长风破格收入剑阁。' },
        ],
        foreshadows: [
          { id: 'fs_1', text: '林墨玉佩内侧刻着半枚墨渊城古印，尚未揭示身世。', resolved: false },
          { id: 'fs_2', text: '藏书阁第七层禁书《灵火纪》缺了最后三页。', resolved: false },
          { id: 'fs_3', text: '外门大比中苏清欢赠予林墨的护身符已完成铺垫。', resolved: true },
        ],
        autoExtract: true,
      },
    },
    sessions: [
      {
        id: 'sess_sample_1',
        bookId: 'book_sample_lingbi_01',
        volumeId: 'vol_1',
        title: '第1章 雨夜登阶',
        createdAt: now - 86400000 * 6,
        updatedAt: now - 86400000 * 5,
        order: 1,
        chapterStatus: 'final',
        fullText:
          '深秋的夜雨落在青石阶上，溅起一层细碎的白雾。林墨攥紧衣襟，抬头望向没入云海的问心台。\n\n石阶共有九百九十九级，每往上一步，山风便冷上一分。身旁的几位外门弟子早已气喘吁吁，唯独他胸口那枚温热的旧玉佩，在雨夜里隐隐透出一丝青紫微光。\n\n“撑不住就趁早下山，青云宗不留半途而废之人。”高台之上，一袭青衫的苏清欢撑着油纸伞俯视众人，语气虽冷，眉眼间却藏着几分打量。\n\n林墨没有答话，只将背上的青竹剑往上提了提，一步踏上第九百级石阶。刹那间，云海翻涌，一缕极淡的灵火顺着他的指尖悄然燃起。',
        segments: [],
      },
      {
        id: 'sess_sample_2',
        bookId: 'book_sample_lingbi_01',
        volumeId: 'vol_1',
        title: '第2章 藏书阁旧卷',
        createdAt: now - 86400000 * 4,
        updatedAt: now - 86400000 * 3,
        order: 2,
        chapterStatus: 'final',
        fullText:
          '三日后，林墨被分入剑阁洒扫，闲暇时常去藏书阁翻阅旧籍。\n\n阁中檀香袅袅，书架高逾三丈。苏清欢正坐在窗边整理残卷，见他进来，随手丢过一册泛黄的线装本：“沈长老让我转交给你的，看完记得放回原处。”\n\n林墨接过一看，封皮上写着三个苍劲古字——《灵火纪》。翻至末页，却见最后三页被人整齐撕去，只在装订线旁残留着半道焦黑的剑痕。\n\n“这几页去哪了？”他抬眸问道。\n\n苏清欢合上手中书卷，神色少见地凝重起来：“三十年前墨渊城那一夜之后，便没人再见过。”',
        segments: [],
      },
      {
        id: 'sess_sample_3',
        bookId: 'book_sample_lingbi_01',
        volumeId: 'vol_2',
        title: '第3章 剑阁问剑',
        createdAt: now - 86400000 * 2,
        updatedAt: now - 86400000,
        order: 3,
        chapterStatus: 'revising',
        fullText:
          '晨雾未散，剑阁三层的木窗半掩。沈长风负手立于檐下，望着院中练剑的少年。\n\n“你的剑太顺了。”老者忽然开口，声音低沉如钟，“顺则无锋，遇强则折。墨渊城此行凶险，若只凭这点温吞剑意，连城门都进不去。”\n\n林墨收剑行礼，额角汗珠顺着下颌滑落：“请长老指点。”\n\n沈长风并指为剑，轻轻一点。院中一片枯叶应声而起，竟在半空中划出一道凌厉的弧光，将林墨手中青竹剑的剑穗齐齐斩断。',
        segments: [],
      },
      {
        id: 'sess_sample_4',
        bookId: 'book_sample_lingbi_01',
        volumeId: 'vol_2',
        title: '第4章 墨渊启程',
        createdAt: now - 3600000 * 6,
        updatedAt: now - 3600000,
        order: 4,
        chapterStatus: 'draft',
        fullText:
          '次日拂晓，山门钟声三响。林墨与苏清欢并肩立于石桥畔，身后是云雾缭绕的青云主峰，身前则是通往墨渊城的官道。\n\n“东西都带齐了？”苏清欢拍了拍腰间阵盘，“到了墨渊城可别一个人乱闯，那里的夜雾比问心台邪门得多。”\n\n林墨点头一笑，掌心青紫灵火一闪而逝：“走吧，新的一卷才刚刚开始。”',
        segments: [],
      },
    ],
  };

  return new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
}

let seedingPromise: Promise<void> | null = null;

export async function seedSampleDocumentsIfEmpty(): Promise<void> {
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    const existing = await db.documents.toArray();

    // Seed sample LingBi creator book & voice draft once if user has no vsbook yet
    const hasVsBook = existing.some((d) => d.format === 'vsbook');
    const sampleVsBookKey = 'lingdu_sample_vsbook_seeded_v1';
    if (!hasVsBook && !localStorage.getItem(sampleVsBookKey)) {
      await addDocumentFromBlob({
        fileName: '青云问道录.vsbook.json',
        blob: createSampleLingBiBookBlob(),
        source: 'sample',
        formatOverride: 'vsbook',
      });
      const draftCount = await db.voiceDrafts.count();
      if (draftCount === 0) {
        const now = Date.now();
        await db.voiceDrafts.add({
          id: 'draft_sample_lingbi_01',
          bookId: 'book_sample_lingbi_01',
          bookName: '青云问道录',
          chapterTitle: '第5章 墨渊夜雾（口述原文示例）',
          paragraphs: [
            '两人走了一整天，天黑之前终于看到了墨渊城的城墙，城墙特别高，上面全是青苔，看起来起码有几百年历史了。',
            '城门口挂着两盏青色的灯笼，风一吹就晃来晃去，苏清欢压低声音说这灯笼是用灵石点的，专门防夜雾里的东西靠近。',
          ],
          createdAt: now,
          updatedAt: now,
        });
      }
      localStorage.setItem(sampleVsBookKey, '1');
    }

    // Deduplicate any accidental StrictMode duplicate sample docs
    if (existing.length > 0) {
      const seenSampleNames = new Set<string>();
      for (const doc of existing) {
        if (doc.source === 'sample') {
          if (seenSampleNames.has(doc.fileName)) {
            await db.documents.delete(doc.id);
          } else {
            seenSampleNames.add(doc.fileName);
          }
        }
      }
      return;
    }

    await addDocumentFromBlob({
      fileName: '灵读使用指南.md',
      blob: new Blob([SAMPLE_MD], { type: 'text/markdown;charset=utf-8' }),
      source: 'sample',
      formatOverride: 'md',
    });

    await addDocumentFromBlob({
      fileName: '江南秋雨录（分章示例）.txt',
      blob: new Blob([SAMPLE_TXT], { type: 'text/plain;charset=utf-8' }),
      source: 'sample',
      formatOverride: 'txt',
    });

    await addDocumentFromBlob({
      fileName: '2026业务数据与终端适配.xlsx',
      blob: createSampleExcelBlob(),
      source: 'sample',
      formatOverride: 'xlsx',
    });

    await addDocumentFromBlob({
      fileName: 'LingDu-PDF-Demo.pdf',
      blob: createSamplePdfBlob(),
      source: 'sample',
      formatOverride: 'pdf',
    });
  })();

  return seedingPromise;
}
