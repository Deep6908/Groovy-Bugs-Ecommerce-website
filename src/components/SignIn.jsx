import React from 'react';
import { SignIn as ClerkSignIn } from '@clerk/clerk-react';
import { useSearchParams } from 'react-router-dom';
import AuthPage from './AuthPage';
import { authLink, authReturn } from '../services/authReturn';

export default function SignIn() {
  const [query] = useSearchParams();
  const destination = authReturn(query.getAll('returnTo'));
  return <AuthPage title="Sign in" Widget={ClerkSignIn} routing="path" path="/sign-in" signUpUrl={authLink('/sign-up', destination)}
    forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />;
}
