import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  type AuthResponse,
  LoginRequest,
  RefreshRequest,
  SignupRequest,
} from '@pods/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../../../platform/auth/auth.guard';
import { ENV, type Env } from '../../../platform/config/config.module';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import type { ClientMeta } from '../models/session.model';
import { AuthService } from '../services/auth.service';
import { toAuthView } from '../views/auth.view';

/** Mobile apps send this header and get tokens in the body instead of cookies. */
const isMobile = (req: FastifyRequest) => req.headers['x-pods-client'] === 'mobile';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('signup')
  async signup(
    @Body(new ZodPipe(SignupRequest)) body: SignupRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const session = await this.auth.signup(body, this.meta(req));
    void reply.status(201);
    return this.respond(session, req, reply);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(LoginRequest)) body: LoginRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    return this.respond(await this.auth.login(body, this.meta(req)), req, reply);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body(new ZodPipe(RefreshRequest)) body: RefreshRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    try {
      const session = await this.auth.refresh(body.refreshToken ?? this.cookie(req, REFRESH_COOKIE), this.meta(req));
      return this.respond(session, req, reply);
    } catch (e) {
      this.clearCookies(reply);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body(new ZodPipe(RefreshRequest)) body: RefreshRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken ?? this.cookie(req, REFRESH_COOKIE));
    this.clearCookies(reply);
  }

  private respond(session: Parameters<typeof toAuthView>[0], req: FastifyRequest, reply: FastifyReply) {
    if (isMobile(req)) return toAuthView(session, true);
    const base = this.cookieBase();
    void reply.setCookie(ACCESS_COOKIE, session.accessToken, { ...base, expires: session.accessTokenExpiresAt });
    void reply.setCookie(REFRESH_COOKIE, session.refreshToken, { ...base, expires: session.refreshTokenExpiresAt });
    return toAuthView(session, false);
  }

  private clearCookies(reply: FastifyReply) {
    const base = this.cookieBase();
    void reply.clearCookie(ACCESS_COOKIE, base);
    void reply.clearCookie(REFRESH_COOKIE, base);
  }

  private cookieBase() {
    return {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: 'lax' as const,
      path: '/',
      domain: this.env.COOKIE_DOMAIN,
    };
  }

  private cookie(req: FastifyRequest, name: string): string | undefined {
    return (req.cookies as Record<string, string | undefined> | undefined)?.[name];
  }

  private meta(req: FastifyRequest): ClientMeta {
    return { ip: req.ip, userAgent: req.headers['user-agent'] ?? null };
  }
}
