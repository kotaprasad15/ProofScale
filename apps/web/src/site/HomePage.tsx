import { ArrowRight, Check } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { fmtInt, fmtSeconds } from '../lib/format';
import { normaliseTargetUrl, savePendingTarget } from '../lib/pendingTarget';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE, LIMITS, PLATFORM_LIMITS, PRESETS, READINESS_BANDS, SCORE_CATEGORIES, presetByKey } from '../lib/readiness';
import { Link, useRouter } from '../lib/router';
import { scrollToId } from '../lib/scroll';
import { faqById, smokeLength } from './faqData';
import { SiteFooter, SiteHeader } from './SiteChrome';
import './site.css';
import './home.css';


/* ---------------------------------------------------------------------------
 * The illustrated run: the Stress preset against the platform's rate ceiling.
 * Users, duration and the ceiling are the real values. How much 50 users
 * could send depends on how fast an API answers, so that curve is drawn for
 * illustration and labelled as such.
 * ------------------------------------------------------------------------- */

const STRESS = presetByKey('stress');
const RUN_USERS = STRESS?.virtualUsers ?? LIMITS.MAX_VIRTUAL_USERS;
const RUN_SECONDS = STRESS?.durationSeconds ?? 90;
const RUN_CAP = LIMITS.MAX_REQUESTS_PER_SECOND;
const X_MAX = RUN_SECONDS + 6;
const Y_MAX = RUN_CAP * 2;
const W = 960;
const H = 400;
const sx = (t: number) => (t / X_MAX) * W;
const sy = (rate: number) => H - (rate / Y_MAX) * H;

function demandAt(t: number) {
  if (t <= 0 || t >= RUN_SECONDS) return 0;
  const rise = Math.min(1, t / 1.1);
  return rise * (RUN_CAP * 1.62 + 9 * Math.sin(t / 4.2) + 4 * Math.sin(t / 1.9 + 0.8));
}

function deliveredAt(t: number) {
  return Math.min(demandAt(t), RUN_CAP);
}

const STEP = 0.25;
const TIMES: number[] = [];
for (let t = 0; t < RUN_SECONDS; t += STEP) TIMES.push(t);
TIMES.push(RUN_SECONDS - 0.001);

const point = (t: number, rate: number) => `${sx(t).toFixed(1)},${sy(rate).toFixed(1)}`;
const linePath = (rate: (t: number) => number) => `M${TIMES.map(t => point(t, rate(t))).join(' L')} L${point(RUN_SECONDS, 0)}`;
const DEMAND_PATH = linePath(demandAt);
const DELIVERED_PATH = linePath(deliveredAt);
const HELD_PATH = `M${TIMES.map(t => point(t, Math.max(demandAt(t), RUN_CAP))).join(' L')} L${point(RUN_SECONDS, RUN_CAP)} L${point(0, RUN_CAP)} Z`;

/** Requests delivered by each sample time, for the "sent" readout. */
const SENT: number[] = [];
TIMES.reduce((total, t, index) => {
  SENT[index] = total;
  return total + deliveredAt(t) * STEP;
}, 0);

function sentAt(t: number) {
  const index = Math.min(SENT.length - 1, Math.floor(t / STEP));
  return SENT[index] ?? 0;
}

/** Scroll progress (0–1) to run time. Each of the four steps takes a quarter. */
function timeAt(p: number) {
  if (p <= 0.25) return 0;
  if (p <= 0.5) return ((p - 0.25) / 0.25) * 6;
  if (p <= 0.75) return 6 + ((p - 0.5) / 0.25) * (RUN_SECONDS - 6);
  return RUN_SECONDS;
}

const STATUS = {
  waiting: 'Waiting to start',
  authorized: 'Authorized',
  running: 'Running',
  finished: 'Finished',
} as const;

