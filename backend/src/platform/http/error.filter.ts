import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { ErrorBody } from '@pods/contracts';
import type { FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './app-error';

/** Turns every thrown error into the contract error body `{ error: { code, message, fields? } }`. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const [status, body] = this.toBody(exception);
    if (status >= 500) this.log.error(exception instanceof Error ? exception.stack : exception);
    void reply.status(status).send(body);
  }

  private toBody(e: unknown): [number, ErrorBody] {
    if (e instanceof AppError) {
      return [e.status, { error: { code: e.code, message: e.message, fields: e.fields } }];
    }
    if (e instanceof ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of e.issues) (fields[issue.path.join('.') || '_'] ??= []).push(issue.message);
      return [422, { error: { code: 'validation_failed', message: 'Some fields are invalid', fields } }];
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const code = status === 404 ? 'not_found' : status === 401 ? 'unauthorized' : 'http_error';
      return [status, { error: { code, message: e.message } }];
    }
    return [500, { error: { code: 'internal', message: 'Something went wrong' } }];
  }
}
