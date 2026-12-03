import React, { useEffect, useId, useRef } from 'react';

function useVisibleAnimation(animated = true) {
  const svg = useRef(null);
  useEffect(() => {
    if (!animated) return;
    const markVisibility = () => svg.current?.toggleAttribute('data-paused', document.hidden);
    markVisibility();
    document.addEventListener('visibilitychange', markVisibility);
    return () => document.removeEventListener('visibilitychange', markVisibility);
  }, [animated]);
  return svg;
}

function Ladybug() {
  return <>
    <g className="gb-bug-legs" fill="none" stroke="#805561" strokeWidth="2.5" strokeLinecap="round">
      <path d="m12 23-6-4m4 8-7 1m9 3-6 5m19-15 5-6m-3 10 7-1m-7 5 5 5" />
    </g>
    <path d="M23 20c2-6 8-7 10-3 3 4 0 8-6 8" fill="#241b1b" />
    <ellipse cx="18" cy="26" rx="12" ry="9" transform="rotate(-20 18 26)" fill="#b83246" stroke="#48222a" strokeWidth="1.5" />
    <path d="M8 29c7-1 15-3 21-8" fill="none" stroke="#331e21" strokeWidth="1.2" />
    <path d="M9 25c1-4 3-6 6-7" fill="none" stroke="#d6a51c" strokeWidth="2" strokeLinecap="round" />
    <g fill="#241b1b"><circle cx="17" cy="23" r="2" /><circle cx="14" cy="30" r="2.3" /><circle cx="22" cy="28" r="2.4" /></g>
  </>;
}

export function GrooveBug({ saved = false }) {
  const svg = useVisibleAnimation(!saved);
  return <svg ref={svg} className={`gb-groove-bug ${saved ? 'gb-bug-saved' : ''}`} viewBox="0 0 100 48" aria-hidden="true" focusable="false">
    <path d="M4 34c16 8 29 9 43 2S72 18 96 21M4 40c19 8 33 8 46 0s25-15 46-14" fill="none" stroke="currentColor" opacity=".24" />
    <path className="gb-bug-track" d="M17 38c11 4 21 2 30-2s12-7 19-10" fill="none" strokeWidth="2" strokeLinecap="round" />
    <g className="gb-bug-route"><Ladybug /></g>
    {saved && <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="85" cy="15" r="11" /><path d="m80 15 3 3 7-7" /></g>}
  </svg>;
}

export function VinylLoading({ children, compact = false }) {
  const svg = useVisibleAnimation();
  const trail = useId();
  return <div className={`gb-vinyl-loading${compact ? ' gb-vinyl-compact' : ''}`} role="status">
    <svg ref={svg} className="gb-vinyl" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <defs><linearGradient id={trail}><stop stopColor="var(--gb-gold)" stopOpacity="0" /><stop offset="1" stopColor="#ffd466" /></linearGradient></defs>
      <circle cx="48" cy="48" r="42" fill="var(--gb-ink)" stroke="var(--gb-control)" />
      <g fill="none" stroke="var(--gb-control)" opacity=".66">
        {[36, 31, 26, 21, 16].map(radius => <circle key={radius} cx="48" cy="48" r={radius} />)}
      </g>
      <circle cx="48" cy="48" r="11" fill="var(--gb-paper)" />
      <circle cx="48" cy="48" r="2" fill="var(--gb-ink)" />
      <g className="gb-vinyl-orbit">
        <path d="M16.82 30A36 36 0 0 1 70.16 19.63" fill="none" stroke={`url(#${trail})`} strokeWidth="3.5" strokeLinecap="round" />
        <g transform="translate(70.16 19.63) rotate(50) scale(.57) translate(-18 -26)"><Ladybug /></g>
      </g>
    </svg>
    <span>{children}</span>
  </div>;
}

export default function LoadingStatus({ children, className = '' }) {
  return <div className={`gb-loading ${className}`} role="status"><GrooveBug />{children}</div>;
}
