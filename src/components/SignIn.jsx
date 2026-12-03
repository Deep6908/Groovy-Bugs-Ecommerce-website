import React from 'react';
import { SignIn as ClerkSignIn } from '@clerk/clerk-react';
import AuthPage from './AuthPage';

export default function SignIn() {
  return <AuthPage title="Sign in" Widget={ClerkSignIn} routing="path" path="/sign-in" signUpUrl="/sign-up" />;
}
