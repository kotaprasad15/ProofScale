import { useEffect, useState, type ReactNode } from 'react';
import { fmtSeconds } from '../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE, LIMITS, PLATFORM_LIMITS, PRESETS, READINESS_BANDS, SCORE_CATEGORIES, presetByKey } from '../lib/readiness';
import { Link } from '../lib/router';
import { SiteFooter, SiteHeader } from './SiteChrome';
import './site.css';

const SECTIONS = [
  { id: 'start', title: 'Getting started' },
  { id: 'runs', title: 'How a run works' },
  { id: 'limits', title: 'Limits and safety' },
  { id: 'score', title: 'The readiness score' },
  { id: 'reports', title: 'Reports and sharing' },
  { id: 'schedules', title: 'Schedules and policies' },
  { id: 'roles', title: 'Roles' },
  { id: 'practice', title: 'Good practice' },
];

/** Highlights the section currently being read. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    for (const id of ids) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="prose" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

export function DocsPage({ signedIn }: { signedIn: boolean }) {
  const active = useActiveSection(SECTIONS.map(section => section.id));
  useEffect(() => {
    document.title = 'Documentation · Ratecap';
  }, []);

  return (
    <div className="site">
      <SiteHeader signedIn={signedIn} current="/docs" showThemeToggle />
      <main id="main" className="read">
        <header className="read__head">
          <h1>How Ratecap works</h1>
          <p>What a run does, the limits it cannot cross, how the score is built, and what a report can and cannot tell you.</p>
        </header>

        <nav className="read__toc" aria-label="On this page">
          <p>On this page</p>
          {SECTIONS.map(section => (
            <a key={section.id} href={`#${section.id}`} aria-current={active === section.id ? 'true' : undefined}>
              {section.title}
            </a>
          ))}
        </nav>

        <div className="read__body">
          <Section id="start" title="Getting started">
            <ol className="steps">
              <li>
                <strong>Create an account and a workspace</strong>
                <p>A workspace holds your team, its projects and every report. You become its owner, and can invite others from Settings.</p>
              </li>
              <li>
                <strong>Describe the test</strong>
                <p>
                  In <em>New test</em>, give the base address of the API, the requests to send, and the load: how many virtual users, for how long, at what
                  rate. A preset fills in sensible numbers. You also set the limits a good result must stay inside, such as a p95 latency budget.
                </p>
              </li>
              <li>
                <strong>Approve it and run it</strong>
                <p>A plan cannot run until someone allowed to edit plans approves it. Production plans ask for a fresh confirmation every time they run.</p>
              </li>
              <li>
                <strong>Read the report, then share it</strong>
                <p>Each completed run gets a scored report. Share it with a read-only link that expires, export it, or print it to PDF.</p>
              </li>
            </ol>
            <p>
              Want to look first? The <Link to="/signin">sign-in page</Link> opens a read-only demo workspace with sample data, and the{' '}
              <Link to="/share/sample">sample report</Link> shows a full report.
            </p>
          </Section>

          <Section id="runs" title="How a run works">
            <p>
              Ratecap's worker sends every request from our servers, never from your browser. When a run starts, all of its virtual users start
              together. Each one sends the plan's switched-on requests in order, then starts again from the first, until the duration runs out.
            </p>
            <ul>
              <li>
                <strong>The rate limit is shared.</strong> All virtual users draw from one budget, so the run never sends more requests per second than
                the plan allows, however many users it has.
              </li>
              <li>
                <strong>Every request has a timeout.</strong> A request that takes longer is stopped and counted as failed.
              </li>
              <li>
                <strong>Redirects stay on your host.</strong> Up to {LIMITS.MAX_REDIRECTS} redirects are followed. A redirect to a different origin is
                blocked and counted as a failed request.
              </li>
              <li>
                <strong>Responses are measured, not stored.</strong> The worker reads each response to time it, then discards the body.
              </li>
              <li>
                <strong>Success means a 2xx or 3xx status.</strong> Anything else, a timeout, or a connection error counts against the error rate. A 429 is
                recorded as rate limited by your service.
              </li>
            </ul>
            <p>
              From the recorded samples the report works out p50, p95 and p99 latency, throughput and the error rate. While a run is live, the Runs page
              shows request rate and errors as they arrive; latency percentiles appear when it finishes.
            </p>
            <h3>The presets</h3>
            <table className="spec">
              <tbody>
                {PRESETS.map(preset => (
                  <tr key={preset.key}>
                    <th scope="row">{preset.name}</th>
                    <td>
                      {preset.virtualUsers} users, {fmtSeconds(preset.durationSeconds)}, p95 budget {preset.p95Ms} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section id="limits" title="Limits and safety">
            <p>These limits are enforced by the API when a plan is saved and again when a run starts. A plan cannot raise them.</p>
            <table className="spec">
              <tbody>
                {PLATFORM_LIMITS.map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul>
              <li>Addresses outside local development must use HTTPS.</li>
              <li>Hosts that resolve to private, loopback or reserved addresses are rejected, and the address is checked again each time a run is queued.</li>
              <li>Plans cannot carry credentials: Authorization, Cookie and similar headers are refused, as are header values that look like secrets.</li>
              <li>You confirm that you own each API or have permission to test it. Ratecap cannot check who owns a public address, so this is on you.</li>
              <li>Production runs need an explicit confirmation every time, and every run records who started it.</li>
              <li>Platform administrators have a kill switch. While it is on, no new run or scheduled run can start.</li>
            </ul>
          </Section>

          <Section id="score" title="The readiness score">
            <p>Each completed run gets a score out of 100, built from five signals with fixed weights:</p>
            <table className="spec">
              <tbody>
                {SCORE_CATEGORIES.map(category => (
                  <tr key={category.key}>
                    <th scope="row">
                      {category.name}
                      <span className="spec__note">{category.question}</span>
                    </th>
                    <td>{category.weight} points</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>The total places the run in one of four bands:</p>
            <table className="spec">
              <tbody>
                {READINESS_BANDS.map(band => (
                  <tr key={band.tone}>
                    <th scope="row">{band.label}</th>
                    <td>
                      {band.from} to {band.to}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>The hard cap.</strong> If more than {HARD_CAP_ERROR_RATE_PERCENT}% of requests fail, the score is capped at {HARD_CAP_SCORE}, whatever
              the other signals say. A service that fails that often is not ready.
            </p>
            <p>
              <strong>Confidence.</strong> Each score also carries a confidence grade, from how much evidence the run collected: low under 30 requests
              or 10 seconds, medium under 100 requests or 30 seconds, and high above that.
            </p>
          </Section>

          <Section id="reports" title="Reports and sharing">
            <ul>
              <li>A report shows the declared settings, what was measured, how the score was built, each limit you set against its measurement, and the findings.</li>
              <li>
                Every report ends with what it does <em>not</em> say. A score describes behaviour under the declared conditions; it is not a guarantee of
                live capacity.
              </li>
              <li>
                Share links are read-only and expire after the time you choose, from 1 to 90 days. Only a hash of the link is stored, and you can turn a
                link off at any time.
              </li>
              <li>Reports export as Markdown or JSON, and print cleanly to PDF from the browser.</li>
              <li>Make a completed run the baseline for its plan, and later runs are compared with it. Compare any two runs in Reports.</li>
            </ul>
          </Section>

          <Section id="schedules" title="Schedules and policies">
            <p>
              An approved plan can run on a schedule: repeating, written as a cron expression, or once at a set time, in the time zone you choose.
              Scheduled runs obey the same limits, and are skipped while the kill switch is on.
            </p>
            <p>
              A release policy turns a report into a pass or fail. Set the lowest acceptable score, the highest p95 and error rate, and whether hitting
              the {HARD_CAP_SCORE}-point cap fails the run. Policies are versioned, and only the active version is applied.
            </p>
          </Section>

          <Section id="roles" title="Roles">
            <p>Each person has a role in the workspace, and can have a role in each project.</p>
            <table className="spec">
              <tbody>
                <tr>
                  <th scope="row">Owner</th>
                  <td>Everything an admin can do, and can hand ownership to someone else.</td>
                </tr>
                <tr>
                  <th scope="row">Admin</th>
                  <td>Invites and manages people, creates projects, and has full control of every project.</td>
                </tr>
                <tr>
                  <th scope="row">Member</th>
                  <td>Reads reports, and works in projects as their project role allows.</td>
                </tr>
                <tr>
                  <th scope="row">Tester</th>
                  <td>Reads reports, and runs approved plans in the projects they are added to.</td>
                </tr>
              </tbody>
            </table>
            <p>Inside a project, owners and editors manage targets, plans and share links, testers run approved plans, and viewers can read but not change anything.</p>
          </Section>

          <Section id="practice" title="Good practice">
            <ul>
              <li>Start on staging with a smoke test before you send heavier load.</li>
              <li>Set budgets that match what your users need, not what the service manages today.</li>
              <li>Compare runs only when the plan and the environment match; a different load gives a different score.</li>
              <li>Read the limitations at the end of each report before you quote its score.</li>
              <li>Tell the people who run the target before you test it, especially in production.</li>
            </ul>
            <div className="cta-band">
              <div>
                <h2>Ready to measure your own API?</h2>
                <p>A smoke test runs for {fmtSeconds(presetByKey('smoke')?.durationSeconds)}.</p>
              </div>
              <Link to={signedIn ? '/plans/new' : '/signup'} className="btn btn--primary btn--lg">
                {signedIn ? 'Create a test' : 'Create an account'}
              </Link>
            </div>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
