import { fmtSeconds } from '../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE, LIMITS, SCORE_CATEGORIES, presetByKey } from '../lib/readiness';

/** Questions shared by the FAQ page and the homepage teaser. Every answer is checked against the server and worker code. */
export interface Faq {
  id: string;
  question: string;
  answer: string[];
  link?: { to: string; label: string };
}

export interface FaqGroup {
  id: string;
  title: string;
  items: Faq[];
}

export const smokeLength = fmtSeconds(presetByKey('smoke')?.durationSeconds);
const weights = SCORE_CATEGORIES.map(category => `${category.name.toLowerCase()} ${category.weight}`).join(', ');

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: 'basics',
    title: 'The basics',
    items: [
      {
        id: 'what',
        question: 'What is Ratecap?',
        answer: [
          'Ratecap load-tests HTTP APIs that you own or are allowed to test. You describe the requests and the load, Ratecap sends them from its own servers inside fixed limits, and each run becomes a scored readiness report you can share.',
        ],
      },
      {
        id: 'who',
        question: 'Who is it for?',
        answer: [
          'Teams deciding whether an API is ready to release: the developers who build it, the people who test and run it, and whoever signs off the release.',
          `It is built for checking readiness at a modest, safe scale, up to ${LIMITS.MAX_VIRTUAL_USERS} virtual users and ${LIMITS.MAX_REQUESTS_PER_SECOND} requests per second. It is not a tool for finding the breaking point of a very large system.`,
        ],
      },
      {
        id: 'install',
        question: 'Do I need to install anything?',
        answer: ['No. You set up tests in the browser, and Ratecap’s worker sends the requests. Nothing runs on your machine.'],
      },
      {
        id: 'try',
        question: 'Can I look around before I sign up?',
        answer: [
          'Yes. The sign-in page opens a read-only demo workspace filled with sample data, and the sample report shows a complete report. Both are labelled as sample data.',
        ],
        link: { to: '/share/sample', label: 'Open the sample report' },
      },
    ],
  },
  {
    id: 'tests',
    title: 'Running tests',
    items: [
      {
        id: 'terms',
        question: 'What do virtual users, duration and request rate mean?',
        answer: [
          'A virtual user sends your requests one after another, in order, then starts again from the first. Duration is how long the run lasts. The request rate is the most requests per second the whole run may send, shared by every virtual user.',
          'All virtual users start at the same moment; there is no gradual ramp-up.',
        ],
      },
      {
        id: 'limits',
        question: 'What are the limits?',
        answer: [
          `Up to ${LIMITS.MAX_VIRTUAL_USERS} virtual users, ${LIMITS.MAX_DURATION_SECONDS} seconds, ${LIMITS.MAX_REQUESTS_PER_SECOND} requests per second and ${LIMITS.MAX_REQUESTS_PER_PLAN} requests per plan. Each request times out between ${LIMITS.MIN_REQUEST_TIMEOUT_MS} ms and ${LIMITS.MAX_REQUEST_TIMEOUT_MS / 1000} seconds, and a request body can be up to ${LIMITS.MAX_REQUEST_BODY_BYTES / 1024} KB.`,
          'The API checks these when a plan is saved and again when a run starts, so a plan cannot go past them.',
        ],
        link: { to: '/docs#limits', label: 'All limits' },
      },
      {
        id: 'source',
        question: 'Where does the test traffic come from?',
        answer: [
          'From Ratecap’s servers, never from your browser. If your API only accepts requests from known addresses, its firewall may block the run.',
        ],
      },
      {
        id: 'production',
        question: 'Can I test a production system?',
        answer: [
          'Yes, if you are authorised to. Mark the target as production when you add it. Every production run then asks you to confirm before it starts, and records who started it.',
          'Run a smoke test on staging first, and tell the people who run the system before you test it.',
        ],
      },
      {
        id: 'auth',
        question: 'Can I send an API key or log in as a user?',
        answer: [
          'No. Plans are stored and appear in shared reports, so they never carry credentials. Authorization, Cookie and proxy headers are refused, as are values that look like tokens or keys.',
          'Test endpoints that answer without credentials, or a staging environment set up for testing.',
        ],
      },
      {
        id: 'private',
        question: 'Can I test something on localhost or a private network?',
        answer: [
          'No. Hosts that resolve to private, loopback or reserved addresses are rejected, and the address is checked again each time a run is queued. Remote hosts must use HTTPS.',
        ],
      },
      {
        id: 'stop',
        question: 'Can I stop a run once it has started?',
        answer: [
          'Yes, from the Runs page. You can stop your own runs; project owners, editors and workspace admins can stop anyone’s.',
        ],
      },
      {
        id: 'schedule',
        question: 'Can tests run on a schedule?',
        answer: [
          'Yes. An approved plan can repeat on a schedule or run once at a set time, in the time zone you choose. Scheduled runs keep to the same limits.',
        ],
      },
    ],
  },
  {
    id: 'reports',
    title: 'Scores and reports',
    items: [
      {
        id: 'score',
        question: 'What does the readiness score mean?',
        answer: [
          `A number from 0 to 100, built from five signals with fixed weights: ${weights}. 90 and above is Ready, 75 to 89 Conditionally ready, 50 to 74 Needs investigation, and below 50 Not ready.`,
          'It describes how the API behaved under the load you declared. It is not a promise about live traffic.',
        ],
        link: { to: '/docs#score', label: 'How the score is built' },
      },
      {
        id: 'cap',
        question: `Why is my score capped at ${HARD_CAP_SCORE}?`,
        answer: [
          `More than ${HARD_CAP_ERROR_RATE_PERCENT}% of requests failed. An API that fails that often is not ready, so the score cannot go above ${HARD_CAP_SCORE} however good the other signals look.`,
        ],
      },
      {
        id: 'differ',
        question: 'Why did two runs of the same plan score differently?',
        answer: [
          'Networks, other traffic, caches, deployments and data all change between runs. Compare runs of the same plan against the same environment, check each report’s confidence grade, and make a good run the baseline so later runs are measured against it.',
        ],
      },
      {
        id: 'p95',
        question: 'How should I read p95 latency and throughput?',
        answer: [
          'p95 is the time that 95 of every 100 requests finished within. It shows what your slower users experience, which an average hides. Throughput is the number of requests per second the run achieved; it cannot go above the rate you set.',
        ],
      },
      {
        id: 'real',
        question: 'Are any results simulated?',
        answer: [
          'Not in your workspace: every figure in a report comes from requests the worker actually sent. The demo workspace and the sample report use sample data and say so, and the animation on the homepage is an illustration.',
        ],
      },
      {
        id: 'share',
        question: 'Who can see my reports?',
        answer: [
          'People in your workspace who can view reports. A share link gives anyone who has it a read-only copy of one report until it expires, after 1 to 90 days, or until you turn it off. Only a hash of the link is stored, and shared pages ask search engines not to index them.',
        ],
      },
      {
        id: 'export',
        question: 'Can I export a report?',
        answer: ['Yes, as Markdown or JSON, or print it to PDF from the browser.'],
      },
    ],
  },
  {
    id: 'safety',
    title: 'Safety and accounts',
    items: [
      {
        id: 'authorised',
        question: 'How does Ratecap keep tests authorised and safe?',
        answer: [
          'You confirm that you own or may test each target when you add it. Ratecap cannot check who owns a public address, so that responsibility is yours.',
          'On top of that: fixed limits on load, no private addresses, redirects only to the same origin, confirmation for every production run, a record of who started each run, and a kill switch for platform administrators.',
        ],
      },
      {
        id: 'kill',
        question: 'What is the kill switch?',
        answer: [
          'A control for platform administrators. While it is on, no new run or scheduled run can start, in any workspace. Runs already in progress carry on until they finish or someone stops them.',
        ],
      },
      {
        id: 'roles',
        question: 'What can each role do?',
        answer: [
          'Owners and admins manage people and have full control of every project. Members read reports and work in projects as their project role allows. Testers read reports and run approved plans in the projects they are added to.',
        ],
        link: { to: '/docs#roles', label: 'Roles in detail' },
      },
      {
        id: 'join',
        question: 'How do I join my team’s workspace?',
        answer: [
          'Ask an admin for an invitation code and enter it after you sign up. Or ask to join with your workspace’s ID, which anyone in the workspace can find in Settings under Team; an admin then approves the request.',
        ],
      },
      {
        id: 'password',
        question: 'I forgot my password.',
        answer: ['Choose “Forgot password?” on the sign-in page. We email you a reset link that works for 15 minutes.'],
        link: { to: '/signin', label: 'Go to sign in' },
      },
    ],
  },
];

export function faqById(id: string): Faq | undefined {
  for (const group of FAQ_GROUPS) {
    const found = group.items.find(item => item.id === id);
    if (found) return found;
  }
  return undefined;
}
