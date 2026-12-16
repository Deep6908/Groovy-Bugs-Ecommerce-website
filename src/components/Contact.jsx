import React, { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { LazyMotion, domAnimation, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import api from '../services/api';
import { contactEmail, contactMessageLimit, contactTopics } from '../../shared/contact';
import './Contact.css';

const prompts = {
  question: 'Ask about a product, delivery, or your order. Include your request reference if you have one.',
  feedback: 'What could we do better? Tell us about the website, our merch, or something you wish we made.',
  review: 'What did you get? Tell us how it turned out and what you’d want us to know.',
};
const emailLink = `mailto:${contactEmail}`;

export default function Contact() {
  const [topic, setTopic] = useState('question');
  const [status, setStatus] = useState({ type: 'idle' });
  const pending = useRef(false);
  const attempt = useRef(null);
  const reduceMotion = useReducedMotion();

  async function sendNote(event) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const note = { topic, email: fields.get('email').trim(), message: fields.get('message').trim() };
    if (!note.message) {
      setStatus({ type: 'error', message: 'Write a note before sending.' });
      form.elements.namedItem('message').focus();
      return;
    }
    const payload = JSON.stringify(note);
    pending.current = true;
    setStatus({ type: 'sending' });
    try {
      if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };
      const response = await api.post('/api/contact', note, { publicCall: true, headers: { 'Idempotency-Key': attempt.current.key } });
      if (response.status !== 202 || response.data?.accepted !== true) throw new Error('Missing delivery confirmation');
      form.reset();
      attempt.current = null;
      setStatus({ type: 'success', message: 'Thanks for writing to us. Your note was submitted to Groovy Bugz.' });
    } catch (error) {
      const message = error.response?.data?.message;
      setStatus({ type: 'error', message: typeof message === 'string' ? message : 'We couldn’t send your note. Your draft is still here.' });
    } finally {
      pending.current = false;
    }
  }

  const sending = status.type === 'sending';
  return (
    <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-contact">
      <div className="gb-contact-intro">
        <p className="gb-kicker">Contact Groovy Bugz</p>
        <h1>Tell us what’s<br />on your mind.</h1>
        <p>Got a question about an order? A print you’d love to see? Something on the site that got in your way? We’d like to hear it.</p>
      </div>
      <LazyMotion features={domAnimation} strict>
      <m.figure className="gb-contact-postcard"
        initial={reduceMotion ? false : { opacity: .8, y: 12, rotate: -1.5 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        whileHover={reduceMotion ? undefined : { y: -3 }}
        transition={{ duration: reduceMotion ? 0 : .42, ease: 'easeOut' }}>
        <img className="gb-contact-stall-photo" src="/images/contact-team-720.webp" srcSet="/images/contact-team-360.webp 360w, /images/contact-team-720.webp 720w"
          sizes="(max-width: 760px) 100px, (max-width: 1100px) 340px, 370px" width="720" height="960" loading="lazy" decoding="async"
          alt="Two Groovy Bugz team members behind a table of tote bags, prints and accessories" />
        <figcaption>
          <div>
            <p className="gb-kicker">From our merch table</p>
            <p>Tell us what caught your eye, what got confusing, or what you wish we’d make. It’s the same conversation we’d have at the stall.</p>
          </div>
          <img className="gb-contact-postmark" src="/images/groovy-bugz-mark.webp" width="42" height="42" alt="" />
        </figcaption>
      </m.figure>
      </LazyMotion>
      <form className="gb-contact-note" aria-labelledby="contact-note-title" onSubmit={sendNote}>
        <h2 id="contact-note-title">Write us a note</h2>
        <fieldset disabled={sending}>
          <fieldset className="gb-contact-topics">
            <legend>What’s it about?</legend>
            {Object.entries(contactTopics).map(([value, label]) => (
              <label key={value} className="gb-contact-topic">
                <input type="radio" name="topic" value={value} checked={topic === value} onChange={() => setTopic(value)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <label htmlFor="contact-message">Your note</label>
          <p id="contact-note-prompt" key={topic}>{prompts[topic]}</p>
          <textarea id="contact-message" name="message" rows={5} maxLength={contactMessageLimit} aria-describedby="contact-note-prompt" required />
          <label htmlFor="contact-reply">Your email address</label>
          <input id="contact-reply" name="email" type="email" autoComplete="email" maxLength={254} required />
        </fieldset>
        <div className="gb-contact-send">
          <button type="submit" className="gb-button" disabled={sending}>{sending ? 'Sending…' : 'Send note'} <Send size={16} aria-hidden="true" /></button>
          <p>Goes straight to our inbox.</p>
        </div>
        {status.type === 'success' && <p className="gb-contact-result" role="status">{status.message}</p>}
        {status.type === 'error' && <p className="gb-contact-result gb-error" role="alert">{status.message}</p>}
        <p className="gb-contact-email">Prefer email? <a className="gb-text-link" href={emailLink}>Email us directly at {contactEmail}</a></p>
      </form>
    </main>
  );
}
