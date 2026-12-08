import React, { createContext, useContext, useCallback } from 'react';
export const FixtureIdentity = createContext('guest');
export function useAuth() {
  const role = useContext(FixtureIdentity); const getToken = useCallback(async () => role === 'guest' ? null : role, [role]);
  return { isLoaded: true, isSignedIn: role !== 'guest', userId: role === 'guest' ? null : `test-${role}`, getToken };
}
export const useUser = () => ({ isLoaded: true, user: { firstName: 'Synthetic', lastName: '', fullName: 'Synthetic', primaryEmailAddress: { emailAddress: 'synthetic@example.invalid' }, createdAt: Date.now() } });
export const useClerk = () => ({ openSignIn() {} });
export function UserButton() { return <span>Test account</span>; }
export function SignInButton({ children }) { return children; }
export function SignIn({ forceRedirectUrl, fallbackRedirectUrl }) {
  return <button type="button" onClick={() => {
    sessionStorage.setItem('fixture-role', 'admin');
    window.location.assign(forceRedirectUrl || fallbackRedirectUrl || '/');
  }}>Sign in as test admin</button>;
}
export function SignUp() { return <p>Test identity signup fixture</p>; }
