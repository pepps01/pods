'use client';

/**
 * A small in-editor preview of the reader: one segment per screen,
 * progress bars along the top, tap right to go forward and left to go back.
 */
export function StoryPreview({
  title,
  coverColor,
  segments,
  index,
  onIndex,
}: {
  title: string;
  coverColor: string;
  segments: string[];
  index: number;
  onIndex: (i: number) => void;
}) {
  const count = segments.length;
  const i = Math.min(Math.max(index, 0), Math.max(count - 1, 0));
  const body = segments[i];

  return (
    <div
      className="relative mx-auto flex aspect-[9/16] w-full max-w-[260px] flex-col overflow-hidden rounded-[28px] bg-night p-4 text-white shadow-[0_8px_30px_rgba(0,0,0,0.18)]"
      aria-label="Preview"
    >
      <div className="flex gap-[3px]" aria-hidden="true">
        {(count ? segments : ['']).map((_, k) => (
          <span key={k} className={`h-[3px] flex-1 rounded-full ${k <= i && count ? 'bg-ember' : 'bg-white/25'}`} />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span aria-hidden="true" className="size-7 shrink-0 rounded-full ring-2 ring-ember" style={{ background: coverColor }} />
        <span className="truncate text-[12px] font-bold">{title || 'Untitled'}</span>
      </div>
      <div className="flex flex-1 items-center overflow-hidden py-4">
        {body ? (
          <p className="whitespace-pre-wrap text-[16px] font-medium leading-[1.55]">{body}</p>
        ) : (
          <p className="text-[14px] text-white/60">Your segments show up here, one screen at a time.</p>
        )}
      </div>
      <p className="text-center text-[11px] text-white/50" aria-live="polite">
        {count ? `${i + 1} of ${count}` : 'No segments yet'}
      </p>
      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous segment"
            onClick={() => onIndex(Math.max(0, i - 1))}
            className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize"
          />
          <button
            type="button"
            aria-label="Next segment"
            onClick={() => onIndex(Math.min(count - 1, i + 1))}
            className="absolute inset-y-0 right-0 w-2/3 cursor-e-resize"
          />
        </>
      )}
    </div>
  );
}
