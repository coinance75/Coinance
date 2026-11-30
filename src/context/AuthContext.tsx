import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { KycStatus, UserProfile, UserRole } from '@/types';
import { supabase } from '@/lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  loading: boolean;
  signUp: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; error?: string }>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<{ ok: boolean; error?: string }>;
  startKyc: () => Promise<{ ok: boolean; error?: string }>;
  enable2FA: (secret: string) => Promise<{ ok: boolean; error?: string }>;
  disable2FA: () => Promise<{ ok: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STARTING_WALLETS: { asset: string; walletType: string; balance: number }[] = [
  { asset: 'USDT', walletType: 'funding', balance: 50_000 },
  { asset: 'USDT', walletType: 'spot', balance: 10_000 },
  { asset: 'USDT', walletType: 'futures', balance: 10_000 },
];

async function seedWallets(userId: string) {
  // Create initial wallets for a new user.
  const rows = STARTING_WALLETS.map((w) => ({
    user_id: userId,
    asset: w.asset,
    wallet_type: w.walletType,
    balance: w.balance,
  }));
  await supabase.from('wallets').upsert(rows, { onConflict: 'user_id,asset,wallet_type' });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (uid: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, display_name, role, kyc_status, kyc_tier, two_factor_enabled, two_factor_secret, country, frozen')
      .eq('id', uid)
      .maybeSingle();

    if (error) return;
    if (data) {
      setProfile({
        id: data.id,
        email: data.email,
        displayName: data.display_name,
        role: data.role as UserRole,
        kycStatus: data.kyc_status as KycStatus,
        kycTier: data.kyc_tier,
        twoFactorEnabled: data.two_factor_enabled,
        twoFactorSecret: data.two_factor_secret,
        country: data.country,
        frozen: data.frozen ?? false,
      });
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) {
        fetchProfile(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      if (sess?.user) {
        (async () => {
          await fetchProfile(sess.user.id);
        })();
      } else {
        setProfile(null);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [fetchProfile]);

  const signUp = useCallback(
    async (email: string, password: string, displayName: string): Promise<{ ok: boolean; error?: string }> => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName },
        },
      });
      if (error) return { ok: false, error: error.message };
      if (!data.user) return { ok: false, error: 'Sign-up failed' };

      // Trigger on_auth_user_created creates profile + starter wallets on auth.users insert.
      // Only run fallback client upsert if a session is active and the row isn't visible yet.
      if (data.session) {
        const { data: existingProfile } = await supabase
          .from('profiles')
          .select('id')
          .eq('id', data.user.id)
          .maybeSingle();

        if (!existingProfile) {
          await supabase.from('profiles').insert({
            id: data.user.id,
            email,
            display_name: displayName,
            role: 'user',
            kyc_status: 'unverified',
            kyc_tier: 0,
            two_factor_enabled: false,
            frozen: false,
          });
          await seedWallets(data.user.id);
        }
      }
      await fetchProfile(data.user.id);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };
      if (data.user) await fetchProfile(data.user.id);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>): Promise<{ ok: boolean; error?: string }> => {
      if (!session?.user) return { ok: false, error: 'Not authenticated' };
      const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.displayName !== undefined) dbPatch.display_name = patch.displayName;
      if (patch.country !== undefined) dbPatch.country = patch.country;
      if (patch.twoFactorEnabled !== undefined) dbPatch.two_factor_enabled = patch.twoFactorEnabled;
      if (patch.twoFactorSecret !== undefined) dbPatch.two_factor_secret = patch.twoFactorSecret;

      const { error } = await supabase.from('profiles').update(dbPatch).eq('id', session.user.id);
      if (error) return { ok: false, error: error.message };
      await fetchProfile(session.user.id);
      return { ok: true };
    },
    [session, fetchProfile],
  );

  const startKyc = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!session?.user) return { ok: false, error: 'Not authenticated' };
    const { error } = await supabase.rpc('submit_kyc', { p_country: profile?.country ?? null });
    if (error) return { ok: false, error: error.message };
    await fetchProfile(session.user.id);
    return { ok: true };
  }, [session, profile?.country, fetchProfile]);

  const enable2FA = useCallback(
    async (secret: string): Promise<{ ok: boolean; error?: string }> => {
      return updateProfile({ twoFactorEnabled: true, twoFactorSecret: secret });
    },
    [updateProfile],
  );

  const disable2FA = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    return updateProfile({ twoFactorEnabled: false, twoFactorSecret: null });
  }, [updateProfile]);

  const isAdmin = profile?.role === 'admin';

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isAdmin,
      loading,
      signUp,
      signIn,
      signOut,
      updateProfile,
      startKyc,
      enable2FA,
      disable2FA,
    }),
    [session, profile, isAdmin, loading, signUp, signIn, signOut, updateProfile, startKyc, enable2FA, disable2FA],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
