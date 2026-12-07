import { Module } from '@nestjs/common';
import { MeController } from './controllers/me.controller';
import { USERS_REPOSITORY } from './repositories/users.repository';
import { DrizzleUsersRepository } from './repositories/users.repository.drizzle';
import { UsersService } from './services/users.service';

@Module({
  controllers: [MeController],
  providers: [UsersService, { provide: USERS_REPOSITORY, useClass: DrizzleUsersRepository }],
  exports: [UsersService],
})
export class UsersModule {}
