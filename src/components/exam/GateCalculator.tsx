import { useRef, useState } from 'react';
import { GripHorizontal, Minus, X } from 'lucide-react';
import {
  createInitialCalculatorState,
  pressBackspace,
  pressBinaryOp,
  pressClearAll,
  pressClearEntry,
  pressCloseParen,
  pressConstant,
  pressDecimal,
  pressDigit,
  pressEquals,
  pressExpNotation,
  pressMemory,
  pressOpenParen,
  pressToggleSign,
  pressUnaryOp,
  toggleAngleMode,
  type CalculatorState,
} from '../../lib/calculator';

interface GateCalculatorProps {
  onClose: () => void;
  state?: CalculatorState;
  onStateChange?: (next: CalculatorState) => void;
}

export function GateCalculator({ onClose, state: controlledState, onStateChange }: GateCalculatorProps) {
  const [internalState, setInternalState] = useState<CalculatorState>(createInitialCalculatorState);
  const state = controlledState ?? internalState;
  const setState = (next: CalculatorState) => {
    if (onStateChange) onStateChange(next);
    else setInternalState(next);
  };

  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, Math.min(window.innerWidth - 360, 80)) : 80,
    y: 78,
  }));
  const [minimized, setMinimized] = useState(false);

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxW = typeof window !== 'undefined' ? window.innerWidth - 180 : 900;
    const maxH = typeof window !== 'undefined' ? window.innerHeight - 60 : 700;
    setPos({
      x: Math.max(4, Math.min(maxW, dragRef.current.origX + dx)),
      y: Math.max(4, Math.min(maxH, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const sciBtn =
    'rounded border border-slate-300 bg-slate-100 px-1 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-200 active:bg-slate-300';
  const numBtn =
    'rounded border border-slate-300 bg-white px-1 py-1.5 text-xs font-bold text-slate-900 hover:bg-blue-50 active:bg-blue-100';
  const memBtn =
    'rounded border border-sky-300 bg-sky-50 px-1 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100';

  return (
    <div
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-40 w-[332px] max-w-[calc(100vw-16px)] select-none overflow-hidden rounded-md border border-slate-500 bg-[#e8edf2] shadow-2xl"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="flex cursor-grab items-center justify-between bg-[#1d5a8a] px-2.5 py-1.5 text-white active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <GripHorizontal className="h-3.5 w-3.5 opacity-80" />
          <span>Scientific Calculator</span>
          {state.memory !== 0 && (
            <span className="rounded bg-amber-400 px-1 text-[10px] font-extrabold text-slate-900">
              M
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            title={minimized ? 'Expand' : 'Minimize'}
            className="rounded p-0.5 hover:bg-white/20"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Calculator"
            className="rounded p-0.5 hover:bg-rose-500"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="p-2">
          {/* Expression & Readout Display */}
          <div className="mb-2 rounded border border-slate-400 bg-white px-2.5 py-1.5 text-right shadow-inner">
            <div className="min-h-[16px] truncate font-mono text-[11px] text-slate-500">
              {state.expression || ' '}
            </div>
            <div
              data-testid="calc-display"
              className={`truncate font-mono text-xl font-bold ${
                state.error ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {state.display}
            </div>
          </div>

          {/* Mode + Memory Row */}
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              <label className="flex cursor-pointer items-center gap-1">
                <input
                  type="radio"
                  name="calc-angle-mode"
                  checked={state.angleMode === 'deg'}
                  onChange={() => setState(toggleAngleMode(state, 'deg'))}
                  className="accent-sky-700"
                />
                Deg
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input
                  type="radio"
                  name="calc-angle-mode"
                  checked={state.angleMode === 'rad'}
                  onChange={() => setState(toggleAngleMode(state, 'rad'))}
                  className="accent-sky-700"
                />
                Rad
              </label>
            </div>

            <div className="grid flex-1 grid-cols-5 gap-1">
              {(['MC', 'MR', 'MS', 'M+', 'M-'] as const).map((mOp) => (
                <button
                  key={mOp}
                  type="button"
                  onClick={() => setState(pressMemory(state, mOp))}
                  className={memBtn}
                >
                  {mOp}
                </button>
              ))}
            </div>
          </div>

          {/* Scientific Functions Grid */}
          <div className="mb-1.5 grid grid-cols-5 gap-1">
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'sinh'))} className={sciBtn}>sinh</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'cosh'))} className={sciBtn}>cosh</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'tanh'))} className={sciBtn}>tanh</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'log2'))} className={sciBtn}>log₂</button>
            <button type="button" onClick={() => setState(pressConstant(state, 'pi'))} className={sciBtn}>π</button>

            <button type="button" onClick={() => setState(pressUnaryOp(state, 'asin'))} className={sciBtn}>sin⁻¹</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'acos'))} className={sciBtn}>cos⁻¹</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'atan'))} className={sciBtn}>tan⁻¹</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'pow2'))} className={sciBtn}>2ˣ</button>
            <button type="button" onClick={() => setState(pressConstant(state, 'e'))} className={sciBtn}>e</button>

            <button type="button" onClick={() => setState(pressUnaryOp(state, 'sin'))} className={sciBtn}>sin</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'cos'))} className={sciBtn}>cos</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'tan'))} className={sciBtn}>tan</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'log'))} className={sciBtn}>log</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'ln'))} className={sciBtn}>ln</button>

            <button type="button" onClick={() => setState(pressBinaryOp(state, '^'))} className={sciBtn}>xʸ</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'sqr'))} className={sciBtn}>x²</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'cube'))} className={sciBtn}>x³</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'pow10'))} className={sciBtn}>10ˣ</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'exp'))} className={sciBtn}>eˣ</button>

            <button type="button" onClick={() => setState(pressUnaryOp(state, 'sqrt'))} className={sciBtn}>√x</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'cbrt'))} className={sciBtn}>∛x</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'inv'))} className={sciBtn}>1/x</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'fact'))} className={sciBtn}>n!</button>
            <button type="button" onClick={() => setState(pressUnaryOp(state, 'abs'))} className={sciBtn}>|x|</button>
          </div>

          {/* Numeric & Basic Operator Pad */}
          <div className="grid grid-cols-5 gap-1">
            <button type="button" onClick={() => setState(pressOpenParen(state))} className={sciBtn}>(</button>
            <button type="button" onClick={() => setState(pressCloseParen(state))} className={sciBtn}>)</button>
            <button
              type="button"
              onClick={() => setState(pressBackspace(state))}
              className="rounded border border-rose-300 bg-rose-50 px-1 py-1.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
            >
              ⌫
            </button>
            <button
              type="button"
              onClick={() => setState(pressClearEntry(state))}
              className="rounded border border-amber-300 bg-amber-50 px-1 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              CE
            </button>
            <button
              type="button"
              onClick={() => setState(pressClearAll(state))}
              className="rounded border border-rose-500 bg-rose-600 px-1 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
            >
              C
            </button>

            <button type="button" onClick={() => setState(pressDigit(state, '7'))} className={numBtn}>7</button>
            <button type="button" onClick={() => setState(pressDigit(state, '8'))} className={numBtn}>8</button>
            <button type="button" onClick={() => setState(pressDigit(state, '9'))} className={numBtn}>9</button>
            <button type="button" onClick={() => setState(pressBinaryOp(state, '/'))} className={sciBtn}>÷</button>
            <button type="button" onClick={() => setState(pressBinaryOp(state, '%'))} className={sciBtn}>mod</button>

            <button type="button" onClick={() => setState(pressDigit(state, '4'))} className={numBtn}>4</button>
            <button type="button" onClick={() => setState(pressDigit(state, '5'))} className={numBtn}>5</button>
            <button type="button" onClick={() => setState(pressDigit(state, '6'))} className={numBtn}>6</button>
            <button type="button" onClick={() => setState(pressBinaryOp(state, '*'))} className={sciBtn}>×</button>
            <button type="button" onClick={() => setState(pressExpNotation(state))} className={sciBtn}>Exp</button>

            <button type="button" onClick={() => setState(pressDigit(state, '1'))} className={numBtn}>1</button>
            <button type="button" onClick={() => setState(pressDigit(state, '2'))} className={numBtn}>2</button>
            <button type="button" onClick={() => setState(pressDigit(state, '3'))} className={numBtn}>3</button>
            <button type="button" onClick={() => setState(pressBinaryOp(state, '-'))} className={sciBtn}>−</button>
            <button
              type="button"
              onClick={() => setState(pressEquals(state))}
              className="row-span-2 rounded border border-emerald-700 bg-emerald-600 text-base font-bold text-white shadow hover:bg-emerald-700"
            >
              =
            </button>

            <button type="button" onClick={() => setState(pressDigit(state, '0'))} className={numBtn}>0</button>
            <button type="button" onClick={() => setState(pressDecimal(state))} className={numBtn}>.</button>
            <button type="button" onClick={() => setState(pressToggleSign(state))} className={sciBtn}>+/−</button>
            <button type="button" onClick={() => setState(pressBinaryOp(state, '+'))} className={sciBtn}>+</button>
          </div>
        </div>
      )}
    </div>
  );
}
