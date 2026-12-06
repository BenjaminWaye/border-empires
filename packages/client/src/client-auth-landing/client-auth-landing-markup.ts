// Title-screen copy for the sign-in overlay (web and native). Shown while the
// panel is in login mode on the "title" step; client-auth-landing.ts switches
// to the "signin" step, which is the provider list. The pitch is the owner's
// wording (2026-12-06); the points follow docs/gdd.md §1-2 and §8 (free play).

export const authLandingHeroHtml = `
        <header class="auth-landing-hero">
          <div class="auth-landing-eyebrow">A month-long Sector Contest</div>
          <h1 class="auth-landing-title">Border Empires</h1>
          <p class="auth-landing-pitch">Land your AFC on a frontier planet and grow your House from a single AFC to a multiplanetary dukedom that leads the rebellion against the Court.</p>
          <ul class="auth-landing-points">
            <li><strong>Develop</strong><span>Build an economy that keeps working while you're away.</span></li>
            <li><strong>Defend</strong><span>Hold your borders against a hundred rival Houses.</span></li>
            <li><strong>Negotiate</strong><span>Swear fealty, demand it, or gang up on the leader.</span></li>
          </ul>
        </header>`;

export const authLandingTitleActionsHtml = `<div class="auth-landing-title-actions">
            <p class="auth-landing-guest-note">Free to play. No sign-up needed.</p>
            <button id="auth-show-signin" class="auth-landing-signin-link" type="button">Sign in or create an account</button>
          </div>`;
