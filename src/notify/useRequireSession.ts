import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { useSession } from '../store/session';
import { rememberRoute } from './pending';

/**
 * For screens a notification can open directly (/chat/<id>, /notifications). Opened without a
 * session (a cold start from a notification): remembers `route` and goes to the games list,
 * which restores a game; the tabs then open `route`. A session that ends while the screen is
 * open is left to the tabs layout (back to the games list, nothing remembered).
 * true while a session exists.
 */
export function useRequireSession(route: string): boolean {
  const router = useRouter();
  const signedIn = useSession((s) => !!s.current);
  const hadSession = useRef(signedIn);

  useEffect(() => {
    if (signedIn) {
      hadSession.current = true;
      return;
    }
    if (hadSession.current) return;
    hadSession.current = true; // (once)
    rememberRoute(route);
    router.replace('/');
  }, [signedIn, route, router]);

  return signedIn;
}
