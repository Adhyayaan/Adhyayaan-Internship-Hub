import test from 'node:test';
import assert from 'node:assert/strict';
import { gate, homeFor } from './gate.ts';

const student = { isSuperadmin: false, isGuide: false, isAdmin: false, lifeStage: 'final-year', college: 'X', discipline: 'Y', assessmentRequired: false, assessmentCompletedAt: null };

test('signed out: only the auth screens are open', () => {
  assert.equal(gate(null, '/'), '/login');
  assert.equal(gate(null, '/explore'), '/login');
  assert.equal(gate(null, '/login'), null);
  assert.equal(gate(null, '/reset-password'), null);
});

test('a temporary password must be changed first, but reset links still open', () => {
  const u = { ...student, mustChangePassword: true };
  assert.equal(gate(u, '/'), '/change-password');
  assert.equal(gate(u, '/change-password'), null);
  assert.equal(gate(u, '/reset-password'), null);
});

test('students without a profile complete it; staff are not asked', () => {
  const u = { ...student, lifeStage: '', college: '' };
  assert.equal(gate(u, '/'), '/complete-profile');
  assert.equal(gate(u, '/complete-profile'), null);
  assert.equal(gate({ ...u, isGuide: true }, '/guide'), null);
});

test('signed-in people leave the auth screens for their home', () => {
  assert.equal(gate(student, '/login'), '/');
  assert.equal(gate({ ...student, isGuide: true }, '/login'), '/guide');
  assert.equal(gate({ ...student, isAdmin: true, isSuperadmin: true }, '/register'), '/superadmin');
});

test('each staff role stays in its own area, plus account and notifications', () => {
  const guide = { ...student, isGuide: true };
  assert.equal(gate(guide, '/'), '/guide');
  assert.equal(gate(guide, '/mentorship/abc'), null);
  assert.equal(gate(guide, '/support-groups/g1/info'), null);
  assert.equal(gate(guide, '/profile'), null);
  assert.equal(gate(guide, '/study/c1/l1'), null);
  assert.equal(gate(guide, '/courses/c1'), '/guide');
  assert.equal(gate(guide, '/onboarding'), '/guide');
  const admin = { ...student, isAdmin: true };
  assert.equal(gate(admin, '/explore'), '/admin');
  assert.equal(gate(admin, '/admin/learners/1'), null);
  const superadmin = { ...student, isSuperadmin: true, isAdmin: true };
  assert.equal(gate(superadmin, '/admin'), null);
  assert.equal(gate(superadmin, '/guide'), '/superadmin');
  assert.equal(gate(superadmin, '/notifications'), null);
  assert.equal(gate(superadmin, '/study/c1/l1'), null);
});

test('a student with the learning profile still to do goes to onboarding', () => {
  const u = { ...student, assessmentRequired: true };
  assert.equal(gate(u, '/'), '/onboarding');
  assert.equal(gate(u, '/onboarding'), null);
  assert.equal(gate(u, '/learning-profile/test/1'), null);
  assert.equal(gate({ ...u, assessmentCompletedAt: '2026-12-01' }, '/'), null);
});

test('homes by role', () => {
  assert.equal(homeFor(student), '/');
  assert.equal(homeFor({ ...student, isGuide: true, isSuperadmin: true }), '/superadmin');
});