/** Draws one frame of the run from progress alone, so scrubbing backwards works. */
function makeRenderer(root: HTMLElement) {
  const q = <T extends Element>(ref: string) => root.querySelector<T>(`[data-ref="${ref}"]`);
  const clip = q<SVGRectElement>('clip');
  const playhead = q<HTMLElement>('playhead');
  const cap = q<HTMLElement>('cap');
  const elapsed = q<HTMLElement>('elapsed');
  const users = q<HTMLElement>('users');
  const rate = q<HTMLElement>('rate');
  const sent = q<HTMLElement>('sent');
  const status = q<HTMLElement>('status');
  const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-step]'));
  let lastText = '';

  return (p: number) => {
    const t = timeAt(p);
    const phase = p >= 0.75 ? 'finished' : p > 0.25 ? 'running' : p > 0.06 ? 'authorized' : 'waiting';
    const delivered = phase === 'running' ? deliveredAt(t) : 0;
    root.dataset.phase = phase;
    root.dataset.capped = phase === 'running' && delivered >= RUN_CAP - 0.5 ? 'true' : 'false';
    // Label the held-back area once the reveal has drawn enough of it to point at.
    root.dataset.held = phase === 'finished' || (phase === 'running' && t > 20) ? 'true' : 'false';

    clip?.setAttribute('width', String(phase === 'finished' ? W : sx(t)));
    if (playhead) {
      playhead.style.left = `${(sx(t) / W) * 100}%`;
      playhead.dataset.visible = phase === 'running' ? 'true' : 'false';
    }

    // The ceiling takes the hit when delivery first reaches it, then settles.
    const hit = (p - 0.278) / 0.07;
    const flex = hit > 0 && hit < 1 ? Math.sin(hit * Math.PI * 3) * (1 - hit) * 5 : 0;
    if (cap) cap.style.transform = `translateY(${flex.toFixed(2)}px)`;

    const text = [
      String(Math.floor(t)),
      phase === 'running' || phase === 'finished' ? String(RUN_USERS) : '0',
      phase === 'running' ? String(Math.round(delivered)) : '0',
      fmtInt(Math.round(phase === 'finished' ? sentAt(RUN_SECONDS) : sentAt(t))),
      STATUS[phase],
    ].join('|');
    if (text !== lastText) {
      lastText = text;
      const [e, u, r, s, st] = text.split('|');
      if (elapsed) elapsed.textContent = e;
      if (users) users.textContent = u;
      if (rate) rate.textContent = r;
      if (sent) sent.textContent = s;
      if (status) status.textContent = st;
    }

    const active = p <= 0.001 ? -1 : Math.min(3, Math.floor(p / 0.25));
    steps.forEach((step, index) => {
      step.dataset.active = index === active ? 'true' : 'false';
      step.dataset.done = index < active ? 'true' : 'false';
    });
  };
}

function useRunAnimation() {
  const rootRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const draw = makeRenderer(root);
    const steps = root.querySelector<HTMLElement>('[data-ref="steps"]');
    const stage = root.querySelector<HTMLElement>('[data-ref="stage"]');
    const slip = root.querySelector<HTMLElement>('[data-ref="slip"]');
    const stamp = root.querySelector<HTMLElement>('[data-ref="stamp"]');
    // First paint shows the run's opening frame (or the finished run, for reduced motion).
    // GSAP is fetched after that, so the headline does not wait for the animation library.
    draw(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0);
    let live = true;
    let teardown = () => {};

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (!live) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();

      // GSAP runs this only when a condition matches, so every width needs one.
      mm.add({ wide: '(min-width: 1024px)', narrow: '(max-width: 1023.98px)', reduce: '(prefers-reduced-motion: reduce)' }, context => {
        const { wide, reduce } = context.conditions as { wide: boolean; reduce: boolean };
        if (reduce || !steps || !stage || !slip || !stamp) {
          // The finished run, with the steps as a plain list.
          root.dataset.motion = 'off';
          draw(1);
          return () => delete root.dataset.motion;
        }

        const state = { p: 0 };
        const timeline = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
        timeline.to(state, { p: 1, duration: 1, onUpdate: () => draw(state.p) }, 0);
        timeline.fromTo(slip, { yPercent: -102 }, { yPercent: 0, duration: 0.16, ease: 'power2.out' }, 0.79);
        timeline.fromTo(stamp, { opacity: 0, scale: 1.7, rotate: -14 }, { opacity: 1, scale: 1, rotate: -4, duration: 0.05, ease: 'power4.out' }, 0.95);
        draw(0);

        if (wide) {
          // The chart stays on screen (CSS sticky) while the four steps scroll past it.
          root.dataset.motion = 'scrub';
          ScrollTrigger.create({ trigger: steps, start: 'top 55%', end: 'bottom 55%', scrub: 0.5, animation: timeline });
        } else {
          // Phones: no pinning. The run plays once, in about seven seconds, when the chart comes into view.
          root.dataset.motion = 'play';
          timeline.timeScale(1 / 7);
          ScrollTrigger.create({ trigger: stage, start: 'top 70%', once: true, onEnter: () => void timeline.play() });
        }
        return () => {
          delete root.dataset.motion;
        };
      });

      // Arriving at /#scoring from another page: jump there once the page has its final height.
      const hash = window.location.hash.slice(1);
      let frame = 0;
      if (hash) {
        frame = requestAnimationFrame(() => {
          ScrollTrigger.refresh();
          scrollToId(hash, { smooth: false, focus: false });
        });
      }
      document.fonts?.ready.then(() => live && ScrollTrigger.refresh());

      teardown = () => {
        cancelAnimationFrame(frame);
        mm.revert();
      };
    });

    return () => {
      live = false;
      teardown();
    };
  }, []);

  return rootRef;
}

