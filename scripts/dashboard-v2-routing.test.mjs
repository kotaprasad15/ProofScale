import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../apps/web/src/utils/dashboardVersion.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { workspaceTab, toCurrentWorkspacePath } = await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
test('preview links redirect to main routes preserving report and plan state', () => {
  for (const page of ['targets','plans','runs','reports','history','schedules','organization','settings']) {
    const suffix='?runId=run_123&planId=plan_456#details';
    assert.equal(toCurrentWorkspacePath('/dashboard-v2/'+page+suffix),'/'+page+suffix);
    assert.equal(workspaceTab('/'+page),page);
  }
  assert.equal(toCurrentWorkspacePath('/dashboard-v2'),'/dashboard');
  assert.equal(toCurrentWorkspacePath('/dashboard-v2/?planId=a'),'/dashboard?planId=a');
});
test('standard, public and external URLs stay unchanged', () => {
  for (const path of ['/dashboard','/reports?runId=a','/home','/signin','/signup','/docs#metrics','/faq','https://example.test/reports','//example.test/reports','/dashboard-v20/reports']) assert.equal(toCurrentWorkspacePath(path),path);
});
test('overview aliases and unknown paths resolve safely', () => {
  for (const path of ['/dashboard','/projects','/dashboard-v2','/dashboard-v2/','/unknown']) assert.equal(workspaceTab(path),'projects');
});
