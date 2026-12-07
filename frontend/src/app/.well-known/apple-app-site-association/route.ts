// iOS universal links: story, profile and account links open in the app when it is installed.
// APPLE_TEAM_ID comes from the Apple developer account (set when the iOS app is published).

export const dynamic = 'force-static';

export function GET() {
  const appID = `${process.env.APPLE_TEAM_ID ?? 'TEAMID'}.ng.pods.app`;
  return Response.json({
    applinks: {
      details: [{ appIDs: [appID], components: [{ '/': '/s/*' }, { '/': '/u/*' }, { '/': '/verify-email' }, { '/': '/reset-password' }] }],
    },
  });
}
