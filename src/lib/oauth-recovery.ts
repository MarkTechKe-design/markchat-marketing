export function oauthRecoveryMessage(code: unknown): string {
  switch (code) {
    case 'access_denied':
      return 'Google sign-in was cancelled. Continue with Google again, or use your email.';
    case 'google_not_configured':
    case 'GOOGLE_OAUTH_NOT_CONFIGURED':
      return 'Google sign-in is unavailable in this environment. You can use email instead.';
    case 'INVALID_OAUTH_STATE':
    case 'GOOGLE_HANDOFF_INVALID':
    case 'GOOGLE_ONBOARDING_INVALID':
      return 'Your secure Google session expired or was already used. Start Google sign-in again. Your saved payments have not been discarded.';
    case 'GOOGLE_PROVIDER_UNAVAILABLE':
      return 'Google is temporarily unavailable. Try signing in again shortly, or use your email.';
    case 'GOOGLE_ID_TOKEN_INVALID':
      return 'We could not verify your Google identity. Choose your Google account again.';
    case 'GOOGLE_ACCOUNT_COLLISION':
    case 'GOOGLE_LINK_AUTH_REQUIRED':
    case 'CONFLICT':
      return 'Use your existing MarkChat sign-in to verify ownership. Contact support if linking is unavailable.';
    case 'USER_INACTIVE':
    case 'GOOGLE_ACCOUNT_RESTRICTED':
      return 'Your account cannot access this workspace. Contact your workspace administrator or MarkChat support.';
    case 'GOOGLE_ONBOARDING_USED':
      return 'This registration has already been submitted. Sign in with Google to resume the original setup.';
    default:
      return 'Google sign-in could not be completed. Start again or use email. Do not repeat a payment.';
  }
}

/** UI routing only; the Control Plane still authorizes all API requests. */
export function googleRecoveryDestination(payload: {
  sessionScope?: unknown;
  redirect?: unknown;
}): string | null {
  return payload.sessionScope === 'billing' ? '/billing?recovery=subscription' : null;
}
