import { Controller, Get } from '@nestjs/common';
import type { MeResponse } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { UsersService } from '../services/users.service';
import { toMeView } from '../views/user.view';

@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Auth()
  async me(@CurrentActor() actor: Actor): Promise<MeResponse> {
    return toMeView(await this.users.getById(actor.id));
  }
}
