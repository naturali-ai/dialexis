import { type ArgumentCheck, type Evaluator, label } from './evaluation.js';
import {
  type Assignment,
  atomsOf,
  type Formula,
  isTrue,
  parseFormula,
} from './formula.js';
import type { Argument, Graph } from './graph.js';

/** The table has 2^n rows, so this bounds what one argument costs. */
export const MAX_ATOMS = 12;

const unknown = (reason: string): ArgumentCheck => ({
  validity: 'unknown',
  reason,
  counterexample: null,
});

const checkArgument = (graph: Graph, argument: Argument): ArgumentCheck => {
  const read = (id: string): Formula | string => {
    const formula = graph.statements.find((node) => node.id === id)?.formula;
    if (!formula) return `"${id}" has no formula.`;
    if (!formula.confirmed) {
      return `The author of "${id}" has not confirmed its formula.`;
    }
    const parsed = parseFormula(formula.text);
    return parsed.ok ? parsed.formula : `"${id}": ${parsed.message}`;
  };

  const premises: Formula[] = [];
  for (const id of argument.premises) {
    const premise = read(id);
    if (typeof premise === 'string') return unknown(premise);
    premises.push(premise);
  }
  const conclusion = read(argument.conclusion);
  if (typeof conclusion === 'string') return unknown(conclusion);

  const atoms = [
    ...new Set([...premises, conclusion].flatMap((item) => [...atomsOf(item)])),
  ].sort();
  if (atoms.length > MAX_ATOMS) {
    return unknown(`It uses ${atoms.length} names; the limit is ${MAX_ATOMS}.`);
  }

  let consistent = false;
  for (let row = 0; row < 2 ** atoms.length; row += 1) {
    const assignment: Assignment = Object.fromEntries(
      atoms.map((atom, index) => [atom, (row & (1 << index)) !== 0])
    );
    if (!premises.every((premise) => isTrue(premise, assignment))) continue;
    consistent = true;
    if (!isTrue(conclusion, assignment)) {
      return {
        validity: 'invalid',
        reason: 'The premises can be true while the conclusion is false.',
        counterexample: assignment,
      };
    }
  }

  // Contradictory premises give any conclusion, which proves nothing.
  if (!consistent) {
    return {
      validity: 'invalid',
      reason: 'The premises contradict each other.',
      counterexample: null,
    };
  }
  return { validity: 'valid', reason: null, counterexample: null };
};

const deniesRule = (formula: Formula): boolean => {
  if (formula.type === 'atom') return false;
  if (formula.type === 'not') {
    return formula.operand.type === 'implies' || deniesRule(formula.operand);
  }
  return deniesRule(formula.left) || deniesRule(formula.right);
};

const hasConditional = (formula: Formula): boolean => {
  if (formula.type === 'atom') return false;
  if (formula.type === 'implies') return true;
  return formula.type === 'not'
    ? hasConditional(formula.operand)
    : hasConditional(formula.left) || hasConditional(formula.right);
};

const formOf: Evaluator['formOf'] = (formula) => {
  const parsed = parseFormula(formula);
  if (!parsed.ok || !hasConditional(parsed.formula)) return 'fact';
  return parsed.formula.type === 'implies' ? 'law' : 'mixed';
};

const namesIn = (formula: string): string[] => {
  const parsed = parseFormula(formula);
  return parsed.ok ? [...atomsOf(parsed.formula)] : [];
};

/** Propositional logic: an argument is valid when no row of its table refutes it. */
export const truthTable: Evaluator = {
  namesIn,
  formOf,
  checkFormula: (formula) => {
    const parsed = parseFormula(formula);
    if (!parsed.ok) return parsed.message;
    // People write !(p -> q) for "q does not follow from p", which is weaker.
    return deniesRule(parsed.formula)
      ? '!(p -> q) says that p is true and q is false. If you mean that, write p & !q. If you only doubt the rule, attack it with your reason, as a statement of its own.'
      : null;
  },
  evaluate: (graph) =>
    label({
      graph,
      namesIn,
      checks: Object.fromEntries(
        graph.arguments.map((node) => [node.id, checkArgument(graph, node)])
      ),
    }),
};
