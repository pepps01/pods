import { Inject, Injectable, Logger } from '@nestjs/common';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { clearingLines } from '../models/payment.model';
import { LEDGER_REPOSITORY, type LedgerRepository } from '../repositories/ledger.repository';
import { LedgerService } from './ledger.service';

const BATCH = 200;

/**
 * Job: moves creator earnings from pending to available once the pending period is over.
 * Each credit clears in its own transaction; a unique index stops it clearing twice.
 */
@Injectable()
export class ClearingService {
  private readonly log = new Logger(ClearingService.name);

  constructor(
    @Inject(LEDGER_REPOSITORY) private readonly entries: LedgerRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly ledger: LedgerService,
  ) {}

  async clearDue(now = new Date()): Promise<{ cleared: number; amountMinor: bigint }> {
    let cleared = 0;
    let amountMinor = 0n;
    for (;;) {
      const due = await this.entries.dueCredits(now, BATCH);
      let progressed = false;
      for (const c of due) {
        try {
          await this.uow.run((tx) => this.ledger.post(clearingLines(c.creatorId, c.amountMinor), { type: 'clearing', id: c.entryId }, 'NGN', tx));
          cleared++;
          amountMinor += c.amountMinor;
          progressed = true;
        } catch (e) {
          // Most likely cleared by another run at the same moment; logged and skipped.
          this.log.warn(`clearing ${c.entryId} skipped: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (due.length < BATCH || !progressed) break;
    }
    return { cleared, amountMinor };
  }
}
