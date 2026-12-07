// Android App Links verification. ANDROID_CERT_SHA256 is the signing certificate fingerprint
// (EAS shows it: `eas credentials`), comma-separated if there are several.

export const dynamic = 'force-static';

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return Response.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'ng.pods.app', sha256_cert_fingerprints: fingerprints },
    },
  ]);
}
