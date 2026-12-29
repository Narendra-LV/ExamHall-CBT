export type AngleMode = 'deg' | 'rad';

export interface CalculatorState {
  display: string;
  expression: string;
  memory: number;
  angleMode: AngleMode;
  justEvaluated: boolean;
  error: string | null;
}

export function createInitialCalculatorState(): CalculatorState {
  return {
    display: '0',
    expression: '',
    memory: 0,
    angleMode: 'deg',
    justEvaluated: false,
    error: null,
  };
}

const MAX_FACTORIAL = 170;

export function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    throw new Error('Invalid input');
  }
  if (n > MAX_FACTORIAL) {
    throw new Error('Overflow');
  }
  let res = 1;
  for (let i = 2; i <= n; i += 1) {
    res *= i;
  }
  return res;
}

export function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) {
    throw new Error('Overflow');
  }
  if (Math.abs(num) < 1e-13) return '0';
  // Avoid floating noise like 0.49999999999999994 or 0.30000000000000004
  const rounded = Number(num.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-9)) {
    return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' };

const OP_PRECEDENCE: Record<string, { prec: number; rightAssoc: boolean }> = {
  '+': { prec: 1, rightAssoc: false },
  '-': { prec: 1, rightAssoc: false },
  '*': { prec: 2, rightAssoc: false },
  '/': { prec: 2, rightAssoc: false },
  '%': { prec: 2, rightAssoc: false },
  '^': { prec: 3, rightAssoc: true },
  yroot: { prec: 3, rightAssoc: true },
};

function tokenizeExpression(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.replace(/\s+/g, '');

  while (i < s.length) {
    const ch = s[i];

    // Match yroot keyword
    if (s.startsWith('yroot', i)) {
      tokens.push({ type: 'op', value: 'yroot' });
      i += 5;
      continue;
    }

    // Number (including unary minus or scientific notation e+ / e-)
    const prev = tokens[tokens.length - 1];
    const isUnaryMinus =
      ch === '-' && (!prev || prev.type === 'op' || (prev.type === 'paren' && prev.value === '('));

    if (/[0-9.]/.test(ch) || (isUnaryMinus && i + 1 < s.length && /[0-9.]/.test(s[i + 1]))) {
      let numStr = ch;
      i += 1;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i];
        i += 1;
      }
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        numStr += s[i];
        i += 1;
        if (i < s.length && (s[i] === '+' || s[i] === '-')) {
          numStr += s[i];
          i += 1;
        }
        while (i < s.length && /[0-9]/.test(s[i])) {
          numStr += s[i];
          i += 1;
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error('Invalid input');
      tokens.push({ type: 'num', value: val });
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    throw new Error('Invalid input');
  }

  return tokens;
}

export function evaluateArithmeticExpression(expr: string): number {
  const tokens = tokenizeExpression(expr);
  if (tokens.length === 0) return 0;

  const output: Token[] = [];
  const opStack: Token[] = [];

  for (const tok of tokens) {
    if (tok.type === 'num') {
      output.push(tok);
    } else if (tok.type === 'op') {
      const info = OP_PRECEDENCE[tok.value];
      while (opStack.length > 0) {
        const top = opStack[opStack.length - 1];
        if (top.type !== 'op') break;
        const topInfo = OP_PRECEDENCE[top.value];
        if (topInfo.prec > info.prec || (topInfo.prec === info.prec && !info.rightAssoc)) {
          output.push(opStack.pop()!);
        } else {
          break;
        }
      }
      opStack.push(tok);
    } else if (tok.value === '(') {
      opStack.push(tok);
    } else {
      let foundOpen = false;
      while (opStack.length > 0) {
        const top = opStack.pop()!;
        if (top.type === 'paren' && top.value === '(') {
          foundOpen = true;
          break;
        }
        output.push(top);
      }
      if (!foundOpen) throw new Error('Mismatched parens');
    }
  }

  while (opStack.length > 0) {
    const top = opStack.pop()!;
    if (top.type === 'paren') throw new Error('Mismatched parens');
    output.push(top);
  }

  const evalStack: number[] = [];
  for (const tok of output) {
    if (tok.type === 'num') {
      evalStack.push(tok.value);
    } else if (tok.type === 'op') {
      const b = evalStack.pop();
      const a = evalStack.pop();
      if (a === undefined || b === undefined) throw new Error('Invalid input');
      let res: number;
      switch (tok.value) {
        case '+':
          res = a + b;
          break;
        case '-':
          res = a - b;
          break;
        case '*':
          res = a * b;
          break;
        case '/':
          if (b === 0) throw new Error('Cannot divide by zero');
          res = a / b;
          break;
        case '%':
          if (b === 0) throw new Error('Cannot divide by zero');
          res = a % b;
          break;
        case '^':
          res = Math.pow(a, b);
          break;
        case 'yroot':
          if (b === 0) throw new Error('Invalid input');
          res = a < 0 && Math.abs(b % 2) === 1 ? -Math.pow(-a, 1 / b) : Math.pow(a, 1 / b);
          break;
        default:
          throw new Error('Invalid input');
      }
      if (!Number.isFinite(res)) throw new Error('Invalid input');
      evalStack.push(res);
    }
  }

  if (evalStack.length !== 1) throw new Error('Invalid input');
  return evalStack[0];
}

function getCurrentNumber(state: CalculatorState): number {
  const num = Number(state.display);
  if (!Number.isFinite(num)) throw new Error('Invalid input');
  return num;
}

function setError(state: CalculatorState, message: string): CalculatorState {
  return {
    ...state,
    display: message,
    expression: '',
    justEvaluated: true,
    error: message,
  };
}

export function pressDigit(state: CalculatorState, digit: string): CalculatorState {
  if (state.error || state.justEvaluated) {
    return {
      ...state,
      display: digit,
      expression: state.justEvaluated ? '' : state.expression,
      justEvaluated: false,
      error: null,
    };
  }
  if (state.display === '0') {
    return { ...state, display: digit };
  }
  if (state.display === '-0') {
    return { ...state, display: `-${digit}` };
  }
  if (state.display.length >= 16) return state;
  return { ...state, display: state.display + digit };
}

export function pressDecimal(state: CalculatorState): CalculatorState {
  if (state.error || state.justEvaluated) {
    return {
      ...state,
      display: '0.',
      expression: state.justEvaluated ? '' : state.expression,
      justEvaluated: false,
      error: null,
    };
  }
  if (state.display.includes('.') || state.display.toLowerCase().includes('e')) return state;
  return { ...state, display: `${state.display}.` };
}

export function pressExpNotation(state: CalculatorState): CalculatorState {
  if (state.error) return state;
  if (state.display.toLowerCase().includes('e')) return state;
  return {
    ...state,
    display: `${state.display}e+`,
    justEvaluated: false,
  };
}

export function pressToggleSign(state: CalculatorState): CalculatorState {
  if (state.error) return state;
  if (state.display.includes('e+')) {
    return { ...state, display: state.display.replace('e+', 'e-'), justEvaluated: false };
  }
  if (state.display.includes('e-')) {
    return { ...state, display: state.display.replace('e-', 'e+'), justEvaluated: false };
  }
  if (state.display === '0') return state;
  return {
    ...state,
    display: state.display.startsWith('-') ? state.display.slice(1) : `-${state.display}`,
    justEvaluated: false,
  };
}

export function pressBackspace(state: CalculatorState): CalculatorState {
  if (state.error || state.justEvaluated) return createInitialCalculatorState();
  if (state.display.length <= 1 || (state.display.length === 2 && state.display.startsWith('-'))) {
    return { ...state, display: '0' };
  }
  return { ...state, display: state.display.slice(0, -1) };
}

export function pressClearEntry(state: CalculatorState): CalculatorState {
  return { ...state, display: '0', error: null, justEvaluated: false };
}

export function pressClearAll(state: CalculatorState): CalculatorState {
  return {
    ...state,
    display: '0',
    expression: '',
    justEvaluated: false,
    error: null,
  };
}

export function pressConstant(state: CalculatorState, constant: 'pi' | 'e'): CalculatorState {
  const val = constant === 'pi' ? Math.PI : Math.E;
  return {
    ...state,
    display: formatCalcNumber(val),
    expression: state.justEvaluated ? '' : state.expression,
    justEvaluated: false,
    error: null,
  };
}

export function pressOpenParen(state: CalculatorState): CalculatorState {
  if (state.error) {
    return { ...createInitialCalculatorState(), memory: state.memory, angleMode: state.angleMode, expression: '(' };
  }
  const baseExpr = state.justEvaluated ? '' : state.expression;
  return {
    ...state,
    expression: `${baseExpr}(`,
    display: '0',
    justEvaluated: false,
  };
}

export function pressCloseParen(state: CalculatorState): CalculatorState {
  if (state.error) return state;
  const opens = (state.expression.match(/\(/g) ?? []).length;
  const closes = (state.expression.match(/\)/g) ?? []).length;
  if (opens <= closes) return state;

  const trimmed = state.expression.trimEnd();
  const nextExpr = trimmed.endsWith(')')
    ? `${state.expression})`
    : `${state.expression}${state.display})`;

  return {
    ...state,
    expression: nextExpr,
    display: '0',
    justEvaluated: false,
  };
}

export function pressBinaryOp(state: CalculatorState, op: '+' | '-' | '*' | '/' | '%' | '^' | 'yroot'): CalculatorState {
  if (state.error) return state;
  if (state.justEvaluated) {
    return {
      ...state,
      expression: `${state.display} ${op} `,
      display: '0',
      justEvaluated: false,
    };
  }
  const trimmed = state.expression.trimEnd();
  if (trimmed.endsWith(')')) {
    return {
      ...state,
      expression: `${trimmed} ${op} `,
      display: '0',
      justEvaluated: false,
    };
  }
  // If user just pressed an operator and changes it before entering a digit
  if (
    state.display === '0' &&
    trimmed.length > 0 &&
    /(?:[+\-*/%^]|yroot)$/.test(trimmed)
  ) {
    return {
      ...state,
      expression: trimmed.replace(/(?:[+\-*/%^]|yroot)$/, `${op} `),
    };
  }

  return {
    ...state,
    expression: `${state.expression}${state.display} ${op} `,
    display: '0',
    justEvaluated: false,
  };
}

export function pressEquals(state: CalculatorState): CalculatorState {
  if (state.error) return state;
  if (!state.expression.trim()) {
    try {
      const val = getCurrentNumber(state);
      return { ...state, display: formatCalcNumber(val), justEvaluated: true };
    } catch {
      return setError(state, 'Invalid input');
    }
  }

  try {
    const trimmed = state.expression.trimEnd();
    let fullExpr = trimmed.endsWith(')') ? trimmed : `${state.expression}${state.display}`;

    // Auto-close unmatched open parentheses (matches standard virtual calculators)
    const opens = (fullExpr.match(/\(/g) ?? []).length;
    const closes = (fullExpr.match(/\)/g) ?? []).length;
    if (opens > closes) {
      fullExpr += ')'.repeat(opens - closes);
    }

    const result = evaluateArithmeticExpression(fullExpr);
    return {
      ...state,
      display: formatCalcNumber(result),
      expression: '',
      justEvaluated: true,
      error: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid input';
    return setError(state, msg);
  }
}

export type UnaryOp =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'log'
  | 'ln'
  | 'log2'
  | 'pow10'
  | 'exp'
  | 'pow2'
  | 'sqr'
  | 'cube'
  | 'sqrt'
  | 'cbrt'
  | 'inv'
  | 'fact'
  | 'abs';

export function pressUnaryOp(state: CalculatorState, op: UnaryOp): CalculatorState {
  if (state.error) return state;
  try {
    const x = getCurrentNumber(state);
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const fromRad = (rad: number) => (rad * 180) / Math.PI;
    const isDeg = state.angleMode === 'deg';

    let res: number;
    switch (op) {
      case 'sin':
        res = Math.sin(isDeg ? toRad(x) : x);
        break;
      case 'cos':
        res = Math.cos(isDeg ? toRad(x) : x);
        break;
      case 'tan': {
        const angleRad = isDeg ? toRad(x) : x;
        if (Math.abs(Math.cos(angleRad)) < 1e-12) throw new Error('Invalid input');
        res = Math.tan(angleRad);
        break;
      }
      case 'asin':
        if (x < -1 || x > 1) throw new Error('Invalid input');
        res = isDeg ? fromRad(Math.asin(x)) : Math.asin(x);
        break;
      case 'acos':
        if (x < -1 || x > 1) throw new Error('Invalid input');
        res = isDeg ? fromRad(Math.acos(x)) : Math.acos(x);
        break;
      case 'atan':
        res = isDeg ? fromRad(Math.atan(x)) : Math.atan(x);
        break;
      case 'sinh':
        res = Math.sinh(x);
        break;
      case 'cosh':
        res = Math.cosh(x);
        break;
      case 'tanh':
        res = Math.tanh(x);
        break;
      case 'log':
        if (x <= 0) throw new Error('Invalid input');
        res = Math.log10(x);
        break;
      case 'ln':
        if (x <= 0) throw new Error('Invalid input');
        res = Math.log(x);
        break;
      case 'log2':
        if (x <= 0) throw new Error('Invalid input');
        res = Math.log2(x);
        break;
      case 'pow10':
        res = Math.pow(10, x);
        break;
      case 'exp':
        res = Math.exp(x);
        break;
      case 'pow2':
        res = Math.pow(2, x);
        break;
      case 'sqr':
        res = x * x;
        break;
      case 'cube':
        res = x * x * x;
        break;
      case 'sqrt':
        if (x < 0) throw new Error('Invalid input');
        res = Math.sqrt(x);
        break;
      case 'cbrt':
        res = Math.cbrt(x);
        break;
      case 'inv':
        if (x === 0) throw new Error('Cannot divide by zero');
        res = 1 / x;
        break;
      case 'fact':
        res = factorial(x);
        break;
      case 'abs':
        res = Math.abs(x);
        break;
      default:
        throw new Error('Invalid input');
    }

    return {
      ...state,
      display: formatCalcNumber(res),
      justEvaluated: true,
      error: null,
    };
  } catch (err) {
    return setError(state, err instanceof Error ? err.message : 'Invalid input');
  }
}

export function pressMemory(state: CalculatorState, op: 'MC' | 'MR' | 'MS' | 'M+' | 'M-'): CalculatorState {
  if (op === 'MC') return { ...state, memory: 0 };
  if (op === 'MR') {
    return {
      ...state,
      display: formatCalcNumber(state.memory),
      justEvaluated: false,
      error: null,
    };
  }
  if (state.error) return state;
  try {
    const val = getCurrentNumber(state);
    if (op === 'MS') return { ...state, memory: val, justEvaluated: true };
    if (op === 'M+') return { ...state, memory: state.memory + val, justEvaluated: true };
    return { ...state, memory: state.memory - val, justEvaluated: true };
  } catch {
    return state;
  }
}

export function toggleAngleMode(state: CalculatorState, mode: AngleMode): CalculatorState {
  return { ...state, angleMode: mode };
}
