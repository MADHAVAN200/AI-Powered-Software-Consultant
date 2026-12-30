import { getSession } from './roles';
function getLocalSession() {
  const session = getSession();
  return session ? { user: { id: session.userId, email: session.username, user_metadata: { full_name: session.full_name || session.username } } } : null;
}
export const db = { auth: {
  getSession: async () => ({ data: { session: getLocalSession() }, error: null }),
  getUser: async () => ({ data: { user: getLocalSession()?.user || null }, error: null }),
} };
