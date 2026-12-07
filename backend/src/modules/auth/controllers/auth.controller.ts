import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  type Accepted,
  ForgotPasswordRequest,
  type MeResponse,
  ResetPasswordRequest,
  TokenRequest,
  type AuthResponse,
  LoginRequest,
  RefreshRequest,
  SignupRequest,
} from '@pods/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { REFRESH_COOKIE } from '../../../platform/auth/auth.guard';
import { ENV, type Env } from '../../../platform/config/config.module';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { toMeView } from '../../users/views/user.view';
import type { ClientMeta, Session } from '../models/session.model';
import { AccountService } from '../services/account.service';
import { AuthService } from '../services/auth.service';
import { clearSessionCookies, deliverSession } from '../../../platform/auth/session-cookies';
import { toAuthView } from '../views/auth.view';


@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly account: AccountService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('signup')
  async signup(
    @Body(new ZodPipe(SignupRequest)) body: SignupRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const session = await this.auth.signup(body, this.meta(req));
    await this.account.sendVerification(session.user);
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

  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body(new ZodPipe(TokenRequest)) body: TokenRequest): Promise<MeResponse> {
    return toMeView(await this.account.verifyEmail(body.token));
  }

  @Post('password/forgot')
  @HttpCode(202)
  async forgot(@Body(new ZodPipe(ForgotPasswordRequest)) body: ForgotPasswordRequest, @Req() req: FastifyRequest): Promise<Accepted> {
    await this.account.forgotPassword(body.email, req.ip);
    return { ok: true };
  }

  @Post('password/reset')
  @HttpCode(200)
  async reset(@Body(new ZodPipe(ResetPasswordRequest)) body: ResetPasswordRequest): Promise<Accepted> {
    await this.account.resetPassword(body.token, body.password);
    return { ok: true };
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

  private respond(session: Session, req: FastifyRequest, reply: FastifyReply) {
    return toAuthView(session, deliverSession(session, req, reply, this.env));
  }

  private clearCookies(reply: FastifyReply) {
    clearSessionCookies(reply, this.env);
  }

  private cookie(req: FastifyRequest, name: string): string | undefined {
    return (req.cookies as Record<string, string | undefined> | undefined)?.[name];
  }

  private meta(req: FastifyRequest): ClientMeta {
    return { ip: req.ip, userAgent: req.headers['user-agent'] ?? null };
  }
}
