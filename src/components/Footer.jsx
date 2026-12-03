import React, { useRef, useState } from "react";
import emailjs from '@emailjs/browser'; 
import { FaFacebookF, FaInstagram, FaPinterestP } from 'react-icons/fa';
import { IoSend } from 'react-icons/io5';

export const ContactForm = () => {
  const form = useRef();
  const sending = useRef(false);
  const [status, setStatus] = useState('idle');

  async function sendEmail(event) {
    event.preventDefault();
    if (sending.current || !serviceID || !templateID2 || !publicKey) return;
    sending.current = true;
    setStatus('sending');
    try {
      await emailjs.sendForm(serviceID, templateID2, form.current, { publicKey });
      form.current?.reset();
      setStatus('success');
    } catch { setStatus('error'); }
    finally { sending.current = false; }
  }

  if (!serviceID || !templateID2 || !publicKey) return null;

  return <form ref={form} onSubmit={sendEmail} className="gb-request-form gb-narrow">
    <h2>Send a message</h2>
    <fieldset disabled={status === 'sending'}>
      <label>Your email address<input type="email" name="user_email" autoComplete="email" maxLength={254} required /></label>
      <label>Message<textarea name="message" rows={4} maxLength={1200} required /></label>
    </fieldset>
    <button type="submit" className="gb-button" disabled={status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Send message'} <IoSend aria-hidden="true" /></button>
    {status === 'success' && <p role="status">Your message was sent.</p>}
    {status === 'error' && <p role="alert" className="gb-error">The message could not be sent. Please retry.</p>}
  </form>;
};

const serviceID = import.meta.env.VITE_EMAILJS_SERVICE_ID;
const templateID2 = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;


// B. THE MAIN FOOTER COMPONENT (No changes needed here)
const Footer = () => {
  const moreLinks = [
    { name: 'TRACK MY ORDER', href: '/track-order' },
    { name: 'SUPPORT', href: '/support' },
    { name: 'SHIPPING POLICY', href: '/shipping-policy' },
    { name: 'B2B ENQUIRIES', href: '/b2b' },
    { name: 'RETURNS AND REFUNDS', href: '/returns' },
    { name: 'TERMS AND CONDITIONS', href: '/terms' },
    { name: 'PRIVACY POLICY', href: '/privacy' },
  ];

  const socialLinks = [
    { href: '#', icon: <FaFacebookF />, name: 'Facebook' },
    { href: 'https://www.instagram.com/groovy.bugz/', icon: <FaInstagram />, name: 'Instagram' },
    { href: '#', icon: <FaPinterestP />, name: 'Pinterest' },
  ];

  return (
    <footer className="bg-[#0c0513] text-white pt-16 pb-8 mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
          {/* Column 1: About Us */}
          <div className="text-center md:text-left">
            <h3 className="font-display text-2xl font-bold uppercase mb-4 tracking-wider">
              About Us
            </h3>
            <p className="font-mono text-base text-gray-300 max-w-sm mx-auto md:mx-0">
              We are working on creating the sexiest aestheticism store. All about
              New-age and Vintage room-decor.
            </p>
          </div>

          {/* Column 2: More Links & Socials */}
          <div className="text-center">
            <h3 className="font-display text-2xl font-bold uppercase mb-4 tracking-wider">
              More
            </h3>
            <ul className="font-mono text-sm text-gray-300 space-y-2">
              {moreLinks.map(link => (
                <li key={link.name}>
                  <a href={link.href} className="hover:text-purple-400 transition-colors duration-200">
                    {link.name}
                  </a>
                </li>
              ))}
            </ul>
            <div className="flex justify-center space-x-4 mt-6">
              {socialLinks.map(link => (
                <a
                  key={link.name}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={link.name}
                  className="bg-[#23102e] text-xl p-3 rounded-lg hover:bg-purple-600 hover:scale-110 transition-all duration-200"
                >
                  {link.icon}
                </a>
              ))}
            </div>
          </div>

          {/* Column 3: Logo */}
          <div className="flex justify-center md:justify-end items-start">
            <img
              src="/images/logo.jpg"
              alt="Groovy Bugs Logo"
              className="w-40 h-auto object-contain"
            />
          </div>
        </div>
        
        {/* Contact Form Section */}
        <ContactForm />

        {/* Copyright Section */}
        <div className="mt-16 text-center">
          <span className="font-mono text-sm text-gray-500 tracking-widest">
            © 2025, Groovy Bugs
          </span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
