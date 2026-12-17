import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { UserButton, useAuth } from '@clerk/react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { useAccount } from '../context/AccountContext';

const links = [['/', 'Home'], ['/shop', 'Shop'], ['/customise', 'Customize'], ['/our-story', 'Our Story'], ['/faqs', 'FAQs'], ['/contact', 'Contact']];

export default function Navbar({ cartCount }) {
  const { isSignedIn } = useAuth();
  const { user } = useAccount();
  const [open, setOpen] = useState(false);
  const header = useRef(null);
  const toggle = useRef(null);
  const navigation = useRef(null);
  const focusOnOpen = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (focusOnOpen.current && navigation.current) {
      const firstVisibleLink = [...navigation.current.querySelectorAll('a')].find(link => link.getClientRects().length);
      firstVisibleLink?.focus();
    }
    const dismissOutside = event => { if (!header.current?.contains(event.target)) setOpen(false); };
    const dismissEscape = event => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissEscape);
    };
  }, [open]);
  return <header className="gb-header" ref={header}>
    <a className="gb-skip" href="#main-content">Skip to content</a>
    <div className="gb-wrap gb-nav">
      <Link to="/" className="gb-brand" aria-label="Groovy Bugz home"><img src="/images/groovy-bugz-mark.webp" width="48" height="48" alt="" /><span>Groovy Bugz</span></Link>
      <nav ref={navigation} id="site-navigation" aria-label="Main navigation" className={open ? 'gb-navlinks is-open' : 'gb-navlinks'}>
        {!isSignedIn && <Link className="gb-menu-sign-in" to="/sign-in" onClick={() => setOpen(false)}>Sign in</Link>}
        {links.map(([path, label]) => <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)}>{label}</NavLink>)}
        {user?.role === 'admin' && <Link to="/admin/orders" onClick={() => setOpen(false)}>Admin requests</Link>}
        {isSignedIn && <Link to="/profile" onClick={() => setOpen(false)}>Account</Link>}
      </nav>
      <div className="gb-nav-actions">
        {isSignedIn ? <UserButton appearance={{ elements: { userButtonTrigger: 'gb-account-trigger' } }} /> : <Link className="gb-sign-in" to="/sign-in">Sign in</Link>}
        <Link to="/cart" className="gb-cart-link" aria-label={`Request cart (${cartCount})`}><ShoppingBag size={17} aria-hidden="true" /><span>{cartCount}</span></Link>
        <button ref={toggle} type="button" className="gb-menu" aria-label={open ? 'Close menu' : 'Open menu'} aria-controls="site-navigation" aria-expanded={open} onClick={event => { focusOnOpen.current = event.detail === 0; setOpen(!open); }}>{open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}</button>
      </div>
    </div>
  </header>;
}
