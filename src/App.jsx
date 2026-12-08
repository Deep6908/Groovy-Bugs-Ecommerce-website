import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import Navbar from './components/Navbar';
import CartPage from './components/CartPage';
import ProductDetails, { Customize } from './components/ProductDetails';
import { Home, Shop, Story, FAQs, Contact, StoreFooter } from './components/Storefront';
import SignIn from './components/SignIn';
import SignUp from './components/SignUp';
import UserProfile, { AccountLoading } from './components/UserProfile';
import OrderConfirmationPage from './components/OrderConfirmationPage';
import AdminOrdersPage, { StaffLoading } from './components/AdminOrdersPage';
import { AccountProvider, useAccount } from './context/AccountContext';
import { CartProvider, useCart } from './context/CartContext';
import './storefront.css';

export function AccountRoute({ children, admin = false }) {
  const account = useAccount();
  const { pathname, search } = useLocation();
  if (account.status === 'loading') return admin ? <StaffLoading /> : <AccountLoading />;
  if (account.status === 'error') return <div role="alert" className="text-white p-12">{account.error} <button onClick={account.retry}>Retry account synchronization</button></div>;
  if (!account.user) {
    const signInSearch = admin ? '?' + new URLSearchParams({ returnTo: pathname + search }) : '';
    return <Navigate to={{ pathname: '/sign-in', search: signInSearch }} replace />;
  }
  if (admin && account.user.role !== 'admin') return <p role="alert" className="text-white p-12">Admin access required.</p>;
  return <React.Fragment key={account.identity}>{children}</React.Fragment>;
}
function Content() {
  const { cart } = useCart();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const account = useAccount();
  const authPage = pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up');
  const adminPage = pathname.startsWith('/admin');
  return <div className="gb-store">
    <ToastContainer position="top-right" theme="dark" />
    {!authPage && !adminPage && <Navbar key={pathname} cartCount={cart.reduce((n, i) => n + i.quantity, 0)} />}
    {adminPage && <nav className="gb-staff-nav" aria-label="Staff navigation"><Link to="/">Groovy Bugz store</Link>{account.user?.role === 'admin' && <Link to="/admin/orders">Order requests</Link>}</nav>}
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/shop" element={<Shop />} />
      <Route path="/product/:id" element={<ProductDetails />} />
      {Object.entries({ posters: 'Posters', tees: 'Tees', 'tote-bags': 'Tote Bags', accessories: 'Accessories', 'pouch-bags': 'Pouch Bags', 'crop-tops': 'Crop Tops' }).map(([path, category]) => <Route key={path} path={'/' + path} element={<Shop category={category} />} />)}
      <Route path="/customise" element={<Customize />} /><Route path="/customize" element={<Customize />} />
      <Route path="/our-story" element={<Story />} /><Route path="/faqs" element={<FAQs />} /><Route path="/contact" element={<Contact />} />
      <Route path="/sign-in/*" element={<SignIn />} /><Route path="/sign-up/*" element={<SignUp />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/profile" element={<AccountRoute><UserProfile /></AccountRoute>} />
      <Route path="/order-confirmation/:orderId" element={<OrderConfirmationPage />} />
      <Route path="/admin/orders" element={<AccountRoute admin><AdminOrdersPage /></AccountRoute>} />
      <Route path="*" element={<div className="p-20 text-center"><h1>404 — Page unavailable</h1><Link to="/">Back home</Link></div>} />
    </Routes>
    {!authPage && !adminPage && <StoreFooter />}
  </div>;
}
export default function App() { return <BrowserRouter><AccountProvider><CartProvider><Content /></CartProvider></AccountProvider></BrowserRouter>; }
