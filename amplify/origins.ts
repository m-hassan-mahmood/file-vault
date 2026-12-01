/**
 * Browser origins allowed to call the REST API.
 * Amplify Hosting sets AWS_APP_ID and AWS_BRANCH during its builds, so each
 * branch deployment allows its own URL. Local sandboxes fall back to the
 * Git-connected production app.
 */
const appId = process.env.AWS_APP_ID ?? 'd4lmh9dsch5d4';
const branch = (process.env.AWS_BRANCH ?? 'main').replace(/[^a-zA-Z0-9-]/g, '-');

/** Suffix that keeps account-wide names (dashboards, alarms) unique per app and branch. */
export const DEPLOYMENT_SUFFIX = `${appId}-${branch}`;

export const ALLOWED_ORIGINS = [`https://${branch}.${appId}.amplifyapp.com`, 'http://localhost:5173'];
