/**
 * Domain errors thrown by services. They carry no HTTP types; the error filter maps
 * them to status codes, so the same service works under the worker as well.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(entity: string) {
    super('not_found', `${entity} not found`, 404);
  }
}

export class ValidationError extends AppError {
  constructor(fields: Record<string, string[]>, message = 'Some fields are invalid') {
    super('validation_failed', message, 422, fields);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Sign in to continue', code = 'unauthorized') {
    super(code, message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this') {
    super('forbidden', message, 403);
  }
}

export class ConflictError extends AppError {
  constructor(code: string, message: string) {
    super(code, message, 409);
  }
}
