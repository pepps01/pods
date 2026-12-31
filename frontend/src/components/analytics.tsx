import Script from 'next/script';

/**
 * Google Analytics 4. Off unless NEXT_PUBLIC_GA_ID (a `G-XXXXXXXXXX` measurement ID) is set,
 * so local and test builds send nothing. Page views are counted by GA's own enhanced
 * measurement, which also catches client-side route changes.
 */
export function Analytics() {
  const id = process.env.NEXT_PUBLIC_GA_ID?.trim();
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga4-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`}
      </Script>
    </>
  );
}
