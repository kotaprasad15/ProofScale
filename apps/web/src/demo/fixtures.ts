import { evaluatePermissions, type ScoreBreakdown, type TestPlan, type TestRun } from '@proofscale/shared';
import type { DemoRole } from './session';

// Explicit sample data, separate from authentication, storage and the scoring engine.
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
export const organization = { id: 'demo_org', name: 'Ratecap Demo Workspace', slug: 'ratecap-demo' };
export const project = { id: 'demo_project', organizationId: organization.id, name: 'Checkout API · Demo', description: 'Sample readiness evidence', environment: 'staging', status: 'active' };
export const targets = [{ id: 'demo_target', projectId: project.id, baseUrl: 'https://checkout.example.test', healthUrl: 'https://checkout.example.test/health', environment: 'staging', authorizationStatus: 'verified', allowedHost: 'checkout.example.test', createdAt: at(72), updatedAt: at(2) }];
export const plan: TestPlan = {
  id: 'demo_plan', projectId: project.id, name: 'Checkout readiness · Sample plan', targetBaseUrl: targets[0].baseUrl, environment: 'staging',
  durationSeconds: 60, virtualUsers: 20, maxRequestsPerSecond: 50, requestTimeoutMs: 5000,
  requests: [{ id: 'demo_request', name: 'Checkout health', method: 'GET', path: '/health', enabled: true }],
  thresholds: { p95LatencyMs: 500, p99LatencyMs: 1000, maxErrorRatePercent: 5, minRequestsPerSecond: 10 },
  status: 'approved', createdBy: 'demo_owner', createdAt: at(72), updatedAt: at(2),
};
export const legacyPlan = { ...plan, targetId: targets[0].id, profile: 'smoke', version: 1, planStatus: 'approved', scoringVersion: 'mvp-1', scenariosJson: '[]', loadProfileJson: '{}', thresholdsJson: '{}' };

function breakdown(score: number): ScoreBreakdown {
  const categoryScores = score === 92 ? [96, 92, 90, 94, 81] : [score, score, score, score, score];
  const weights = [.3, .25, .2, .15, .1];
  const keys = ['reliability', 'latency', 'capacityBehavior', 'stability', 'readinessHygiene'];
  return {
    scoringVersion: 'mvp-1', overallScore: score, label: score >= 90 ? 'Ready' : score >= 75 ? 'Conditionally ready' : 'Not ready', confidence: 'high',
    categories: Object.fromEntries(keys.map((key, i) => [key, { score: categoryScores[i], weight: weights[i], weightedScore: Number((categoryScores[i] * weights[i]).toFixed(1)), passed: true, notes: 'Illustrative sample category' }])) as ScoreBreakdown['categories'],
    criticalFailures: score < 50 ? ['Sample error-rate cap exceeded'] : [], limitations: ['Sample evidence for product exploration. No traffic was sent.'],
  };
}

export const runs = [92, 86, 78].map((score, index) => {
  const startedAt = at(2 + index * 12), finishedAt = new Date(Date.parse(startedAt) + 60_000).toISOString();
  const p95 = 184 + index * 66;
  return {
    id: `demo_run_${index + 1}`, projectId: project.id, organizationId: organization.id, targetId: targets[0].id, testPlanId: plan.id,
    targetBaseUrl: targets[0].baseUrl, testPlanName: plan.name, planName: plan.name, environment: 'staging', status: 'completed' as const, requestedByUserId: 'demo_tester',
    createdAt: startedAt, requestedAt: startedAt, startedAt, finishedAt, score, readinessLabel: score >= 90 ? 'Ready' : 'Conditionally ready',
    scoreBreakdown: breakdown(score), confidence: 'high', scoringVersion: 'mvp-1', runKind: 'server_side', planVersion: 1,
    summaryMetrics: { totalRequests: 1200, successfulRequests: 1198, failedRequests: 2, errorRate: 2 / 1200, p50Ms: 94, p95Ms: p95, p99Ms: p95 + 72, throughputRps: 20, durationSeconds: 60 },
    envelope: plan, progress: null,
    result: {
      runId: `demo_run_${index + 1}`, testPlanId: plan.id, targetBaseUrl: targets[0].baseUrl, environment: 'staging', startedAt, finishedAt, durationSeconds: 60,
      totalRequests: 1200, successfulRequests: 1198, failedRequests: 2, errorRatePercent: 2 / 12, requestsPerSecond: 20,
      p50LatencyMs: 94, p95LatencyMs: p95, p99LatencyMs: p95 + 72, passed: true,
      thresholdResults: { p95Latency: { actual: p95, limit: 500, passed: true }, errorRate: { actual: 2 / 12, limit: 5, passed: true }, requestsPerSecond: { actual: 20, limit: 10, passed: true } },
      samples: Array.from({ length: 1200 }, (_, sample) => ({ requestId: 'demo_request', requestName: 'Checkout health', virtualUserId: sample % 20, method: 'GET', status: sample % 600 === 599 ? 500 : 200, ok: sample % 600 !== 599, latencyMs: Math.round(80 + Math.abs(Math.sin(sample * .13)) * (p95 - 75)), timestamp: new Date(Date.parse(startedAt) + sample * 50).toISOString() })),
    },
  };
});
export const executionRuns: TestRun[] = runs;

