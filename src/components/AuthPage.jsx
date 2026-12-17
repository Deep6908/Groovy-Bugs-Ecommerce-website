import React from 'react';
import { Link } from 'react-router-dom';
import { VinylLoading } from './GrooveBug';
import { FormSkeleton } from './LoadingSkeletons';

const appearance = {
  elements: {
    rootBox: 'gb-clerk-root', cardBox: 'gb-clerk-box', card: 'gb-clerk-card', formFieldLabel: 'gb-clerk-label', footerActionLink: 'gb-clerk-link',
    footerAction: 'gb-clerk-footer-action',
    formFieldAction: 'gb-clerk-link',
    alert: 'gb-clerk-message', alertText: 'gb-clerk-message',
    formFieldError: 'gb-clerk-message', formFieldWarning: 'gb-clerk-message',
    socialButtonsBlockButton: { borderColor: '#746a7e', minHeight: '44px' },
    formFieldInput: { borderColor: '#746a7e', minHeight: '44px' },
    formButtonPrimary: { minHeight: '44px' },
  },
};

export default function AuthPage({ Widget, title, ...routing }) {
  return <main className="gb-auth gb-wrap" aria-label={title}>
    <Link className="gb-brand" to="/" aria-label="Groovy Bugz home"><img src="/images/groovy-bugz-mark.webp" width="64" height="64" alt="" /><span>Groovy Bugz</span></Link>
    <Widget appearance={appearance} fallback={<section className="gb-auth-loading gb-account-panel">
      <h1>{title}</h1><VinylLoading compact>Loading {title.toLowerCase()}…</VinylLoading><FormSkeleton />
    </section>} {...routing} />
  </main>;
}
