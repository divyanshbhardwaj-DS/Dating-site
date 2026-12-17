import { createContext } from 'react';
import type { UserProfile, WalletInfo } from '../api/client';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'needs-profile';

export interface AuthContextType {
  profile: UserProfile | null;
  wallet: WalletInfo | null;
  jwt: string | null;
  status: AuthStatus;
  loading: boolean;
  profileLoading: boolean;
  error: string | null;
  notice: string | null;

  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: {
    display_name?: string;
    gender?: 'male' | 'female' | 'other';
  }) => Promise<UserProfile>;
  setWalletBalance: (balance: number) => void;
  clearError: () => void;
  clearNotice: () => void;
}

export const AuthContext = createContext<AuthContextType | null>(null);
