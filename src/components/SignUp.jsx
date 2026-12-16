import React from 'react';
import { SignUp as ClerkSignUp } from '@clerk/clerk-react';
import AuthPage from './AuthPage';
import { useSearchParams } from 'react-router-dom';
import { authLink, authReturn } from '../services/authReturn';

export default function SignUp() {
  const [query] = useSearchParams();
  const destination = authReturn(query.getAll('returnTo'));
  return <AuthPage title="Sign up" Widget={ClerkSignUp} routing="path" path="/sign-up" signInUrl={authLink('/sign-in', destination)}
    forceRedirectUrl={destination} signInForceRedirectUrl={destination} />;
}
