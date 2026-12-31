import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Adds the per-environment parts of push notifications to app.json.
 *
 * - Android delivery goes Expo push service → Firebase Cloud Messaging, so the build needs the
 *   Firebase app's google-services.json: put it next to this file locally, or upload it as the
 *   EAS file variable GOOGLE_SERVICES_JSON (EAS sets the variable to the file's path).
 * - The Expo push token is tied to the EAS project: set EAS_PROJECT_ID (from `eas init`).
 *
 * iOS needs no Firebase file; EAS manages the APNs key.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ?? (existsSync('./google-services.json') ? './google-services.json' : undefined);
  const projectId = process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId;

  return {
    ...config,
    name: config.name ?? 'Pods',
    slug: config.slug ?? 'pods',
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
    ios: { ...config.ios, ...(existsSync('./GoogleService-Info.plist') ? { googleServicesFile: './GoogleService-Info.plist' } : {}) },
    extra: { ...config.extra, ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}) },
  };
};
