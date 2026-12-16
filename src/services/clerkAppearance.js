const localPreview = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

const footer = {
  background: 'var(--gb-surface)',
  borderTop: '1px solid var(--gb-line)',
};

export const clerkAppearance = {
  variables: {
    colorBackground: '#19171d', colorForeground: '#eee9df', colorMuted: '#231e29', colorMutedForeground: '#b8b0bd',
    colorPrimary: '#a72b44', colorPrimaryForeground: '#eee9df', colorInput: '#100f12', colorInputForeground: '#eee9df',
    colorNeutral: '#eee9df', colorRing: 'rgba(199, 169, 241, 0.15)', colorDanger: '#ff9aac', borderRadius: '0.35rem',
    fontFamily: 'system-ui, sans-serif', fontFamilyButtons: 'system-ui, sans-serif',
  },
  options: {
    showOptionalFields: true,
    // Preview the production styling locally. Deployed builds still signal development credentials.
    unsafe_disableDevelopmentModeWarnings: localPreview,
  },
  elements: {
    footer,
    footerActionText: { color: 'var(--gb-muted)' },
    userButtonPopoverCard: { background: 'var(--gb-surface)', border: '1px solid var(--gb-line)' },
    userButtonPopoverFooter: footer,
  },
};
