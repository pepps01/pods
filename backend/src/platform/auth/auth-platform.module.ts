import { Global, Module } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { argon2Hasher, PASSWORD_HASHER } from './password';
import { TokenRevocationService } from './token-revocation.service';
import { TokenService } from './token.service';

@Global()
@Module({
  providers: [
    TokenService,
    TokenRevocationService,
    AuthGuard,
    { provide: PASSWORD_HASHER, useValue: argon2Hasher },
  ],
  exports: [TokenService, TokenRevocationService, AuthGuard, PASSWORD_HASHER],
})
export class AuthPlatformModule {}
