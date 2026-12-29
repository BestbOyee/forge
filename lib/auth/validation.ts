/** Client-side validation and clear, user-safe auth error messages. */

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return "Enter your email address.";
  if (trimmed.length > 254) return "Keep your email address under 254 characters.";
  if (!EMAIL_PATTERN.test(trimmed)) return "Enter a valid email address, for example name@example.com.";
  return null;
}

export function validatePassword(
  password: string,
  options: { allowEmpty?: boolean } = {},
): string | null {
  if (!password) return options.allowEmpty ? null : "Enter your password.";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`;
  }
  if (password.length > 200) return "Keep your password under 200 characters.";
  return null;
}

export function validateSignInInput(email: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (!password) errors.password = "Enter your password.";
  return errors;
}

export function validateSignUpInput(
  email: string,
  password: string,
  confirmPassword: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  if (!confirmPassword) {
    errors.confirmPassword = "Enter your password again.";
  } else if (password && confirmPassword !== password) {
    errors.confirmPassword = "The two passwords do not match.";
  }
  return errors;
}

export function validateNewPassword(
  password: string,
  confirmPassword: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  if (!confirmPassword) {
    errors.confirmPassword = "Enter your new password again.";
  } else if (password && confirmPassword !== password) {
    errors.confirmPassword = "The two passwords do not match.";
  }
  return errors;
}

export type AuthErrorContext =
  | "signIn"
  | "signUp"
  | "reset"
  | "updatePassword"
  | "resend"
  | "signOut"
  | "session";

export interface AuthErrorLike {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
}

export function isAuthNetworkError(error: unknown): boolean {
  if (!error) return false;
  const record = error as AuthErrorLike;
  if (record.name === "AuthRetryableFetchError") return true;
  if (record.status === 0 || record.status === 502 || record.status === 503 || record.status === 504) {
    return true;
  }
  const message = typeof record.message === "string" ? record.message.toLowerCase() : "";
  return (
    message.includes("fetch failed") ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("aborted") ||
    message.includes("econnrefused")
  );
}

const NETWORK_MESSAGE =
  "FORGE could not reach the account service. Check your internet connection and try again. Guest mode still works.";

/**
 * Map Supabase Auth errors to concise messages for students.
 * Never returns raw server internals or credentials.
 */
export function mapAuthError(error: unknown, context: AuthErrorContext): string {
  if (!error) return "Something went wrong. Please try again.";
  if (isAuthNetworkError(error)) return NETWORK_MESSAGE;

  const record = error as AuthErrorLike;
  const code = typeof record.code === "string" ? record.code.toLowerCase() : "";
  const message = typeof record.message === "string" ? record.message.toLowerCase() : "";

  if (
    code === "invalid_credentials" ||
    message.includes("invalid login credentials") ||
    message.includes("invalid email or password")
  ) {
    return "Email or password is incorrect.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Verify your email before signing in. Check your inbox for the verification link.";
  }
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already been registered") ||
    message.includes("user already exists")
  ) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (
    code === "weak_password" ||
    message.includes("password should be at least") ||
    message.includes("password is too weak") ||
    message.includes("password should contain")
  ) {
    return "That password is too weak. Use at least 8 characters with a mix of letters and numbers.";
  }
  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("you can only request this after") ||
    message.includes("email rate limit exceeded")
  ) {
    return "Too many attempts. Wait a few minutes and try again.";
  }
  if (
    code === "email_address_invalid" ||
    code === "validation_failed" ||
    message.includes("unable to validate email address") ||
    message.includes("invalid email")
  ) {
    return "Enter a valid email address.";
  }
  if (code === "signup_disabled" || message.includes("signups not allowed")) {
    return "New account creation is turned off on this server. Continue as a guest.";
  }
  if (
    code === "otp_expired" ||
    message.includes("link is invalid or has expired") ||
    message.includes("token has expired") ||
    message.includes("expired or is invalid")
  ) {
    return "This link is invalid or has expired. Request a new one.";
  }
  if (message.includes("should be different from the old password")) {
    return "Choose a password that is different from your current password.";
  }
  if (
    code === "session_not_found" ||
    record.name === "AuthSessionMissingError" ||
    message.includes("auth session missing") ||
    message.includes("session from session_id claim in jwt does not exist")
  ) {
    if (context === "updatePassword" || context === "reset") {
      return "Your reset link has expired or was already used. Request a new one.";
    }
    return "Your session has expired. Sign in again.";
  }
  if (message.includes("captcha")) {
    return "Complete the security check and try again.";
  }
  if (message.includes("password") && context === "signIn") {
    return "Email or password is incorrect.";
  }
  if (context === "signUp") {
    return "FORGE could not create the account. Check your details and try again.";
  }
  if (context === "reset") {
    return "FORGE could not send the reset email. Check the address and try again.";
  }
  if (context === "updatePassword") {
    return "FORGE could not update your password. Please try again.";
  }
  if (context === "resend") {
    return "FORGE could not resend the verification email. Please try again.";
  }
  if (context === "signOut") {
    return "FORGE could not sign out. Reload the page and try again.";
  }
  return "The account request failed. Please try again.";
}
