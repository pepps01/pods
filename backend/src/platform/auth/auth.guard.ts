import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@pods/contracts';
import type { FastifyRequest } from 'fastify';
import { ENV, type Env } from '../config/config.module';
import { ForbiddenError, UnauthorizedError } from '../http/app-error';
import type { Actor } from './actor';
import { TokenRevocationService } from './token-revocation.service';
import { TokenService } from './token.service';

export const ACCESS_COOKIE = 'pods_at';
export const REFRESH_COOKIE = 'pods_rt';
const ROLES_KEY = 'pods:roles';
const OPTIONAL_KEY = 'pods:auth-optional';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

type AuthedRequest = FastifyRequest & { actor?: Actor };

/**
 * Accepts `Authorization: Bearer` (mobile) or the httpOnly access cookie (web).
 * Cookie-authenticated writes must come from the web origin, which blocks CSRF
 * on top of SameSite=Lax.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly revocations: TokenRevocationService,
    private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const cookie = (req.cookies as Record<string, string | undefined> | undefined)?.[ACCESS_COOKIE];
    const raw = bearer ?? cookie;
    if (!raw) {
      if (this.reflector.getAllAndOverride<boolean>(OPTIONAL_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
      throw new UnauthorizedError();
    }

    if (!bearer && !SAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin && origin !== this.env.WEB_ORIGIN) throw new ForbiddenError('Cross-site request blocked');
    }

    const verified = await this.tokens.verifyAccess(raw);
    if (!verified) throw new UnauthorizedError('Your session has expired');
    if (await this.revocations.isRevoked(verified.id, verified.issuedAtMs)) {
      throw new UnauthorizedError('Your session has expired');
    }

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (roles?.length && !roles.includes(verified.role)) throw new ForbiddenError();

    req.actor = { id: verified.id, role: verified.role };
    return true;
  }
}

/** `@Auth()` = signed in; `@Auth('admin')` = signed in with one of these roles. */
export const Auth = (...roles: Role[]) => applyDecorators(SetMetadata(ROLES_KEY, roles), UseGuards(AuthGuard));

/**
 * Signed-in callers are identified, anonymous ones are let through (no actor). A token that
 * is present but expired still gets a 401, so clients refresh instead of silently reading
 * as a stranger.
 */
export const OptionalAuth = () => applyDecorators(SetMetadata(OPTIONAL_KEY, true), UseGuards(AuthGuard));

/** The caller on an `@OptionalAuth` route, or null for anonymous visitors. */
export const MaybeActor = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Actor | null => ctx.switchToHttp().getRequest<AuthedRequest>().actor ?? null,
);

/** The signed-in caller. Only valid on routes protected by `@Auth`. */
export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const actor = ctx.switchToHttp().getRequest<AuthedRequest>().actor;
  if (!actor) throw new UnauthorizedError();
  return actor;
});
