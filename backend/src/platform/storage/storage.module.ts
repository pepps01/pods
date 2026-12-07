import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { S3Storage } from './s3.storage';
import { STORAGE } from './storage.port';

@Global()
@Module({
  providers: [{ provide: STORAGE, inject: [ENV], useFactory: (env: Env) => new S3Storage(env) }],
  exports: [STORAGE],
})
export class StorageModule {}