/* ------------------------------------------------------------------------- */

function TargetForm({ id, signedIn, onHostChange }: { id: string; signedIn: boolean; onHostChange?: (host: string | null) => void }) {
  const { navigate } = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputId = `${id}-url`;
  const noteId = `${id}-note`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const url = normaliseTargetUrl(value);
    if (!url) {
      setError('Enter the address of an API you may test, such as api.example.com.');
      return;
    }
    savePendingTarget(url);
    navigate(signedIn ? '/plans/new' : '/signup');
  };

  return (
    <form className="target-form" onSubmit={submit} noValidate>
      <label className="target-form__label" htmlFor={inputId}>
        Address of an API you’re allowed to test
      </label>
      <div className="target-form__row">
        <input
          id={inputId}
          className="input input--mono target-form__input"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="api.example.com"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={noteId}
          onChange={event => {
            setValue(event.target.value);
            if (error) setError(null);
            if (onHostChange) {
              const url = normaliseTargetUrl(event.target.value);
              onHostChange(url ? new URL(url).host : null);
            }
          }}
        />
        <button type="submit" className="btn btn--primary btn--lg target-form__submit">
          Start a test
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
      {error ? (
        <p className="field__error" id={noteId} role="alert">
          {error}
        </p>
      ) : (
        <p className="target-form__note" id={noteId}>
          Nothing is sent until you confirm you may test it and approve a plan.
        </p>
      )}
    </form>
  );
}

const RUN_STEPS = [
  {
    title: 'Authorize the target',
    body: 'Add the API’s address and confirm that you own it or may test it. Production targets ask again before every run, and each run records who started it.',
  },
  {
    title: 'Apply the load',
    body: `When the run starts, all ${RUN_USERS} virtual users start together. Each one sends your requests in order, then starts over, until time runs out.`,
  },
  {
    title: 'Hold at the cap',
    body: `One rate limit covers every user. However hard they push, the API never receives more than the rate you set, and no plan can set more than ${RUN_CAP} requests per second.`,
  },
  {
    title: 'Score it and print the report',
    body: `At ${RUN_SECONDS} seconds the run stops. What was measured becomes a score out of 100 and a report you can share, export or print.`,
  },
];

