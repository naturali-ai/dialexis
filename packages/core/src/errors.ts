export type MoveErrorCode =
  | 'MOVE_INVALID'
  | 'FORMULA_INVALID'
  | 'LAW_UNMARKED'
  | 'LAW_NOT_CONDITIONAL'
  | 'NAME_UNDEFINED'
  | 'NAME_DEFINED'
  | 'DEFINITION_IN_USE'
  | 'DISCUSSION_FINISHED'
  | 'PARTICIPANT_UNKNOWN'
  | 'MOVE_NOT_ALLOWED'
  | 'NOT_YOUR_TURN'
  | 'MOVE_LIMIT_REACHED'
  | 'NODE_NOT_FOUND'
  | 'NODE_KIND_WRONG'
  | 'NODE_RETIRED'
  | 'NOT_THE_AUTHOR'
  | 'STATEMENT_RULED'
  | 'STATEMENT_ARGUED'
  | 'QUESTION_PENDING'
  | 'QUESTION_SETTLED'
  | 'CIRCULAR'
  | 'NOTHING_TO_DO';

/** Why a move was refused, worded so that whoever proposed it can fix it. */
export type MoveError = { code: MoveErrorCode; message: string };

/** Thrown inside the core and answered by `play` as a result. */
export class MoveRefused extends Error {
  readonly code: MoveErrorCode;

  constructor(args: MoveError) {
    super(args.message);
    this.code = args.code;
  }
}
