import React, { useState } from 'react';
import { Check, Headphones, Highlighter, X } from 'lucide-react';
import type { HighlightColor } from '../types/reader';

interface SelectionToolbarProps {
  selectedText: string;
  onSave: (color: HighlightColor, note: string) => void;
  onStartTtsFromHere?: (text: string) => void;
  onDismiss: () => void;
}

const COLORS: { id: HighlightColor; bg: string; ring: string }[] = [
  { id: 'amber', bg: 'bg-amber-400', ring: 'ring-amber-500' },
  { id: 'emerald', bg: 'bg-emerald-400', ring: 'ring-emerald-500' },
  { id: 'sky', bg: 'bg-sky-400', ring: 'ring-sky-500' },
  { id: 'rose', bg: 'bg-rose-400', ring: 'ring-rose-500' },
];

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  selectedText,
  onSave,
  onStartTtsFromHere,
  onDismiss,
}) => {
  const [color, setColor] = useState<HighlightColor>('amber');
  const [note, setNote] = useState('');

  if (!selectedText) return null;

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-md rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 p-3.5 space-y-2.5 safe-bottom">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
          <Highlighter className="w-4 h-4" />
          <span>添加高亮与批注</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onStartTtsFromHere && (
            <button
              onClick={() => onStartTtsFromHere(selectedText)}
              className="px-2.5 py-1 rounded-lg bg-violet-600/90 hover:bg-violet-500 text-[11px] font-semibold text-white flex items-center gap-1 active:scale-95 transition-transform"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>从这里听</span>
            </button>
          )}
          <button onClick={onDismiss} className="p-1 rounded hover:bg-slate-800">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>

      <p className="text-xs text-slate-300 line-clamp-2 italic border-l-2 border-amber-400 pl-2">
        “{selectedText}”
      </p>

      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c.id}
              onClick={() => setColor(c.id)}
              className={`w-6 h-6 rounded-full ${c.bg} transition-transform ${
                color === c.id ? `scale-110 ring-2 ring-offset-2 ring-offset-slate-900 ${c.ring}` : 'opacity-75'
              }`}
              aria-label={c.id}
            />
          ))}
        </div>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="写一句批注（可选）..."
          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-slate-800 border border-slate-700 text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
        <button
          onClick={() => {
            onSave(color, note.trim());
            setNote('');
          }}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold flex items-center gap-1 shrink-0"
        >
          <Check className="w-3.5 h-3.5" />
          <span>保存</span>
        </button>
      </div>
    </div>
  );
};
