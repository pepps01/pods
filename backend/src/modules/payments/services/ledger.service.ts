import { Inject, Injectable } from '@nestjs/common';
import { uuidv7 } from 'uuidv7';
import type { Tx } from '../../../platform/db/tx';
import { assertBalanced, type LedgerLine, type WalletOwner } from '../models/payment.model';
import { LEDGER_REPOSITORY, type LedgerRepository } from '../repositories/ledger.repository';

/** The only writer of the double-entry ledger. Every transaction balances or nothing is written. */
@Injectable()
export class LedgerService {
  constructor(@Inject(LEDGER_REPOSITORY) private readonly ledger: LedgerRepository) {}

  /** Posts one balanced transaction inside the caller's database transaction. Returns its id. */
  async post(lines: LedgerLine[], ref: { type: string; id: string }, currency: string, tx: Tx): Promise<string> {
    assertBalanced(lines);
    const txnId = uuidv7();
    const entries = [];
    for (const { owner, ...line } of lines) {
      const wallet = await this.ledger.wallet(owner, currency, tx);
      entries.push({ ...line, walletId: wallet.id });
    }
    await this.ledger.append(txnId, entries, ref, tx);
    return txnId;
  }

  /** The creator's wallet (created if needed), locked until the transaction ends. */
  async lockCreatorWallet(creatorId: string, currency: string, tx: Tx) {
    const w = await this.ledger.wallet({ type: 'creator', id: creatorId }, currency, tx);
    return this.ledger.lockWallet(w.id, tx);
  }

  wallet(owner: { type: WalletOwner; id: string }, currency: string) {
    return this.ledger.findWallet(owner, currency);
  }
}
