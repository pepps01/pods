import { ApiError } from '@pods/api-client';

/** One line for an admin form: field messages if any, else the error message. */
export const adminErrorText = (e: unknown) =>
  e instanceof ApiError
    ? e.fields
      ? Object.values(e.fields).flat().join(' · ')
      : e.message
    : e instanceof Error
      ? e.message
      : 'Something went wrong';
