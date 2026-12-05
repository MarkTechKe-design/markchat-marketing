import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workspaceReadinessMessage } from '../src/lib/workspace-readiness.ts';

test('workspace provisioning and sync failure do not request another payment', () => {
  assert.match(workspaceReadinessMessage('provisioning_pending'), /do not pay again/);
  assert.match(workspaceReadinessMessage('recovery_required'), /support/);
  assert.match(workspaceReadinessMessage('sync_failed'), /No additional payment/);
});
test('billing entitlement is not a secure launch authorization', () => {
  assert.match(workspaceReadinessMessage('ready_to_verify'), /final identity check/);
  assert.match(workspaceReadinessMessage('restricted'), /restricted/);
  assert.equal(workspaceReadinessMessage({ ready: true }), null);
  assert.equal(workspaceReadinessMessage(undefined), null);
});
