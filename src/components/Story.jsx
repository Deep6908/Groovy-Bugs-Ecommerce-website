import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import './Story.css';

function StoryPhoto({ name, width, height, smallWidth, sizes, alt, caption, hero = false }) {
  const base = `/images/story/${name}`;
  return (
    <figure className={`gb-story-photo gb-story-photo--${name}`}>
      <img
        src={`${base}-${width}.webp`}
        srcSet={smallWidth ? `${base}-${smallWidth}.webp ${smallWidth}w, ${base}-${width}.webp ${width}w` : undefined}
        sizes={sizes}
        width={width}
        height={height}
        alt={alt}
        loading={hero ? 'eager' : 'lazy'}
        fetchPriority={hero ? 'high' : undefined}
        decoding="async"
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function Story() {
  return (
    <main id="main-content" tabIndex={-1} className="gb-story">
      <section className="gb-story-hero" aria-labelledby="story-title">
        <div className="gb-wrap gb-story-hero-inner">
          <div className="gb-story-opening">
            <p className="gb-kicker">Our story</p>
            <h1 id="story-title">Meet us at the <span>merch table.</span></h1>
            <p>We’re Groovy Bugz. We make merch inspired by the records we replay, the films we keep coming back to, and the artwork we’d hang on our own walls.</p>
          </div>
          <StoryPhoto name="outdoor-stall" width={1280} height={853} smallWidth={640} sizes="(max-width: 760px) calc(100vw - 3rem), (max-width: 1280px) 55vw, 700px"
            alt="Two Groovy Bugz team members behind a table of tees, badges and prints at an outdoor stall" caption="Groovy Bugz at an outdoor pop-up" hero />
        </div>
      </section>

      <section className="gb-wrap gb-section" aria-labelledby="story-founder">
        <div className="gb-story-founder">
          <div>
            <h2 id="story-founder">Founder’s Note</h2>
            <blockquote>
              <p>Groovy Bugz was made to tell a story, write a song, bring an old record to life with the idea of carrying it with us. We bring out what your mind thinks but can&apos;t somehow put it on the canvases.</p>
            </blockquote>
          </div>
          <img src="/images/contact-merch-table.webp" width="720" height="960" loading="lazy" decoding="async"
            alt="A Groovy Bugz team member in a Fleetwood Mac T-shirt behind a table of printed merch" />
        </div>
      </section>

      <section className="gb-wrap gb-section gb-story-stalls" aria-labelledby="story-stalls">
        <div className="gb-story-section-heading">
          <h2 id="story-stalls">The table in real life.</h2>
          <p>At college fests and pop-ups, we lay out the totes, tees and prints and watch people dig in. We love seeing which designs make someone stop, flip through the stack, or call a friend over.</p>
        </div>
        <div className="gb-story-contact-sheet">
          <StoryPhoto name="campus-table" width={1440} height={810} smallWidth={720} sizes="(max-width: 760px) calc(100vw - 3rem), (max-width: 1280px) 51vw, 650px"
            alt="Visitors gathered around a Groovy Bugz table covered with printed merchandise at a college event" caption="A college-fest stall in full swing" />
          <StoryPhoto name="browsing-the-stall" width={960} height={1280}
            alt="An overhead view of visitors browsing prints and badges at the stall" caption="Flipping through the prints" />
          <StoryPhoto name="at-the-table" width={960} height={1707}
            alt="Visitors leaning over the merch table to look closely at the display" caption="A closer look at the table" />
        </div>
      </section>

      <section className="gb-story-team" aria-labelledby="story-team">
        <div className="gb-wrap gb-section gb-story-team-inner">
          <div className="gb-story-team-copy">
            <h2 id="story-team">The people behind the table.</h2>
            <p>We’re the ones folding the tees, writing the little price signs, and talking through your ideas across the table.</p>
            <p>Pick a design we’ve made, or tell us what you’d put on a tee, tote or poster. Either way, we’d love to know what caught your eye.</p>
          </div>
          <div className="gb-story-team-photos">
            <StoryPhoto name="team-at-stall" width={960} height={1280}
              alt="Three Groovy Bugz team members posing behind their stall and handwritten merchandise signs" caption="Behind the stall" />
            <StoryPhoto name="team-snapshot" width={960} height={1280}
              alt="Groovy Bugz team members taking a group mirror selfie" caption="A team snapshot" />
          </div>
          <div className="gb-story-actions">
            <Link className="gb-button" to="/shop">Explore our designs <ArrowUpRight size={18} aria-hidden="true" /></Link>
            <Link className="gb-text-link" to="/customise">Bring us an idea</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