function RunStage({ host }: { host: string }) {
  return (
    <div
      className="stage"
      data-ref="stage"
      role="img"
      aria-label={`Illustration of a Stress run against ${host}: ${RUN_USERS} virtual users could send far more than ${RUN_CAP} requests a second, but the rate limit holds what reaches the API at ${RUN_CAP} for all ${RUN_SECONDS} seconds. Then a report is printed.`}
    >
      <div className="stage__head">
        <div>
          <p className="stage__title">Stress preset</p>
          <p className="stage__meta mono">
            {RUN_USERS} users · {RUN_SECONDS} s · rate limit {RUN_CAP} req/s
          </p>
        </div>
        <div className="stage__flags">
          <span className="stage__status">
            <span className="stage__dot" />
            <span data-ref="status" />
          </span>
          <span className="tag">Illustration</span>
        </div>
      </div>

      <p className="stage__target">
        <span className="mono">{host}</span>
        <span className="stage__auth">
          <Check size={14} strokeWidth={3} />
          You may test it
        </span>
      </p>

      <dl className="readouts">
        <div>
          <dt>Elapsed</dt>
          <dd className="mono">
            <span data-ref="elapsed" />
            <small> s of {RUN_SECONDS}</small>
          </dd>
        </div>
        <div>
          <dt>Virtual users</dt>
          <dd className="mono" data-ref="users" />
        </div>
        <div className="readouts__rate">
          <dt>Reaching the API</dt>
          <dd className="mono">
            <span data-ref="rate" />
            <small> req/s</small>
            <span className="readouts__capped">Capped</span>
          </dd>
        </div>
        <div>
          <dt>Requests sent</dt>
          <dd className="mono" data-ref="sent" />
        </div>
      </dl>

      <div className="chart graph">
        <div className="chart__plot">
          <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <clipPath id="run-reveal">
                <rect data-ref="clip" x="0" y="0" width="0" height={H} />
              </clipPath>
              <pattern id="run-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="10" className="chart__hatch-line" />
              </pattern>
            </defs>
            <line className="chart__end" x1={sx(RUN_SECONDS)} x2={sx(RUN_SECONDS)} y1="0" y2={H} />
            <g clipPath="url(#run-reveal)">
              <path className="chart__held" d={HELD_PATH} />
              <path className="chart__demand" d={DEMAND_PATH} />
              <path className="chart__delivered" d={DELIVERED_PATH} />
            </g>
          </svg>
          <div className="chart__cap" data-ref="cap" style={{ top: `${(sy(RUN_CAP) / H) * 100}%` }}>
            <span className="chart__cap-label mono">Rate limit · {RUN_CAP} req/s</span>
          </div>
          <span className="chart__held-label" style={{ left: `${(sx(12) / W) * 100}%`, top: `${(sy(RUN_CAP * 1.3) / H) * 100}%` }}>
            Held back
          </span>
          <span className="chart__end-label mono" style={{ left: `${(sx(RUN_SECONDS) / W) * 100}%` }}>
            Ends at {RUN_SECONDS} s
          </span>
          <span className="chart__playhead" data-ref="playhead" />
          <div className="chart__y mono" aria-hidden="true">
            {[0, RUN_CAP / 2, RUN_CAP, RUN_CAP * 1.5, RUN_CAP * 2].map(value => (
              <span key={value} style={{ top: `${(sy(value) / H) * 100}%` }}>
                {value}
              </span>
            ))}
          </div>
          <div className="chart__x mono" aria-hidden="true">
            {[0, 30, 60, 90].map(value => (
              <span key={value} style={{ left: `${(sx(value) / W) * 100}%` }}>
                {value} s
              </span>
            ))}
          </div>
        </div>
        <ul className="chart__legend">
          <li>
            <span className="chart__swatch chart__swatch--demand" />
            <span>
              What {RUN_USERS} users could send <em>(depends on how fast your API answers)</em>
            </span>
          </li>
          <li>
            <span className="chart__swatch chart__swatch--delivered" />
            <span>What reaches your API</span>
          </li>
        </ul>
      </div>

      <div className="slot">
        <p className="slot__hint">The report prints here when the run ends</p>
        <div className="slip theme-pad" data-ref="slip">
          <div className="slip__head">
            <span className="slip__title">Test certificate</span>
            <span className="slip__tag">Illustration</span>
          </div>
          <dl className="slip__rows">
            <div>
              <dt>Target</dt>
              <dd className="mono">{host}</dd>
            </div>
            <div>
              <dt>Declared load</dt>
              <dd className="mono">
                {RUN_USERS} users, {RUN_SECONDS} s
              </dd>
            </div>
            <div>
              <dt>Highest rate</dt>
              <dd className="mono">
                {RUN_CAP} of {RUN_CAP} req/s
              </dd>
            </div>
          </dl>
          <div className="slip__foot">
            <span className="slip__stamp" data-ref="stamp">
              Cap held
            </span>
            <span>Score and verdict come from what your run measures.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function RunSection({ signedIn }: { signedIn: boolean }) {
  const rootRef = useRunAnimation();
  const [host, setHost] = useState<string | null>(null);

  return (
    <section className="run" ref={rootRef} aria-labelledby="hero-title">
      <div className="hero">
        <h1 id="hero-title">Put your API under load before your users do.</h1>
        <p className="hero__lede">
          Ratecap sends the load you declare to an API you’re allowed to test, never past the ceiling you set, and turns what it measures into a
          scored report you can share.
        </p>
        <TargetForm id="hero" signedIn={signedIn} onHostChange={setHost} />
        <ul className="hero__facts">
          <li>
            Up to <span className="mono">{LIMITS.MAX_VIRTUAL_USERS}</span> virtual users
          </li>
          <li>
            Runs of up to <span className="mono">{fmtSeconds(LIMITS.MAX_DURATION_SECONDS)}</span>
          </li>
          <li>
            Never more than <span className="mono">{LIMITS.MAX_REQUESTS_PER_SECOND}</span> requests a second
          </li>
        </ul>
        <p className="hero__alt">
          Not ready to sign up? <Link to="/signin">Try the read-only demo</Link> or <Link to="/share/sample">read a sample report</Link>.
        </p>
      </div>

      <div className="run__stage">
        <RunStage host={host ?? 'api.example.com'} />
      </div>

      <div id="how-it-works" className="run__steps">
        <h2>How a run works</h2>
        <ol data-ref="steps">
          {RUN_STEPS.map((step, index) => (
            <li key={step.title} className="run-step" data-step={index}>
              <div className="run-step__body">
                <span className="run-step__n mono" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------- */

function SectionHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="section-head">
      <h2 id={id}>{title}</h2>
      {children && <div className="section-head__body">{children}</div>}
    </div>
  );
}

function LoadGlyph({ users, seconds }: { users: number; seconds: number }) {
  const width = (seconds / LIMITS.MAX_DURATION_SECONDS) * 300;
  const height = (users / LIMITS.MAX_VIRTUAL_USERS) * 50;
  return (
    <svg className="glyph" viewBox="0 0 300 50" preserveAspectRatio="none" aria-hidden="true">
      <rect className="glyph__area" x="0" y={50 - height} width={width} height={height} />
      <path className="glyph__edge" d={`M0,50 L0,${50 - height} L${width},${50 - height} L${width},50`} />
    </svg>
  );
}

function PresetsSection() {
  return (
    <section className="home-section" id="presets" aria-labelledby="presets-title">
      <SectionHead id="presets-title" title="Seven presets, lightest first">
        <p>
          A preset fills in the users, duration, timeout and the limits a good result must stay inside. Change any of them; none can go past the
          platform limits. Every user starts at once and keeps going until the end, so each load is drawn to scale as users over time.
        </p>
      </SectionHead>
      <table className="ladder">
        <caption className="sr-only">Load presets, lightest first</caption>
        <thead>
          <tr>
            <th scope="col">Preset</th>
            <th scope="col" className="ladder__shape-head">
              Load, to scale
            </th>
            <th scope="col">Users</th>
            <th scope="col">Duration</th>
            <th scope="col">p95 budget</th>
            <th scope="col">Errors allowed</th>
          </tr>
        </thead>
        <tbody>
          {PRESETS.map(preset => (
            <tr key={preset.key}>
              <th scope="row">
                <span className="ladder__name">{preset.name}</span>
                <span className="ladder__desc">{preset.description}</span>
              </th>
              <td className="ladder__shape">
                <LoadGlyph users={preset.virtualUsers} seconds={preset.durationSeconds} />
              </td>
              <td className="mono" data-label="Users">
                {preset.virtualUsers}
              </td>
              <td className="mono" data-label="Duration">
                {fmtSeconds(preset.durationSeconds)}
              </td>
              <td className="mono" data-label="p95 budget">
                {fmtInt(preset.p95Ms)} ms
              </td>
              <td className="mono" data-label="Errors allowed">
                {preset.errorBudgetPercent}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ladder__scale">
        Shapes share one scale: full width is {fmtSeconds(LIMITS.MAX_DURATION_SECONDS)}, full height is {LIMITS.MAX_VIRTUAL_USERS} users.
      </p>
    </section>
  );
}

function ScoringSection() {
  const bands = [...READINESS_BANDS].reverse();
  return (
    <section className="home-section" id="scoring" aria-labelledby="scoring-title">
      <SectionHead id="scoring-title" title="One score out of 100, from five signals">
        <p>The weights are fixed, so a score means the same thing on every report, for every team.</p>
      </SectionHead>

      <ol className="weights" aria-label="How the 100 points are split">
        {SCORE_CATEGORIES.map(category => (
          <li key={category.key} className="weight" style={{ flexGrow: category.weight, '--w': category.weight } as CSSProperties}>
            <span className="weight__bar" aria-hidden="true" />
            <span className="weight__points mono">
              {category.weight}
              <small> points</small>
            </span>
            <span className="weight__name">{category.name}</span>
            <span className="weight__question">{category.question}</span>
          </li>
        ))}
      </ol>

      <div className="bands">
        <div className="bands__track" aria-hidden="true">
          {bands.map(band => (
            <span key={band.tone} className={`bands__band bands__band--${band.tone}`} style={{ flexGrow: band.to - band.from + 1 }} />
          ))}
          <span className="bands__cap" style={{ left: `${HARD_CAP_SCORE}%` }}>
            <span className="mono">{HARD_CAP_SCORE}</span>
          </span>
        </div>
        <ul className="bands__labels">
          {bands.map(band => (
            <li key={band.tone} style={{ flexGrow: band.to - band.from + 1 }}>
              <span className={`stamp stamp--${band.tone}`}>
                <span>{band.label}</span>
              </span>
              <span className="mono">
                {band.from}–{band.to}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="cap-rule">
        <p className="cap-rule__title">
          More than {HARD_CAP_ERROR_RATE_PERCENT}% of requests failed? The score stops at {HARD_CAP_SCORE}.
        </p>
        <p>
          However well everything else went, an API that fails one request in twenty is Not ready. Each score also carries a confidence grade, low,
          medium or high, from how many requests and seconds the run collected.
        </p>
      </div>
    </section>
  );
}

/** Each part is marked on the screenshot; x and y are percentages of the image. */
const REPORT_PARTS = [
  { title: 'Share, export or print', body: 'A read-only link that expires, Markdown and JSON exports, and a print layout for PDF.', x: 34, y: 11 },
  { title: 'Verdict, score and confidence', body: 'The band, the score out of 100, and how much evidence stands behind it.', x: 21.6, y: 30 },
  { title: 'What you declared', body: 'Target, environment, users, duration, rate limit, timeout and every request in the plan.', x: 21.6, y: 46 },
  { title: 'What was measured', body: 'Requests, failures, throughput and p50, p95 and p99 latency against your budget.', x: 58.6, y: 46 },
  { title: 'How the score is built', body: 'Each of the five signals against its weight, so a score can be explained line by line.', x: 21.6, y: 75.5 },
  { title: 'Limits you set', body: 'Each limit beside its measurement, within or over.', x: 21.6, y: 89.5 },
];

function ReportSection() {
  return (
    <section className="home-section" id="report" aria-labelledby="report-title">
      <SectionHead id="report-title" title="A report you can hand over">
        <p>
          Every completed run becomes a certificate. Share links are read-only, expire after 1 to 90 days and can be turned off at any time. Further
          down each report: the run over time, findings with recommendations, and what the report cannot tell you.
        </p>
      </SectionHead>
      <div className="report-feature">
        <figure className="report-shot">
          <div className="report-shot__frame">
            <img
              src="/home/report-sample.jpg"
              width={1920}
              height={2130}
              loading="lazy"
              decoding="async"
              alt="The Ratecap report page in the demo workspace: a score of 92 stamped Ready, the declared test settings, measured latency, how the score is built and the limits that were set."
            />
            {REPORT_PARTS.map((part, index) => (
              <span key={part.title} className="report-shot__marker mono" style={{ left: `${part.x}%`, top: `${part.y}%` }} aria-hidden="true">
                {index + 1}
              </span>
            ))}
            <span className="report-shot__label">Sample data</span>
          </div>
          <figcaption>The report page for a run in the read-only demo workspace. Every value on it is sample data.</figcaption>
        </figure>
        <div className="report-parts">
          <ol>
            {REPORT_PARTS.map(part => (
              <li key={part.title}>
                <h3>{part.title}</h3>
                <p>{part.body}</p>
              </li>
            ))}
          </ol>
          <Link to="/share/sample" className="btn btn--lg report-parts__cta">
            Open the sample report
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

const RULES = [
  'Every remote address must use HTTPS.',
  'Hosts that resolve to private, loopback or reserved addresses are rejected, and checked again each time a run is queued.',
  'Redirects are followed only within the same origin.',
  'Plans never carry credentials: Authorization and Cookie headers are refused, as are values that look like keys.',
  'Production runs ask for a fresh confirmation every time.',
  'A platform kill switch can stop every new and scheduled run from starting.',
];

function SafetySection() {
  return (
    <section className="home-section" id="safety" aria-labelledby="safety-title">
      <SectionHead id="safety-title" title="Limits a plan can’t switch off">
        <p>The API enforces them when a plan is saved and again when a run starts. You confirm that you may test each target; Ratecap does the rest.</p>
      </SectionHead>
      <div className="guard">
        <table className="spec guard__spec">
          <caption className="sr-only">Platform limits</caption>
          <tbody>
            {PLATFORM_LIMITS.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="guard__rules">
          {RULES.map(rule => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const TEASER = ['what', 'source', 'production', 'auth', 'real'];

function FaqTeaser() {
  const items = TEASER.map(faqById).filter((item): item is NonNullable<typeof item> => !!item);
  return (
    <section className="home-section home-faq" id="questions" aria-labelledby="questions-title">
      <SectionHead id="questions-title" title="Questions people ask first">
        <p>
          <Link to="/faq" className="text-link">
            All questions
          </Link>
        </p>
      </SectionHead>
      <div className="home-faq__list">
        {items.map(item => (
          <details key={item.id} className="faq">
            <summary>{item.question}</summary>
            <div className="faq__answer">
              {item.answer.map(paragraph => (
                <p key={paragraph.slice(0, 32)}>{paragraph}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function CapEmblem() {
  return (
    <div className="emblem graph" aria-hidden="true">
      <svg className="emblem__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <path className="chart__held" d={HELD_PATH} />
        <path className="chart__demand" d={DEMAND_PATH} />
        <path className="chart__delivered" d={DELIVERED_PATH} />
      </svg>
      <span className="emblem__cap" />
      <span className="emblem__label mono">{RUN_CAP} req/s, held</span>
    </div>
  );
}

function ClosingCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="closing__inner">
        <div className="closing__text">
          <h2 id="closing-title">Paste an endpoint. Get a scored report.</h2>
          <p>Start with a {smokeLength} smoke test on staging. If it holds, turn up the load.</p>
          <TargetForm id="closing" signedIn={signedIn} />
        </div>
        <CapEmblem />
      </div>
    </section>
  );
}

export function HomePage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="site theme-rig home">
      <SiteHeader signedIn={signedIn} current="/" />
      <main id="main">
        <RunSection signedIn={signedIn} />
        <PresetsSection />
        <ScoringSection />
        <ReportSection />
        <SafetySection />
        <FaqTeaser />
        <ClosingCta signedIn={signedIn} />
      </main>
      <SiteFooter />
    </div>
  );
}
