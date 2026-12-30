import { createMiddleware } from '@tanstack/react-start'
import { sessionToken } from './session.server'
import { db } from './db.server'
import { backendRequest } from './backend.server'

export const requireLocalAuth = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const token = sessionToken();
    if (!token) throw new Error('Unauthorized: No session');

    const user = await backendRequest('/auth/me', { headers: { Authorization: 'Bearer ' + token } });
    if (user.mfa_required) throw new Error('MFA enrollment required');
    const claims = { sub: user.id, role: user.role, email: user.email };
    return next({
      context: {
        db: db.forUser(claims.sub, claims.role),
        userId: claims.sub,
        claims: claims,
      },
    });
  }
);
