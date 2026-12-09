// Optional defaults for deployment (Vercel / GitHub Pages).
// Note: An OAuth 2.0 Web Client ID is safe to expose publicly—it is locked to
// your Authorized JavaScript Origins in Google Cloud Console, and access to
// calendars is enforced by each signed-in user's Google Calendar permissions.
export const APP_CONFIG = {
  // Paste your Google Cloud OAuth 2.0 Web Client ID here when deploying,
  // or leave empty to enter it right inside the app's Connect / Share dialog.
  googleClientId: '',

  // Preferred calendar name to auto-select after signing in (case & dash insensitive).
  defaultCalendarName: 'Travel – Japan',

  // Optional: hardcode a specific Google Calendar ID (can also be passed via ?calId=...)
  defaultCalendarId: '',
};
