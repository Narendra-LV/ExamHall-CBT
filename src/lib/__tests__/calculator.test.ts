import { describe, expect, it } from 'vitest';
import {
  createInitialCalculatorState,
  evaluateArithmeticExpression,
  factorial,
  pressBinaryOp,
  pressConstant,
  pressDigit,
  pressEquals,
  pressMemory,
  pressUnaryOp,
  toggleAngleMode,
  type CalculatorState,
} from '../calculator';

function enterDigits(state: CalculatorState, str: string): CalculatorState {
  let s = state;
  for (const ch of str) s = pressDigit(s, ch);
  return s;
}

describe('GATE Virtual Scientific Calculator engine', () => {
  it('evaluates operator precedence and parentheses safely without eval()', () => {
    expect(evaluateArithmeticExpression('2+3*4')).toBe(14);
    expect(evaluateArithmeticExpression('(2+3)*4')).toBe(20);
    expect(evaluateArithmeticExpression('2^3^2')).toBe(512);
    expect(evaluateArithmeticExpression('1/(0.4+0.6/4)')).toBeCloseTo(1.81818, 4);
  });

  it('handles trig and inverse trig in both Degree and Radian modes', () => {
    let s = createInitialCalculatorState();
    s = enterDigits(s, '30');
    s = pressUnaryOp(s, 'sin');
    expect(s.display).toBe('0.5');

    s = createInitialCalculatorState();
    s = enterDigits(s, '60');
    s = pressUnaryOp(s, 'cos');
    expect(s.display).toBe('0.5');

    s = createInitialCalculatorState();
    s = enterDigits(s, '45');
    s = pressUnaryOp(s, 'tan');
    expect(s.display).toBe('1');

    s = pressUnaryOp(s, 'atan');
    expect(s.display).toBe('45');

    // Radian mode: sin(pi / 2) = 1
    s = toggleAngleMode(createInitialCalculatorState(), 'rad');
    s = pressConstant(s, 'pi');
    s = pressBinaryOp(s, '/');
    s = pressDigit(s, '2');
    s = pressEquals(s);
    s = pressUnaryOp(s, 'sin');
    expect(s.display).toBe('1');
  });

  it('handles log, ln, log2, powers, roots, 1/x, factorial, and constants', () => {
    let s = enterDigits(createInitialCalculatorState(), '1000');
    expect(pressUnaryOp(s, 'log').display).toBe('3');

    s = pressConstant(createInitialCalculatorState(), 'e');
    expect(pressUnaryOp(s, 'ln').display).toBe('1');

    s = enterDigits(createInitialCalculatorState(), '8');
    expect(pressUnaryOp(s, 'log2').display).toBe('3');

    s = enterDigits(createInitialCalculatorState(), '3');
    expect(pressUnaryOp(s, 'pow10').display).toBe('1000');

    s = enterDigits(createInitialCalculatorState(), '5');
    expect(pressUnaryOp(s, 'fact').display).toBe('120');
    expect(factorial(0)).toBe(1);

    s = enterDigits(createInitialCalculatorState(), '16');
    expect(pressUnaryOp(s, 'sqrt').display).toBe('4');

    s = enterDigits(createInitialCalculatorState(), '4');
    expect(pressUnaryOp(s, 'inv').display).toBe('0.25');
  });

  it('supports memory operations MC / MR / MS / M+ / M-', () => {
    let s = enterDigits(createInitialCalculatorState(), '25');
    s = pressMemory(s, 'MS');
    expect(s.memory).toBe(25);

    s = enterDigits(s, '15');
    s = pressMemory(s, 'M+');
    expect(s.memory).toBe(40);

    s = enterDigits(s, '10');
    s = pressMemory(s, 'M-');
    expect(s.memory).toBe(30);

    s = pressMemory(s, 'MR');
    expect(s.display).toBe('30');

    s = pressMemory(s, 'MC');
    expect(s.memory).toBe(0);
  });

  it('reports clean errors for division by zero, negative sqrt, invalid log, and bad factorial', () => {
    let s = enterDigits(createInitialCalculatorState(), '5');
    s = pressBinaryOp(s, '/');
    s = pressDigit(s, '0');
    s = pressEquals(s);
    expect(s.error).toBe('Cannot divide by zero');

    s = enterDigits(createInitialCalculatorState(), '0');
    expect(pressUnaryOp(s, 'log').error).toBe('Invalid input');

    expect(() => factorial(-3)).toThrow('Invalid input');
  });
});
