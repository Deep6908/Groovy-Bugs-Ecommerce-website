import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import { Check, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import 'react-toastify/dist/ReactToastify.css';
import Navbar from './components/Navbar';
import CartPage from './components/CartPage';
import ProductDetails, { Customize } from './components/ProductDetails';
import { Home, Shop, FAQs, StoreFooter } from './components/Storefront';
import Contact from './components/Contact';
import Story from './components/Story';
import SignIn from './components/SignIn';
import SignUp from './components/SignUp';
import UserProfile, { AccountLoading } from './components/UserProfile';
import OrderConfirmationPage from './components/OrderConfirmationPage';
import AdminOrdersPage, { StaffLoading } from './components/AdminOrdersPage';
import { AccountProvider, useAccount } from './context/AccountContext';
import { CartProvider, useCart } from './context/CartContext';
import './storefront.css';

const toastIcons = { success: Check, error: CircleAlert, warning: TriangleAlert, info: Info };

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
  const { pathname, state } = useLocation();
  const openingRequestDetails = pathname === '/cart/review' && state?.focusRequest === true;
  useEffect(() => { if (!openingRequestDetails) window.scrollTo(0, 0); }, [pathname, openingRequestDetails]);
  const account = useAccount();
  const authPage = pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up');
  const adminPage = pathname.startsWith('/admin');
  return <div className="gb-store">
    <ToastContainer position="top-right" theme="dark" className="gb-toasts" limit={3} hideProgressBar
      role="status" aria-label="Groovy Bugz notifications" icon={({ type }) => {
        const Icon = toastIcons[type] || Info;
        return <Icon size={18} aria-hidden="true" />;
      }} />
    {!authPage && !adminPage && <Navbar key={pathname} cartCount={cart.reduce((n, i) => n + i.quantity, 0)} />}
    {adminPage && <nav className="gb-staff-nav" aria-label="Staff navigation">
      <div className="gb-wrap">
        {account.user?.role === 'admin' && <Link to="/admin/orders" className="gb-brand"><img src="/images/groovy-bugz-mark.webp" width="36" height="36" alt="" />Groovy Bugz admin</Link>}
        <Link to="/" className="gb-text-link">Back to storefront</Link>
      </div>
    </nav>}
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/shop" element={<Shop />} />
      <Route path="/product/:id" element={<ProductDetails />} />
      {Object.entries({ posters: 'Posters', tees: 'Tees', 'tote-bags': 'Tote Bags', accessories: 'Accessories', 'pouch-bags': 'Pouch Bags', 'crop-tops': 'Crop Tops' }).map(([path, category]) => <Route key={path} path={'/' + path} element={<Shop category={category} />} />)}
      <Route path="/customise" element={<Customize />} /><Route path="/customize" element={<Customize />} />
      <Route path="/our-story" element={<Story />} /><Route path="/faqs" element={<FAQs />} /><Route path="/contact" element={<Contact />} />
      <Route path="/sign-in/*" element={<SignIn />} /><Route path="/sign-up/*" element={<SignUp />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/cart/review" element={<CartPage review />} />
      <Route path="/profile" element={<AccountRoute><UserProfile /></AccountRoute>} />
      <Route path="/order-confirmation/:orderId" element={<OrderConfirmationPage />} />
      <Route path="/admin" element={<Navigate to="/admin/orders" replace />} />
      <Route path="/admin/orders" element={<AccountRoute admin><AdminOrdersPage /></AccountRoute>} />
      <Route path="*" element={<div className="p-20 text-center"><h1>404 — Page unavailable</h1><Link to="/">Back home</Link></div>} />
    </Routes>
    {!authPage && !adminPage && <StoreFooter />}
  </div>;
}
export default function App() { return <BrowserRouter><AccountProvider><CartProvider><Content /></CartProvider></AccountProvider></BrowserRouter>; }