export function profile(role: DemoRole) {
  return {
    user: { id: `demo_${role}`, email: `${role}@demo.ratecap.test`, displayName: role === 'owner' ? 'Demo Workspace Owner' : 'Demo QA Tester', role: 'member', onboardingStatus: 'completed' },
    activeOrganizationId: organization.id, activeProjectId: project.id, orgRole: role, projectRole: role,
    permissions: evaluatePermissions(role, role), organizations: [{ ...organization, role }], projects: [{ ...project, memberRole: role }],
  };
}

export function demoQuery(path: string, input: Record<string, any>, role: DemoRole): unknown {
  const run = runs.find(item => item.id === input?.runId) || runs[0];
  switch (path) {
    case 'auth.me': return profile(role);
    case 'projects.list': return [project];
    case 'targets.listByProject': return targets;
    case 'testPlans.listByProject': return [legacyPlan];
    case 'runs.listByProject': return runs;
    case 'runs.list': return { items: runs.map(item => ({ ...item, shortId: item.id.replace('demo_', ''), targetName: item.targetBaseUrl, targetVersionLabel: 'Sample v1', policyResult: 'pass', regressionStatus: 'improved' })), nextCursor: null };
    case 'system.health': return { status: 'ok', service: 'Sample workspace', scoringVersion: 'mvp-1', timestamp: at(0) };
    case 'system.killSwitchStatus': return { enabled: false, reason: null };
    case 'reports.getReportByRunId': return { run, plan: legacyPlan, target: targets[0], findings: [{ id: 'demo_finding', severity: 'info', title: 'Within the declared envelope', evidence: 'Sample p95 latency stays below the 500ms budget.', recommendation: 'Validate your own authorized target before making a release decision.' }] };
    case 'runs.getTimeline': return { items: [{ id: 'demo_event', eventType: 'run.completed', message: 'Sample bounded check completed.', timestamp: run.finishedAt, createdAt: run.finishedAt }], nextCursor: null };
    case 'reports.exportJson': return { json: JSON.stringify({ sample: true, run, plan: legacyPlan }, null, 2) };
    case 'reports.exportMarkdown': return { markdown: `# Ratecap sample report\n\nIllustrative evidence — no traffic sent.\n\nScore: ${run.score}/100\nTarget: ${run.targetBaseUrl}\n` };
    case 'reports.compareRuns': {
      const baseline = runs.find(item => item.id === input.baselineRunId) || runs[1];
      const current = runs.find(item => item.id === input.currentRunId) || runs[0];
      return { scoreDiff: current.score - baseline.score, p95DiffMs: current.summaryMetrics.p95Ms - baseline.summaryMetrics.p95Ms, throughputDiffRps: 0, errorRateDiffPercent: 0, regressionStatus: current.score >= baseline.score ? 'improved' : 'regressed', summary: 'Comparison of illustrative sample runs. Validate an authorized target for real readiness evidence.' };
    }
    case 'telemetry.getProjectHistory': return { points: [...runs].reverse().map(item => ({ runId: item.id, timestamp: item.finishedAt, score: item.score, p95Ms: item.summaryMetrics.p95Ms, throughputRps: 20, errorRatePercent: item.summaryMetrics.errorRate * 100 })), baseline: null, policy: null, limitations: ['Illustrative demo history — no traffic sent.'] };
    case 'organizations.listMembers': return ['owner', 'tester'].map(value => ({ id: `demo_member_${value}`, userId: `demo_${value}`, userEmail: `${value}@demo.ratecap.test`, role: value, status: 'active' }));
    case 'notifications.list': return { items: [], unreadCount: 0, nextCursor: null };
    case 'notifications.preferences.get': return {};
    case 'baselines.getActive': case 'policies.getActive': return null;
    case 'schedules.previewNextRun': return { nextRunAt: at(-24), nextRuns: [at(-24)], valid: true };
    case 'schedules.getHistory': return { items: [], nextCursor: null };
    case 'schedules.list': case 'policies.list': case 'notificationRules.list': case 'accessRequests.listForReview': return [];
    default: throw new Error('This preview is read-only. Sign in to use this feature with your own workspace.');
  }
}
