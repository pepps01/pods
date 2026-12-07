import { Body, Controller, Delete, HttpCode, Put } from '@nestjs/common';
import { PushTokenRequest } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { PushService } from '../services/push.service';

/** The app registers its Expo push token after sign-in and removes it on sign-out. */
@Controller('me/push-tokens')
@Auth()
export class PushTokensController {
  constructor(private readonly push: PushService) {}

  @Put()
  @HttpCode(204)
  async register(@CurrentActor() actor: Actor, @Body(new ZodPipe(PushTokenRequest)) body: PushTokenRequest): Promise<void> {
    await this.push.register(actor, body.token, body.platform);
  }

  @Delete()
  @HttpCode(204)
  async unregister(@CurrentActor() actor: Actor, @Body(new ZodPipe(PushTokenRequest.pick({ token: true }))) body: { token: string }): Promise<void> {
    await this.push.unregister(actor, body.token);
  }
}
