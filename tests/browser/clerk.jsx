import React, { createContext, useContext, useCallback } from 'react';
export const FixtureIdentity = createContext('guest');
export function useAuth() {
  const role = useContext(FixtureIdentity);
  const getToken = useCallback(async () => role === 'guest' || sessionStorage.getItem('fixture-missing-token') ? null : role, [role]);
  return { isLoaded: true, isSignedIn: role !== 'guest', userId: role === 'guest' ? null : `test-${role}`, getToken };
}
export const useUser = () => ({ isLoaded: true, user: { firstName: 'Synthetic', lastName: '', fullName: 'Synthetic', primaryEmailAddress: { emailAddress: 'synthetic@example.invalid' }, createdAt: Date.now() } });
export const useClerk = () => ({ openSignIn() {}, signOut({ redirectUrl = '/' } = {}) { sessionStorage.setItem('fixture-role', 'guest'); window.location.assign(redirectUrl); } });
export function UserButton() { return <span aria-label="Test account" style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: '50%', background: '#7d239f' }}>S</span>; }
export function SignInButton({ children }) { return children; }
export function SignIn({ forceRedirectUrl, fallbackRedirectUrl }) {
  return <button type="button" onClick={() => {
    sessionStorage.setItem('fixture-role', 'admin');
    window.location.assign(forceRedirectUrl || fallbackRedirectUrl || '/');
  }}>Sign in as test admin</button>;
}
export function SignUp() { return <p>Test identity signup fixture</p>; }
