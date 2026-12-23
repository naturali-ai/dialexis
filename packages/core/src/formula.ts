export type Formula =
  | { type: 'atom'; name: string }
  | { type: 'not'; operand: Formula }
  | { type: 'and' | 'or' | 'implies'; left: Formula; right: Formula };

export type ParseResult =
  | { ok: true; formula: Formula }
  | { ok: false; message: string };

type Operator = 'not' | 'and' | 'or' | 'implies' | '(' | ')';
type Token = { at: number; operator: Operator } | { at: number; atom: string };

const TOKEN =
  /\s*(?:(->|→)|(&|∧)|(\||∨)|(!|¬)|(\()|(\))|([\p{L}_][\p{L}\p{N}_]*))/uy;

const OPERATORS: Operator[] = ['implies', 'and', 'or', 'not', '(', ')'];

class FormulaError extends Error {}

const tokenize = (text: string): Token[] => {
  const tokens: Token[] = [];
  const end = text.trimEnd().length;
  let at = 0;
  while (at < end) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(text);
    if (!match) {
      throw new FormulaError(`Unexpected character at position ${at}.`);
    }
    const operator = OPERATORS[match.slice(1, 7).findIndex(Boolean)];
    tokens.push(operator ? { at, operator } : { at, atom: match[7]! });
    at = TOKEN.lastIndex;
  }
  return tokens;
};

/**
 * Reads `!`, `&`, `|` and `->`, in that order of precedence, with parentheses.
 * `->` groups to the right. A formula is data: a syntax error is a result.
 */
export const parseFormula = (text: string): ParseResult => {
  try {
    const tokens = tokenize(text);
    let position = 0;

    const take = (operator: Operator) => {
      const token = tokens[position];
      if (!token || !('operator' in token) || token.operator !== operator) {
        return false;
      }
      position += 1;
      return true;
    };

    const unary = (): Formula => {
      if (take('not')) return { type: 'not', operand: unary() };
      if (take('(')) {
        const inner = implication();
        if (!take(')')) throw new FormulaError('A parenthesis is not closed.');
        return inner;
      }
      const token = tokens[position];
      if (!token) throw new FormulaError('The formula ends too early.');
      if (!('atom' in token)) {
        throw new FormulaError(`Expected a name at position ${token.at}.`);
      }
      position += 1;
      return { type: 'atom', name: token.atom };
    };

    const conjunction = (): Formula => {
      let left = unary();
      while (take('and')) left = { type: 'and', left, right: unary() };
      return left;
    };

    const disjunction = (): Formula => {
      let left = conjunction();
      while (take('or')) left = { type: 'or', left, right: conjunction() };
      return left;
    };

    const implication = (): Formula => {
      const left = disjunction();
      return take('implies')
        ? { type: 'implies', left, right: implication() }
        : left;
    };

    const formula = implication();
    const rest = tokens[position];
    if (rest) {
      throw new FormulaError(`Expected an operator at position ${rest.at}.`);
    }
    return { ok: true, formula };
  } catch (error) {
    if (error instanceof FormulaError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
};

export const atomsOf = (formula: Formula): Set<string> => {
  if (formula.type === 'atom') return new Set([formula.name]);
  if (formula.type === 'not') return atomsOf(formula.operand);
  return new Set([...atomsOf(formula.left), ...atomsOf(formula.right)]);
};

export type Assignment = Record<string, boolean>;

export const isTrue = (formula: Formula, assignment: Assignment): boolean => {
  switch (formula.type) {
    case 'atom':
      return assignment[formula.name] === true;
    case 'not':
      return !isTrue(formula.operand, assignment);
    case 'and':
      return (
        isTrue(formula.left, assignment) && isTrue(formula.right, assignment)
      );
    case 'or':
      return (
        isTrue(formula.left, assignment) || isTrue(formula.right, assignment)
      );
    case 'implies':
      return (
        !isTrue(formula.left, assignment) || isTrue(formula.right, assignment)
      );
  }
};
