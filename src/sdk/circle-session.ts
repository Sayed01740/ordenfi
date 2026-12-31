/** Where the Circle Email Wallet session is kept for this tab. */
export const CIRCLE_SESSION_KEY = "agfusion_circle_session_v1";

/** Whether there may be a session to restore. Says yes when storage cannot be read, so the full check decides. */
export function hasStoredCircleSession(): boolean {
  try {
    return window.sessionStorage.getItem(CIRCLE_SESSION_KEY) !== null;
  } catch {
    return true;
  }
}
