import React, { createContext, useContext, useCallback } from 'react';
import { ClerkOfflineError } from '@clerk/react/errors';
export const FixtureIdentity = createContext('guest');
export function useAuth() {
  const role = useContext(FixtureIdentity);
  const getToken = useCallback(async () => {
    const failure = sessionStorage.getItem('fixture-token-failure');
    if (failure === 'offline') throw new ClerkOfflineError('Synthetic offline failure');
    return role === 'guest' || failure === 'missing' ? null : role;
  }, [role]);
  return { isLoaded: true, isSignedIn: role !== 'guest', userId: role === 'guest' ? null : `test-${role}`, getToken };
}
export const useUser = () => ({ isLoaded: true, user: { firstName: 'Synthetic', lastName: '', fullName: 'Synthetic', primaryEmailAddress: { emailAddress: 'synthetic@example.invalid' }, createdAt: Date.now() } });
export const useClerk = () => ({ openSignIn() {}, signOut({ redirectUrl = '/' } = {}) { sessionStorage.setItem('fixture-role', 'guest'); window.location.assign(redirectUrl); } });
export function UserButton({ appearance }) { return <button type="button" className={appearance?.elements?.userButtonTrigger} aria-label="Test account"><span style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: '50%', background: '#7d239f' }}>S</span></button>; }
export function SignInButton({ children }) { return children; }
export function SignIn({ forceRedirectUrl, fallbackRedirectUrl }) {
  return <button type="button" onClick={() => {
    sessionStorage.setItem('fixture-role', 'admin');
    window.location.assign(forceRedirectUrl || fallbackRedirectUrl || '/');
  }}>Sign in as test admin</button>;
}
export function SignUp() { return <p>Test identity signup fixture</p>; }
