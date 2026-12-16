import { forwardRef, useId, type InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helperText?: string;
  error?: string;
  prefix?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    helperText,
    error,
    prefix,
    className = "",
    required,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;

  const describedBy = [
    error ? errorId : null,
    helperText ? helperId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="mb-1.5 block text-sm font-semibold text-ink-primary"
      >
        {label}
        {required ? (
          <span className="ml-1 text-vermilion" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      {prefix ? (
        <div className="flex w-full min-w-0 items-center gap-2">
          <span className="shrink-0 font-mono text-sm text-ink-secondary">
            {prefix}
          </span>
          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            className={[
              "min-h-11 min-w-0 flex-1 rounded-md border bg-paper-elevated px-3 py-2.5 text-base text-ink-primary",
              "placeholder:text-ink-muted",
              "focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
              "disabled:cursor-not-allowed disabled:bg-paper-subtle disabled:opacity-60",
              error ? "border-status-danger" : "border-line-strong",
              className,
            ].join(" ")}
            {...rest}
          />
        </div>
      ) : (
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            "min-h-11 w-full rounded-md border bg-paper-elevated px-3 py-2.5 text-base text-ink-primary",
            "placeholder:text-ink-muted",
            "focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
            "disabled:cursor-not-allowed disabled:bg-paper-subtle disabled:opacity-60",
            error ? "border-status-danger" : "border-line-strong",
            className,
          ].join(" ")}
          {...rest}
        />
      )}

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-1.5 text-sm font-medium text-status-danger"
        >
          {error}
        </p>
      ) : null}

      {helperText ? (
        <p id={helperId} className="mt-1.5 text-xs text-ink-secondary">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
