import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/**
 * Validates a request part against a contract schema:
 * `@Body(new ZodPipe(SignupRequest)) body: SignupRequest`.
 * A ZodError is turned into a 422 by the ErrorFilter.
 */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    return this.schema.parse(value);
  }
}
