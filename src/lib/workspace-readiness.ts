/** Presentation only. These messages never authorize a workspace launch. */
export function workspaceReadinessMessage(status: unknown): string | null {
  switch (status) {
    case 'provisioning_pending':
      return 'Workspace setup is pending. Your existing payment or trial authorization is preserved. Check again or contact support; do not pay again to finish setup.';
    case 'recovery_required':
      return 'Workspace setup needs support to complete. Your payment or trial authorization is preserved. Contact MarkChat support before retrying setup.';
    case 'sync_pending':
      return 'Your workspace is linked. Plan access is still synchronizing; check again before launching.';
    case 'sync_failed':
      return 'Workspace access could not synchronize. Check again or contact support. No additional payment is needed to retry synchronization.';
    case 'restricted':
      return 'Workspace access is restricted. Review the current subscription or contact support before taking further action.';
    case 'ready_to_verify':
      return 'Your workspace is provisioned and synchronized. Secure launch requires a final identity check.';
    default:
      return null;
  }
}
