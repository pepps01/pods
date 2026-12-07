/**
 * An opaque transaction handle. Services pass it between repository calls without
 * knowing it is a Drizzle transaction, so the service layer never imports Drizzle.
 */
export interface Tx {
  readonly __brand: 'Tx';
}

export const UNIT_OF_WORK = Symbol('UnitOfWork');

export interface UnitOfWork {
  /** Runs `work` inside one database transaction; it rolls back if `work` throws. */
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}
