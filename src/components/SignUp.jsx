import React from 'react';
import { SignUp as ClerkSignUp } from '@clerk/clerk-react';
import AuthPage from './AuthPage';

export default function SignUp() {
  return <AuthPage title="Sign up" Widget={ClerkSignUp} routing="path" path="/sign-up" signInUrl="/sign-in" />;
}
