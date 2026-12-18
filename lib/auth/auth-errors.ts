// Only stable codes may cross redirects. Provider messages can contain
// diagnostics, and anyone can supply the error query parameter.
const messages = {
  access_denied: 'Sign-in was cancelled or denied. Please try again.',
  no_code: 'This sign-in link is incomplete. Request a new link.',
  otp_expired: 'This link has expired. Request a new one.',
  invalid_credentials: 'Invalid login credentials. Check your email and password.',
  email_not_confirmed: 'Confirm your email before signing in.',
  captcha_failed: 'The security check failed. Please try again.',
  weak_password: 'Choose a stronger password.',
  same_password: 'Choose a different password.',
  over_email_send_rate_limit: 'Please wait before requesting another email.',
  over_request_rate_limit: 'Too many requests. Please wait and try again.',
  auth_failed: 'Authentication failed. Please try again.',
}

type AuthErrorCode = keyof typeof messages

export function authErrorCode(code: unknown): AuthErrorCode {
  return typeof code === 'string' && Object.hasOwn(messages, code)
    ? code as AuthErrorCode
    : 'auth_failed'
}

export function authErrorMessage(code?: string): string {
  return messages[authErrorCode(code)]
}
