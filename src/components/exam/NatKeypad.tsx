import { Delete } from 'lucide-react';

interface NatKeypadProps {
  value: string;
  onChange: (next: string) => void;
  skin?: 'nta' | 'tcs-ion' | 'gate';
}

export function NatKeypad({ value, onChange, skin = 'nta' }: NatKeypadProps) {
  const append = (ch: string) => {
    if (ch === '.') {
      if (value.includes('.')) return;
      onChange(value === '' || value === '-' ? `${value}0.` : `${value}.`);
      return;
    }
    if (ch === '-') {
      if (value.startsWith('-')) onChange(value.slice(1));
      else onChange(`-${value}`);
      return;
    }
    if (value.length >= 16) return;
    onChange(value + ch);
  };

  const backspace = () => {
    onChange(value.slice(0, -1));
  };

  const clearAll = () => {
    onChange('');
  };

  const borderAccent =
    skin === 'gate'
      ? 'border-sky-300 focus:border-sky-600'
      : skin === 'tcs-ion'
        ? 'border-blue-300 focus:border-blue-600'
        : 'border-slate-300 focus:border-indigo-600';

  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '-'];

  return (
    <div className="mt-4 w-full max-w-[270px] rounded-md border border-slate-300 bg-slate-100 p-3 shadow-sm">
      <label className="mb-1.5 block text-xs font-semibold text-slate-600">
        Numerical Answer (Use Keypad or Keyboard)
      </label>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (/^-?\d*\.?\d*$/.test(v)) onChange(v);
        }}
        placeholder="Enter value..."
        aria-label="Numerical Answer"
        className={`mb-2.5 w-full rounded border-2 bg-white px-3 py-2 text-right font-mono text-lg font-semibold text-slate-900 outline-none ${borderAccent}`}
      />
      <div className="grid grid-cols-3 gap-1.5">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => append(k)}
            className="rounded border border-slate-300 bg-white py-2.5 text-sm font-bold text-slate-800 shadow-[0_1px_0_rgba(0,0,0,0.08)] transition hover:bg-slate-50 active:translate-y-px active:bg-slate-200"
          >
            {k === '-' ? '± / -' : k}
          </button>
        ))}
        <button
          type="button"
          onClick={backspace}
          className="col-span-2 flex items-center justify-center gap-1.5 rounded border border-slate-300 bg-amber-50 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 active:translate-y-px"
        >
          <Delete className="h-3.5 w-3.5" />
          Backspace
        </button>
        <button
          type="button"
          onClick={clearAll}
          className="rounded border border-rose-300 bg-rose-50 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 active:translate-y-px"
        >
          Clear All
        </button>
      </div>
    </div>
  );
}
