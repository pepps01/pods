import Link from 'next/link';

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <Link
      href="/"
      className="font-black tracking-[-0.03em] text-ink no-underline"
      style={{ fontSize: size }}
      aria-label="Pods home"
    >
      pods<span className="text-ember">.</span>
    </Link>
  );
}
