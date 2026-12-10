import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectStages } from './project-stage.ts';
import { keyFocus, scoreBand } from './project-rubric.ts';

const sub = (evaluationStatus, submittedAt = '2026-12-02T10:00:00Z') => ({ evaluationStatus, submittedAt });

test('no projects: every stage is pending', () => {
  const r = projectStages([]);
  assert.equal(r.title, null);
  assert.deepEqual(r.stages.map((s) => s.state), ['pending', 'pending', 'pending', 'pending']);
});

test('an open brief comes before submitted work', () => {
  const r = projectStages([
    { title: 'Done one', assignedAt: '2026-11-01T00:00:00Z', latestSubmission: sub('ready') },
    { title: 'Open one', assignedAt: '2026-11-20T00:00:00Z', latestSubmission: null },
  ]);
  assert.equal(r.title, 'Open one');
  assert.deepEqual(r.stages.map((s) => s.state), ['done', 'active', 'pending', 'pending']);
});

test('submitted work follows its AI review status', () => {
  const at = (status) => projectStages([{ title: 'P', assignedAt: '2026-11-01T00:00:00Z', latestSubmission: sub(status) }]).stages.map((s) => s.state);
  assert.deepEqual(at('pending'), ['done', 'done', 'active', 'pending']);
  assert.deepEqual(at('failed'), ['done', 'done', 'active', 'pending']);
  assert.deepEqual(at('ready'), ['done', 'done', 'done', 'active']);
});

test('the newest submission is shown when nothing is open', () => {
  const r = projectStages([
    { title: 'Old', assignedAt: '2026-10-01T00:00:00Z', latestSubmission: sub('ready', '2026-10-05T00:00:00Z') },
    { title: 'New', assignedAt: '2026-11-01T00:00:00Z', latestSubmission: sub('pending', '2026-12-01T00:00:00Z') },
  ]);
  assert.equal(r.title, 'New');
});

test('score bands and the key focus', () => {
  assert.equal(scoreBand(17, 20), 'strong');
  assert.equal(scoreBand(13, 20), 'fair');
  assert.equal(scoreBand(6, 20), 'attention');
  assert.equal(scoreBand(2, 10), 'focus');
  assert.equal(scoreBand(1, 0), 'focus');
  const criteria = [{ criterion: 'A', score: 17, maxScore: 20 }, { criterion: 'B', score: 2, maxScore: 10 }, { criterion: 'C', score: 6, maxScore: 20 }];
  assert.equal(keyFocus(criteria)?.criterion, 'B');
  assert.equal(keyFocus([{ criterion: 'A', score: 19, maxScore: 20 }]), null);
});
