import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthController } from './controllers/auth.controller';
import { REFRESH_TOKENS_REPOSITORY } from './repositories/refresh-tokens.repository';
import { DrizzleRefreshTokensRepository } from './repositories/refresh-tokens.repository.drizzle';
import { AuthService } from './services/auth.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    { provide: REFRESH_TOKENS_REPOSITORY, useClass: DrizzleRefreshTokensRepository },
  ],
  exports: [AuthService],
})
export class AuthModule {}
