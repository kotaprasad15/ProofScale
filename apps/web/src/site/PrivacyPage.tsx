import type { ReactNode } from 'react';
import { analyticsConfigured, openAnalyticsSettings } from '../lib/analytics';
import { Link } from '../lib/router';
import { SiteFooter, SiteHeader } from './SiteChrome';
import './site.css';

/**
 * Privacy policy. Every statement here describes what the code does today.
 * When a feature changes what is collected, kept or shared, update this page
 * and LAST_UPDATED in the same change.
 */

/** TODO before publishing: the address people write to about their data. Leave empty until it is real. */
export const PRIVACY_CONTACT_EMAIL = '';
export const LAST_UPDATED = '12 December 2026';

const SECTIONS = [
  { id: 'summary', title: 'In short' },
  { id: 'collect', title: 'What we collect' },
  { id: 'google', title: 'Signing in with Google' },
  { id: 'use', title: 'How we use it' },
  { id: 'share', title: 'Who else handles it' },
  { id: 'cookies', title: 'Cookies and browser storage' },
  { id: 'keep', title: 'How long we keep it' },
  { id: 'choices', title: 'Your choices' },
  { id: 'security', title: 'Security' },
  { id: 'changes', title: 'Changes and contact' },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="prose" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

function Contact() {
  return PRIVACY_CONTACT_EMAIL ? <a href={`mailto:${PRIVACY_CONTACT_EMAIL}`}>{PRIVACY_CONTACT_EMAIL}</a> : <>the contact address on this page</>;
}

export function PrivacyPage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="site">
      <SiteHeader signedIn={signedIn} showThemeToggle />
      <main id="main" className="read">
        <header className="read__head">
          <h1>Privacy policy</h1>
          <p>What Ratecap collects when you use it, why, who else handles it, and what you can ask us to change. Last updated {LAST_UPDATED}.</p>
        </header>

        <nav className="read__toc" aria-label="On this page">
          <p>On this page</p>
          {SECTIONS.map(section => (
            <a key={section.id} href={`#${section.id}`}>
              {section.title}
            </a>
          ))}
        </nav>

        <div className="read__body">
          <Section id="summary" title="In short">
            <ul>
              <li>We collect what Ratecap needs to run: your account details, the APIs you register, the tests you define and their results.</li>
              <li>If you sign in with Google, we receive your name and verified email address, and nothing else from your Google account.</li>
              <li>We do not sell your information, show ads, or use your information for advertising.</li>
              <li>Analytics runs only if you allow it, and never when your browser asks sites not to track you.</li>
            </ul>
          </Section>

          <Section id="collect" title="What we collect">
            <p>
              <strong>Account details.</strong> Your email address and display name. If you create a password, we store only a one-way hash of it, never
              the password itself. If you sign in with Google, see the next section.
            </p>
            <p>
              <strong>Workspace details.</strong> The names of your workspaces and projects, who belongs to them and their roles, the email addresses of
              people you invite, and any message you add when you ask for access to a workspace.
            </p>
            <p>
              <strong>Targets and tests.</strong> The addresses of the APIs you register, and the tests you define: the requests to send, their headers and
              bodies, load settings and limits. The test form refuses Authorization and Cookie headers. Please do not put passwords, keys or other secrets
              in a request body.
            </p>
            <p>
              <strong>Test results.</strong> For each request a test sends, we record its timing, status code, and the type and message of any error. From
              these we build scores, findings and reports. We do not store the response bodies your API sends back.
            </p>
            <p>
              <strong>Shared reports.</strong> When you create a share link, anyone with the link can open that report until it expires or you revoke it.
              We store only a hash of the link's secret part.
            </p>
            <p>
              <strong>Notifications.</strong> Messages about your runs and your team. If you turn on browser notifications, we store the delivery address
              your browser gives us for them, its keys and your browser's user agent.
            </p>
            <p>
              <strong>Security records.</strong> When you sign in, we record your IP address and browser user agent with your session. We also record IP
              addresses on password reset requests and on changes made in a workspace, count failed sign-in attempts, and write security events, such as
              sign-ins and rejected attempts, to our server logs.
            </p>
          </Section>

          <Section id="google" title="Signing in with Google">
            <p>
              "Continue with Google" asks Google only for your basic profile: the <code>openid</code>, <code>email</code> and <code>profile</code>{' '}
              permissions. From the reply we keep your email address, which Google must have verified, and your name. We use them to create your Ratecap
              account or sign you in to the one with the same email address.
            </p>
            <p>
              We do not store Google's tokens, and we cannot read your Gmail, contacts, files or anything else in your Google account. We do not share the
              information we receive from Google with anyone, and we do not use it for advertising or for any purpose other than signing you in and showing
              your name and email in Ratecap.
            </p>
          </Section>

          <Section id="use" title="How we use it">
            <ul>
              <li>To sign you in, keep your account secure and stop abuse, such as repeated failed sign-ins.</li>
              <li>To run the tests you ask for, within the limits you and the platform set, and to score and report on them.</li>
              <li>To show your team the workspaces, reports and notifications they have access to.</li>
              <li>To send you a password reset email when you ask for one.</li>
              <li>If you allow analytics, to see which pages people use so we can improve the site.</li>
            </ul>
          </Section>

          <Section id="share" title="Who else handles it">
            <p>We do not sell or rent your information. These services handle it on our behalf, only to run Ratecap:</p>
            <ul>
              <li>
                <strong>Vercel</strong> hosts this website.
              </li>
              <li>
                <strong>Render</strong> runs our API and the workers that send your test traffic, in the United States.
              </li>
              <li>
                <strong>Supabase</strong> hosts our database, in its Singapore region.
              </li>
              <li>
                <strong>Google</strong> handles "Continue with Google" sign-in and, only if you allow it, Google Analytics.
              </li>
              <li>
                <strong>Resend</strong> delivers password reset emails.
              </li>
              <li>
                <strong>Your browser's push service</strong>, such as Google, Mozilla or Apple, delivers browser notifications if you turn them on.
              </li>
            </ul>
            <p>
              Tests send requests to the API addresses you register, so the owners of those APIs see that traffic. People in your workspace can see its
              targets, tests and reports. We may also disclose information if the law requires it.
            </p>
          </Section>

          <Section id="cookies" title="Cookies and browser storage">
            <p>Ratecap uses these to work. None of them are used for advertising.</p>
            <ul>
              <li>
                <code>ps_session</code>: keeps you signed in. It cannot be read by page scripts and lasts up to 7 days.
              </li>
              <li>
                <code>ps_google_flow</code>: protects a Google sign-in while it is in progress, for up to 10 minutes.
              </li>
              <li>
                Browser storage on your device holds your sign-in for the current tab, your theme, your analytics choice, the page to return to after
                signing in, a draft target you started before signing up, and an identifier for this device's notifications.
              </li>
            </ul>
            <p>
              <strong>Analytics.</strong> When analytics is switched on, Ratecap asks before loading Google Analytics. It loads only after you choose Allow,
              and never when your browser sends Global Privacy Control or Do Not Track. It records the page address without query strings or share-link
              secrets, and sets Google's <code>_ga</code> cookies. If you later say no, we remove those cookies.
              {analyticsConfigured && (
                <>
                  {' '}
                  <button type="button" className="site-footer__link" onClick={openAnalyticsSettings}>
                    Change your analytics choice
                  </button>
                </>
              )}
            </p>
          </Section>

          <Section id="keep" title="How long we keep it">
            <ul>
              <li>Sign-in sessions expire after 7 days, or sooner when you sign out.</li>
              <li>Password reset links work for 15 minutes.</li>
              <li>Report share links last until the expiry you choose, or until you revoke them.</li>
              <li>Your account, workspaces, tests and results stay until you or a workspace owner delete them, or until you ask us to delete your account.</li>
            </ul>
          </Section>

          <Section id="choices" title="Your choices">
            <ul>
              <li>Change your display name and password in Settings.</li>
              <li>Revoke a report share link at any time.</li>
              <li>Turn browser notifications off at any time in your browser's settings for this site.</li>
              <li>Say no to analytics, or change your answer later from the link in the footer.</li>
              <li>
                Ask for a copy of your information, a correction, or the deletion of your account by writing to <Contact />. There is no self-serve delete
                button yet, so we handle these requests by hand.
              </li>
            </ul>
          </Section>

          <Section id="security" title="Security">
            <p>
              Passwords, session tokens, reset tokens and share-link secrets are stored only as hashes. Connections use HTTPS. Repeated failed sign-ins lock
              an account for a while. Logs leave out authorization headers, cookies and API keys. No service is perfectly secure, so tell us at <Contact />{' '}
              if you find a problem. The <Link to="/docs">documentation</Link> describes the safety limits on test traffic.
            </p>
          </Section>

          <Section id="changes" title="Changes and contact">
            <p>
              Ratecap is a tool for software teams and is not meant for children. When we change what we collect or how we use it, we update this page and
              the date at the top. Questions about your information go to <Contact />.
            </p>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
