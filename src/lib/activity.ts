import { db, schema } from '../db';
import { log } from './logger';

// A simple audit trail of what was changed in the admin, and by whom. Never blocks the change itself.
export async function logActivity(user: { email: string } | string, action: string, target = '') {
  try {
    await db.insert(schema.activity).values({
      userEmail: typeof user === 'string' ? user : user.email,
      action: action.slice(0, 120),
      target: target.slice(0, 200),
    });
  } catch (err) {
    log.error('could not record activity', { err });
  }
}
