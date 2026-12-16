import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { setTokenGetter, userAPI, errorMessage } from '../services/api';
const AccountContext = createContext();
export const useAccount = () => useContext(AccountContext);
export function AccountProvider({ children }) {
  const { isLoaded, isSignedIn, userId, sessionId, getToken } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key: null, status: 'loading', user: null });
  const key = isSignedIn ? userId : 'guest';
  useLayoutEffect(() => {
    let current = true;
    setTokenGetter(isLoaded && isSignedIn ? getToken : null, isLoaded && isSignedIn ? userId : null);
    setState({ key, status: 'loading', user: null });
    if (!isLoaded) return () => { current = false; setTokenGetter(null); };
    if (!isSignedIn) { setState({ key, status: 'ready', user: null }); return () => { current = false; setTokenGetter(null); }; }
    userAPI.sync(userId).then(data => { if (current) setState({ key, status: 'ready', user: data.user }); })
      .catch(error => { if (current) setState({ key, status: 'error', user: null, error: errorMessage(error) }); });
    return () => { current = false; setTokenGetter(null); };
  }, [isLoaded, isSignedIn, userId, sessionId, getToken, attempt, key]);
  // Do not render a previous account's role or data even for the render before effect cleanup.
  const visible = state.key === key && isLoaded ? state : { key, status: 'loading', user: null };
  return <AccountContext.Provider value={{ ...visible, identity: key, retry: () => setAttempt(n => n + 1),
    updateProfile: profile => setState(previous => previous.key === key && previous.user?.clerkId === key ? { ...previous, user: { ...previous.user, ...profile } } : previous),
  }}>{children}</AccountContext.Provider>;
}
