import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import type { ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { getUserProfile, UserProfile } from '@/services/supabaseApi';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
  refetchProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Antes isto era um hook solto. Como cada componente que o chamava criava a sua
 * propria subscricao de auth e buscava o perfil outra vez, o mesmo perfil era
 * carregado cinco ou seis vezes por navegacao e os estados saiam dessincronizados.
 * Agora ha uma unica fonte de verdade no topo da arvore.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const mountedRef = useRef(true);
  // Evita buscas concorrentes do mesmo perfil quando varios eventos chegam juntos
  const inFlightRef = useRef<Promise<void> | null>(null);

  const fetchProfile = useCallback(async () => {
    if (inFlightRef.current) return inFlightRef.current;

    const task = (async () => {
      try {
        const profileData = await getUserProfile();
        if (mountedRef.current) setProfile(profileData);
      } catch (error) {
        console.error('Error fetching profile:', error);
        if (mountedRef.current) setProfile(null);
      } finally {
        if (mountedRef.current) setIsLoading(false);
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!mountedRef.current) return;

        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (nextSession?.user) {
          // Adiado para fora do callback: chamadas ao Supabase aqui dentro
          // podem bloquear o proprio cliente de auth.
          setTimeout(() => {
            if (mountedRef.current) void fetchProfile();
          }, 0);
        } else {
          setProfile(null);
          setIsLoading(false);
        }
      },
    );

    const getInitialSession = async () => {
      try {
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();

        if (!mountedRef.current) return;

        if (error) {
          console.error('Error getting session:', error);
          setIsLoading(false);
          return;
        }

        setSession(initialSession);
        setUser(initialSession?.user ?? null);

        if (initialSession?.user) {
          await fetchProfile();
        } else {
          setIsLoading(false);
        }
      } catch (error) {
        console.error('Error in getInitialSession:', error);
        if (mountedRef.current) setIsLoading(false);
      }
    };

    void getInitialSession();

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signOut = useCallback(async () => {
    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('supabase.') || key.includes('sb-')) {
          localStorage.removeItem(key);
        }
      });

      await supabase.auth.signOut({ scope: 'global' });

      setUser(null);
      setProfile(null);
      setSession(null);
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      // Recarrega para garantir estado limpo em todas as queries em cache
      window.location.href = '/';
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, session, profile, isLoading, signOut, refetchProfile: fetchProfile }),
    [user, session, profile, isLoading, signOut, fetchProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  }
  return context;
};
