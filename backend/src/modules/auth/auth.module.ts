import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { PaymentsModule } from '../payments/payments.module';
import { UsersModule } from '../users/users.module';
import { AccountController } from './controllers/account.controller';
import { AuthController } from './controllers/auth.controller';
import { ACCOUNT_DATA_REPOSITORY } from './repositories/account-data.repository';
import { DrizzleAccountDataRepository } from './repositories/account-data.repository.drizzle';
import { ACCOUNT_TOKENS_REPOSITORY } from './repositories/account-tokens.repository';
import { DrizzleAccountTokensRepository } from './repositories/account-tokens.repository.drizzle';
import { REFRESH_TOKENS_REPOSITORY } from './repositories/refresh-tokens.repository';
import { DrizzleRefreshTokensRepository } from './repositories/refresh-tokens.repository.drizzle';
import { AccountService } from './services/account.service';
import { AuthService } from './services/auth.service';

@Module({
  imports: [UsersModule, MediaModule, PaymentsModule],
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    AccountService,
    { provide: REFRESH_TOKENS_REPOSITORY, useClass: DrizzleRefreshTokensRepository },
    { provide: ACCOUNT_TOKENS_REPOSITORY, useClass: DrizzleAccountTokensRepository },
    { provide: ACCOUNT_DATA_REPOSITORY, useClass: DrizzleAccountDataRepository },
  ],
  exports: [AuthService],
})
export class AuthModule {}
