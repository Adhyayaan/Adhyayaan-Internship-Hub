import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationGroup } from './notification-groups.ts';

test('the link decides the group, the type is the fallback', () => {
  assert.equal(notificationGroup({ type: 'x', href: '/jobhunt/jobs/1' }), 'career');
  assert.equal(notificationGroup({ type: 'new_message', href: '/mentorship/e1' }), 'community');
  assert.equal(notificationGroup({ type: 'x', href: '/study/c1/l2' }), 'learning');
  assert.equal(notificationGroup({ type: 'project_assigned', href: '' }), 'learning');
  assert.equal(notificationGroup({ type: 'x', href: '/profile?tab=google' }), 'account');
  assert.equal(notificationGroup({ type: 'security_role_change', href: '/notifications' }), 'account');
  assert.equal(notificationGroup({ type: 'guide_assigned', href: '/' }), 'community');
  assert.equal(notificationGroup({ type: 'announcement', href: '' }), 'updates');
});
