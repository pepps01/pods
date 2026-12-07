'use client';

import { ApiError } from '@pods/api-client';

/** Turns any thrown error into a message people can act on. */
export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Could not reach Pods. Check your connection and try again.';

export const fieldErrors = (e: unknown): Record<string, string[]> => (e instanceof ApiError ? (e.fields ?? {}) : {});

export function Field({
  name,
  label,
  type = 'text',
  autoComplete,
  hint,
  errors,
  defaultValue,
  required = true,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  hint?: string;
  errors?: string[];
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-bold">{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? `${name}-error` : undefined}
        className="h-12 rounded-tile border border-line bg-surface px-4 text-[15px] outline-none focus:border-ink"
      />
      {hint && !errors?.length ? <span className="text-[12px] text-muted">{hint}</span> : null}
      {errors?.length ? (
        <span id={`${name}-error`} className="text-[13px] text-ember-text">
          {errors.join('. ')}
        </span>
      ) : null}
    </label>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'ok'; children: React.ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-tile px-4 py-3 text-sm font-semibold ${tone === 'error' ? 'bg-ember-soft text-ember-deep' : 'bg-success-soft text-success'}`}
    >
      {children}
    </p>
  );
}

export function PrimaryButton({ busy, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      className={`h-12 rounded-full bg-ink px-5 text-[15px] font-bold text-on-ink disabled:opacity-60 ${rest.className ?? ''}`}
    >
      {busy ? 'Please wait…' : children}
    </button>
  );
}
