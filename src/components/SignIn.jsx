import React from 'react';
import { SignIn as ClerkSignIn } from '@clerk/clerk-react';
import { useSearchParams } from 'react-router-dom';
import AuthPage from './AuthPage';

function staffReturnUrl(values) {
  if (!values.length) return undefined;
  if (values.length !== 1) return '/';
  const [destination] = values;
  try {
    decodeURI(destination);
    const url = new URL(destination, window.location.origin);
    if (destination === '/admin/orders' + url.search) return destination;
  } catch {
    return '/';
  }
  return '/';
}

export default function SignIn() {
  const [query] = useSearchParams();
  return <AuthPage title="Sign in" Widget={ClerkSignIn} routing="path" path="/sign-in" signUpUrl="/sign-up"
    forceRedirectUrl={staffReturnUrl(query.getAll('returnTo'))} />;
}
