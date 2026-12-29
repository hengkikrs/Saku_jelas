'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  logOut: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function loginError(err: unknown): string {
  const code = String((err as { code?: string } | null)?.code ?? '');
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return 'Login belum selesai karena jendela Google ditutup. Coba lagi bila Anda ingin masuk.';
    case 'auth/popup-blocked':
      return 'Browser memblokir jendela login Google. Izinkan pop-up untuk situs ini, lalu coba lagi.';
    case 'auth/unauthorized-domain':
      return `Login Google belum diaktifkan untuk ${window.location.hostname}. Pemilik aplikasi perlu menambahkan alamat ini di Firebase Console, menu Authentication, Settings, Authorized domains. Sementara itu catatan Anda tetap tersimpan di perangkat ini.`;
    case 'auth/operation-not-allowed':
      return 'Login Google belum dinyalakan di Firebase Console, menu Authentication, Sign-in method.';
    case 'auth/network-request-failed':
      return 'Tidak bisa menghubungi Google. Periksa koneksi internet, lalu coba lagi.';
    case 'auth/user-disabled':
      return 'Akun Google ini dinonaktifkan untuk CuanChill.';
    default:
      return `Gagal masuk dengan Google${code ? ` (${code})` : ''}. Anda tetap bisa memakai CuanChill tanpa akun.`;
  }
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(loginError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch {
      setAuthError('Gagal keluar dari akun.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{ user, authReady, authError, signingIn, signInWithGoogle, logOut, clearAuthError }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
