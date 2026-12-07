import { Inject, Injectable, Logger } from '@nestjs/common';
import { findDrifts, type ReconciliationRun } from '../models/payment.model';
import { LEDGER_REPOSITORY, type LedgerRepository } from '../repositories/ledger.repository';

/**
 * Job (nightly, and on demand from the admin): recomputes every wallet from the ledger and
 * compares it with the cached balance, and checks that every transaction balances.
 * It only reports; fixing drift is a manual, audited decision.
 */
@Injectable()
export class ReconciliationService {
  private readonly log = new Logger(ReconciliationService.name);

  constructor(@Inject(LEDGER_REPOSITORY) private readonly ledger: LedgerRepository) {}

  async run(): Promise<ReconciliationRun> {
    const [sums, unbalancedTxns, entriesChecked] = await Promise.all([
      this.ledger.walletSums(),
      this.ledger.unbalancedTxns(),
      this.ledger.countEntries(),
    ]);
    const drifts = findDrifts(sums);
    const ok = !drifts.length && !unbalancedTxns.length;
    const run = await this.ledger.saveReconciliation({ walletsChecked: sums.length, entriesChecked, unbalancedTxns, drifts, ok });
    if (ok) this.log.log({ wallets: sums.length, entries: entriesChecked }, 'reconciliation: no drift');
    else this.log.error({ drifts: drifts.length, unbalanced: unbalancedTxns.length }, 'reconciliation found drift');
    return run;
  }

  latest() {
    return this.ledger.latestReconciliation();
  }
}
