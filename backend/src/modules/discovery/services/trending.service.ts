import { Inject, Injectable } from '@nestjs/common';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { DISCOVERY_REPOSITORY, type DiscoveryRepository } from '../repositories/discovery.repository';

/** Worker job: rebuilds trending scores (reads in the last 7 days, newer reads weigh more). */
@Injectable()
export class TrendingService {
  constructor(
    @Inject(DISCOVERY_REPOSITORY) private readonly discovery: DiscoveryRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  recompute(now = new Date()): Promise<number> {
    return this.uow.run((tx) => this.discovery.recomputeTrending(now, tx));
  }
}
