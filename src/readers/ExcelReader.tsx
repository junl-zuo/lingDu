import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, Search, X } from 'lucide-react';
import {
  THEME_STYLES,
  type BookDocument,
  type ReaderSettings,
  type SearchMatch,
  type TocItem,
} from '../types/reader';

interface SheetModel {
  name: string;
  headers: string[];
  rows: string[][];
}

interface ExcelReaderProps {
  doc: BookDocument;
  settings: ReaderSettings;
  searchQuery: string;
  jumpTarget: { sheetName?: string; rowIndex?: number; anchorId?: string; nonce: number } | null;
  onTocReady: (toc: TocItem[]) => void;
  onSearchResults: (results: SearchMatch[]) => void;
  onProgressChange: (
    progress: number,
    position: BookDocument['position'],
    excerpt: string
  ) => void;
}

export const ExcelReader: React.FC<ExcelReaderProps> = ({
  doc,
  settings,
  searchQuery,
  jumpTarget,
  onTocReady,
  onSearchResults,
  onProgressChange,
}) => {
  const [sheets, setSheets] = useState<SheetModel[]>([]);
  const [activeSheet, setActiveSheet] = useState('');
  const [filterText, setFilterText] = useState('');
  const [filterCol, setFilterCol] = useState<number>(-1);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedCell, setSelectedCell] = useState<{
    colName: string;
    rowNum: number;
    value: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = THEME_STYLES[settings.theme];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    doc.data
      .arrayBuffer()
      .then((buf) => {
        if (!active) return;
        const wb = XLSX.read(buf, { type: 'array' });
        const parsedSheets: SheetModel[] = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
            header: 1,
            defval: '',
          });
          const maxCols = aoa.reduce((m, row) => Math.max(m, row.length), 0);
          const firstRow = aoa[0] || [];
          const headers = Array.from({ length: maxCols }, (_, i) => {
            const val = String(firstRow[i] ?? '').trim();
            return val || XLSX.utils.encode_col(i);
          });
          const rows = aoa.slice(1).map((row) =>
            Array.from({ length: maxCols }, (_, i) => String(row[i] ?? ''))
          );
          return { name, headers, rows };
        });

        setSheets(parsedSheets);
        const initialSheet =
          doc.position?.sheetName && parsedSheets.some((s) => s.name === doc.position?.sheetName)
            ? doc.position.sheetName
            : parsedSheets[0]?.name || '';
        setActiveSheet(initialSheet);

        onTocReady(
          parsedSheets.map((s) => ({
            id: `sheet-${s.name}`,
            title: `工作表：${s.name} (${s.rows.length} 行)`,
            level: 1,
            anchorId: s.name,
          }))
        );
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Excel / CSV 解析失败');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [doc.id]);

  // Global sidebar search across all sheets
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || sheets.length === 0) {
      onSearchResults([]);
      return;
    }
    const matches: SearchMatch[] = [];
    for (const sheet of sheets) {
      sheet.rows.forEach((row, rIdx) => {
        if (matches.length >= 80) return;
        const hit = row.find((cell) => cell.toLowerCase().includes(q));
        if (hit !== undefined) {
          matches.push({
            id: `xls-${sheet.name}-${rIdx}`,
            label: `${sheet.name} · 第 ${rIdx + 2} 行`,
            snippet: row.filter(Boolean).join(' | ').slice(0, 90),
            sheetName: sheet.name,
            rowIndex: rIdx,
          });
        }
      });
    }
    onSearchResults(matches);
  }, [searchQuery, sheets]);

  // Handle jump target from TOC or search
  useEffect(() => {
    if (!jumpTarget) return;
    const targetSheet = jumpTarget.sheetName || jumpTarget.anchorId;
    if (targetSheet && sheets.some((s) => s.name === targetSheet)) {
      setActiveSheet(targetSheet);
      setSortCol(null);
      setFilterCol(-1);
    }
  }, [jumpTarget?.nonce]);

  const currentSheet = useMemo(
    () => sheets.find((s) => s.name === activeSheet) || sheets[0] || null,
    [sheets, activeSheet]
  );

  // Report progress based on active sheet index
  useEffect(() => {
    if (!currentSheet || sheets.length === 0) return;
    const idx = sheets.findIndex((s) => s.name === currentSheet.name);
    const pct = ((idx + 1) / sheets.length) * 100;
    onProgressChange(
      pct,
      { sheetName: currentSheet.name, totalPages: sheets.length },
      `工作表：${currentSheet.name}`
    );
  }, [currentSheet?.name, sheets.length]);

  const processedRows = useMemo(() => {
    if (!currentSheet) return [];
    const q = (filterText || searchQuery).trim().toLowerCase();
    let list = currentSheet.rows.map((cells, origIdx) => ({ cells, origIdx }));

    if (q) {
      list = list.filter(({ cells }) => {
        if (filterCol >= 0) {
          return (cells[filterCol] || '').toLowerCase().includes(q);
        }
        return cells.some((c) => c.toLowerCase().includes(q));
      });
    }

    if (sortCol !== null) {
      list = [...list].sort((a, b) => {
        const av = a.cells[sortCol] ?? '';
        const bv = b.cells[sortCol] ?? '';
        const an = Number(av.replace(/[,%¥$]/g, ''));
        const bn = Number(bv.replace(/[,%¥$]/g, ''));
        let cmp = 0;
        if (av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) {
          cmp = an - bn;
        } else {
          cmp = av.localeCompare(bv, 'zh-CN', { numeric: true });
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return list;
  }, [currentSheet, filterText, searchQuery, filterCol, sortCol, sortDir]);

  const handleSort = (colIdx: number) => {
    if (sortCol === colIdx) {
      if (sortDir === 'asc') setSortDir('desc');
      else setSortCol(null);
    } else {
      setSortCol(colIdx);
      setSortDir('asc');
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-sm" style={{ color: t.muted }}>
        正在解析 Excel 工作簿...
      </div>
    );
  }

  if (error || !currentSheet) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-sm text-rose-500">
        {error || '工作簿为空'}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ backgroundColor: t.bg, color: t.text }}>
      {/* Sheet Filter & Sort Bar */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ backgroundColor: t.surface, borderColor: t.border }}
      >
        <div className="relative flex-1 min-w-[160px] max-w-xs">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
            style={{ color: t.muted }}
          />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="在当前表格中筛选..."
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
          />
          {filterText && (
            <button
              onClick={() => setFilterText('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <Filter className="w-3.5 h-3.5" style={{ color: t.muted }} />
          <select
            value={filterCol}
            onChange={(e) => setFilterCol(Number(e.target.value))}
            className="px-2 py-1.5 rounded-lg border text-xs focus:outline-none"
            style={{ backgroundColor: t.bg, borderColor: t.border, color: t.text }}
          >
            <option value={-1}>全部列</option>
            {currentSheet.headers.map((h, i) => (
              <option key={i} value={i}>
                仅筛「{h}」
              </option>
            ))}
          </select>
        </div>

        <div className="text-[11px] ml-auto font-mono" style={{ color: t.muted }}>
          显示 {processedRows.length} / {currentSheet.rows.length} 行 · {currentSheet.headers.length} 列
        </div>
      </div>

      {/* Data Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead className="sticky top-0 z-10">
            <tr style={{ backgroundColor: t.surface }}>
              <th
                className="px-3 py-2.5 border-b border-r text-center font-mono text-[11px] w-12 select-none"
                style={{ borderColor: t.border, color: t.muted }}
              >
                #
              </th>
              {currentSheet.headers.map((header, colIdx) => {
                const isSorted = sortCol === colIdx;
                return (
                  <th
                    key={colIdx}
                    onClick={() => handleSort(colIdx)}
                    className="px-3 py-2.5 border-b border-r text-left font-semibold cursor-pointer select-none whitespace-nowrap hover:opacity-80 transition-opacity"
                    style={{ borderColor: t.border }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{header}</span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {processedRows.map(({ cells, origIdx }, visualIdx) => (
              <tr
                key={origIdx}
                className="transition-colors"
                style={{
                  backgroundColor: visualIdx % 2 === 1 ? `${t.border}28` : 'transparent',
                }}
              >
                <td
                  className="px-3 py-2 border-b border-r text-center font-mono text-[11px]"
                  style={{ borderColor: t.border, color: t.muted }}
                >
                  {origIdx + 2}
                </td>
                {cells.map((val, cIdx) => (
                  <td
                    key={cIdx}
                    onClick={() =>
                      setSelectedCell({
                        colName: currentSheet.headers[cIdx],
                        rowNum: origIdx + 2,
                        value: val,
                      })
                    }
                    className="px-3 py-2 border-b border-r max-w-[260px] truncate cursor-pointer hover:bg-blue-500/10"
                    style={{ borderColor: t.border }}
                    title={val}
                  >
                    {val}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cell Inspector Bar (helpful on phone screens for long cells) */}
      {selectedCell && (
        <div
          className="px-4 py-2 border-t flex items-center justify-between gap-3 text-xs shrink-0"
          style={{ backgroundColor: t.surface, borderColor: t.border }}
        >
          <div className="min-w-0 flex-1">
            <span className="font-semibold mr-2" style={{ color: t.accent }}>
              [{selectedCell.colName} · 第 {selectedCell.rowNum} 行]
            </span>
            <span className="break-all">{selectedCell.value || '（空单元格）'}</span>
          </div>
          <button
            onClick={() => setSelectedCell(null)}
            className="p-1 rounded hover:bg-slate-500/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Multi-Sheet Bottom Tabs */}
      <div
        className="px-3 py-2 border-t flex items-center gap-1.5 overflow-x-auto shrink-0 safe-bottom"
        style={{ backgroundColor: t.surface, borderColor: t.border }}
      >
        {sheets.map((s) => {
          const active = s.name === currentSheet.name;
          return (
            <button
              key={s.name}
              onClick={() => {
                setActiveSheet(s.name);
                setSortCol(null);
                setFilterCol(-1);
                setSelectedCell(null);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors"
              style={{
                backgroundColor: active ? t.accent : t.bg,
                color: active ? '#ffffff' : t.text,
              }}
            >
              {s.name}
            </button>
          );
        })}
      </div>
    </div>
  );
};
