import React, { Component, lazy, Suspense, useState } from 'react';
import { VinylLoading } from './GrooveBug';

const Player = lazy(() => import('@mux/mux-player-react'));
const topics = {
  prepaid: { id: import.meta.env.VITE_MUX_PREPAID_ID, poster: import.meta.env.VITE_MUX_PREPAID_POSTER, title: 'Why we take prepaid orders', copy: 'You get the confirmed details, final price and shipping charges before we share payment instructions. Production starts once the details and required prepayment are confirmed.' },
  badges: { id: import.meta.env.VITE_MUX_BADGES_ID, poster: import.meta.env.VITE_MUX_BADGES_POSTER, title: 'Why badges come in released designs', copy: 'No. Badges cannot be customised. Choose from our released badge designs.' },
  kolkata: { id: import.meta.env.VITE_MUX_KOLKATA_ID, poster: import.meta.env.VITE_MUX_KOLKATA_POSTER, title: 'Why larger posters stay in Kolkata', copy: 'We deliver 13 × 19-inch posters across Kolkata only because they can be damaged in transit over longer distances. A4 posters can be delivered across India.' },
  ordering: { id: import.meta.env.VITE_MUX_ORDERING_ID, poster: import.meta.env.VITE_MUX_ORDERING_POSTER, title: 'How ordering works', copy: 'Choose an original design or share your own. Send your request and we’ll review the details, confirm shipping, and share payment instructions.' },
};
class PlayerBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert">The video player could not load. The written explanation is above.</p> : this.props.children; }
}
export default function PolicyVideo({ topic }) {
  const { id, poster, title, copy } = topics[topic];
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => { setOpen(false); setFailed(false); };
  return <div className="gb-policy"><p>{copy}</p>
    {id && /^[A-Za-z0-9_-]+$/u.test(id) && (open ? <>
      {failed ? <div><p role="alert">Playback is unavailable. The explanation is above.</p><button type="button" className="gb-text-link" onClick={() => setFailed(false)}>Retry video</button></div> : <div className="gb-video"><PlayerBoundary><Suspense fallback={<VinylLoading compact>Loading player…</VinylLoading>}>
        <Player playbackId={id} streamType="on-demand" metadata={{ video_title: title }} aria-label={title} preload="none" autoPlay={false}
          poster={poster || undefined} defaultHiddenCaptions={false} onError={() => setFailed(true)} />
      </Suspense></PlayerBoundary></div>}
      <button type="button" className="gb-text-link" onClick={close}>Close video</button>
    </> : <button type="button" className="gb-video-thumb" onClick={() => setOpen(true)}>
      {poster && <img src={poster} alt="" loading="lazy" />}<span aria-hidden="true">▶</span> Watch our explanation
    </button>)}
  </div>;
}
