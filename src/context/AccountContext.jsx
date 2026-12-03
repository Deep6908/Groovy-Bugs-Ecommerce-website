import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { setTokenGetter, userAPI, errorMessage } from '../services/api';
const AccountContext = createContext();
export const useAccount = () => useContext(AccountContext);
export function AccountProvider({ children }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key: null, status: 'loading', user: null });
  const key = isSignedIn ? userId : 'guest';
  useEffect(() => {
    let current = true;
    setTokenGetter(isSignedIn ? getToken : null, userId);
    setState({ key, status: 'loading', user: null });
    if (!isLoaded) return () => { current = false; setTokenGetter(null); };
    if (!isSignedIn) { setState({ key, status: 'ready', user: null }); return () => { current = false; setTokenGetter(null); }; }
    userAPI.sync().then(data => { if (current) setState({ key, status: 'ready', user: data.user }); })
      .catch(error => { if (current) setState({ key, status: 'error', user: null, error: errorMessage(error) }); });
    return () => { current = false; setTokenGetter(null); };
  }, [isLoaded, isSignedIn, userId, getToken, attempt, key]);
  // Do not render a previous account's role or data even for the render before effect cleanup.
  const visible = state.key === key && isLoaded ? state : { key, status: 'loading', user: null };
  return <AccountContext.Provider value={{ ...visible, identity: key, retry: () => setAttempt(n => n + 1) }}>{children}</AccountContext.Provider>;
}
