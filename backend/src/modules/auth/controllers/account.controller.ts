import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import {
  type Accepted,
  type AuthResponse,
  ChangePasswordRequest,
  DeleteAccountRequest,
  type MeResponse,
  ProfileUpdate,
} from '@pods/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ENV, type Env } from '../../../platform/config/config.module';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { toMeView } from '../../users/views/user.view';
import type { ClientMeta, Session } from '../models/session.model';
import { AccountService } from '../services/account.service';
import { clearSessionCookies, deliverSession } from '../../../platform/auth/session-cookies';
import { toAuthView } from '../views/auth.view';

/** The signed-in person's own account (M1 profile/creator mode, M9 export/delete). */
@Controller('me')
@Auth()
export class AccountController {
  constructor(
    private readonly account: AccountService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private respond(session: Session, req: FastifyRequest, reply: FastifyReply) {
    return toAuthView(session, deliverSession(session, req, reply, this.env));
  }

  private meta(req: FastifyRequest): ClientMeta {
    return { ip: req.ip, userAgent: req.headers['user-agent'] ?? null };
  }

  @Patch('profile')
  async profile(@CurrentActor() actor: Actor, @Body(new ZodPipe(ProfileUpdate)) body: ProfileUpdate): Promise<MeResponse> {
    return toMeView(await this.account.updateProfile(actor, body));
  }

  @Post('verify-email/resend')
  @HttpCode(202)
  async resend(@CurrentActor() actor: Actor): Promise<Accepted> {
    await this.account.resendVerification(actor);
    return { ok: true };
  }

  @Post('password')
  @HttpCode(200)
  async password(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(ChangePasswordRequest)) body: ChangePasswordRequest,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const session = await this.account.changePassword(actor, body.currentPassword, body.newPassword, this.meta(req));
    return this.respond(session, req, reply);
  }

  @Post('creator')
  @HttpCode(200)
  async creator(@CurrentActor() actor: Actor, @Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply): Promise<AuthResponse> {
    return this.respond(await this.account.becomeCreator(actor, this.meta(req)), req, reply);
  }

  @Get('export')
  async export(@CurrentActor() actor: Actor, @Res({ passthrough: true }) reply: FastifyReply): Promise<Record<string, unknown>> {
    void reply.header('Content-Disposition', 'attachment; filename="pods-data.json"').header('Cache-Control', 'no-store');
    return this.account.exportData(actor);
  }

  @Delete()
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(DeleteAccountRequest)) body: DeleteAccountRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.account.deleteAccount(actor, body.password);
    clearSessionCookies(reply, this.env);
  }
}
