import { useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import type { ExamSkin, Question, QuestionResponse } from '../../types/exam';
import { NatKeypad } from './NatKeypad';

interface QuestionCardContentProps {
  question: Question;
  response: QuestionResponse;
  skin: ExamSkin;
  onSelectMcq: (optionId: string) => void;
  onToggleMsq: (optionId: string) => void;
  onChangeNat: (value: string) => void;
  /** Default image zoom percentage */
  initialZoom?: number;
  /** Extra prominence for TCS-iON / PDF cards */
  emphasizeZoom?: boolean;
}

export function QuestionCardContent({
  question,
  response,
  skin,
  onSelectMcq,
  onToggleMsq,
  onChangeNat,
  initialZoom = 100,
  emphasizeZoom = false,
}: QuestionCardContentProps) {
  const [zoom, setZoom] = useState(initialZoom);

  const options =
    question.options && question.options.length > 0
      ? question.options
      : question.type !== 'NAT'
        ? [
            { id: 'A', text: 'Option A' },
            { id: 'B', text: 'Option B' },
            { id: 'C', text: 'Option C' },
            { id: 'D', text: 'Option D' },
          ]
        : [];

  return (
    <div className="space-y-4">
      {/* Text Question */}
      {question.text && (
        <div className="whitespace-pre-line text-[15px] leading-relaxed text-slate-900 sm:text-base">
          {question.text}
        </div>
      )}

      {/* Optional Code Block */}
      {question.codeBlock && (
        <pre className="overflow-x-auto rounded border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 sm:text-sm">
          {question.codeBlock}
        </pre>
      )}

      {/* Cropped PDF Question Image with Smooth Zoom Controls */}
      {question.imageDataUrl && (
        <div className="rounded-md border border-slate-300 bg-white">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 ${
              emphasizeZoom ? 'bg-blue-50/70' : 'bg-slate-50'
            }`}
          >
            <span className="text-[11px] font-medium text-slate-600">
              {question.pdfMeta?.isScannedFallback
                ? `Scanned Page ${question.pdfMeta.pageNumber}`
                : question.pdfMeta
                  ? `PDF Page ${question.pdfMeta.pageNumber} • Col ${question.pdfMeta.column + 1}`
                  : 'Question Image'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 20))}
                title="Zoom Out"
                className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center font-mono text-xs font-semibold text-slate-700">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(240, z + 20))}
                title="Zoom In"
                className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                title="Reset Zoom"
                className="ml-1 flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setZoom(150)}
                title="Zoom 150%"
                className="hidden items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 sm:flex"
              >
                <Maximize2 className="h-3 w-3" />
                150%
              </button>
            </div>
          </div>
          <div className="exam-scroll max-h-[52vh] overflow-auto bg-white p-3">
            <img
              src={question.imageDataUrl}
              alt={`Question ${question.number}`}
              draggable={false}
              style={{ width: `${zoom}%`, maxWidth: 'none' }}
              className="mx-auto block h-auto rounded-sm transition-[width] duration-150"
            />
          </div>
        </div>
      )}

      {/* Answer Input Area */}
      {question.type === 'NAT' ? (
        <NatKeypad
          value={response.numericalAnswer ?? ''}
          onChange={onChangeNat}
          skin={skin}
        />
      ) : (
        <div className="space-y-2 pt-1">
          {question.type === 'MSQ' && (
            <p className="text-xs font-semibold text-indigo-700">
              Multiple Select Question — Select ALL correct options (No negative marking)
            </p>
          )}
          <div className={question.imageDataUrl ? 'grid grid-cols-2 gap-2 sm:grid-cols-4' : 'space-y-2'}>
            {options.map((opt) => {
              const isSelected =
                question.type === 'MSQ'
                  ? (response.selectedOptions ?? []).includes(opt.id)
                  : response.selectedOption === opt.id;

              const selectedStyle =
                skin === 'tcs-ion'
                  ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-400'
                  : skin === 'gate'
                    ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-400'
                    : 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-400';

              return (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm transition ${
                    isSelected
                      ? selectedStyle
                      : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type={question.type === 'MSQ' ? 'checkbox' : 'radio'}
                    name={`q-${question.id}`}
                    checked={isSelected}
                    onChange={() =>
                      question.type === 'MSQ' ? onToggleMsq(opt.id) : onSelectMcq(opt.id)
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-blue-700"
                  />
                  <span className="leading-snug text-slate-900">
                    <span className="font-bold">{opt.id})</span>{' '}
                    {!question.imageDataUrl || opt.text !== `Option ${opt.id}` ? opt.text : ''}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
