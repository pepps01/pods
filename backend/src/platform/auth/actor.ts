import type { Role } from '@pods/contracts';

/** The authenticated caller, as services see it. Contains no HTTP details. */
export interface Actor {
  id: string;
  role: Role;
}

export const isAdmin = (a: Actor) => a.role === 'admin';
