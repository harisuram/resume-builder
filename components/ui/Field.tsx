import {
  forwardRef,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

const CONTROL_BASE =
  "w-full rounded-lg border bg-[var(--color-surface)] px-3 py-2 text-[13.5px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)] transition duration-150 ease-out outline-none focus:ring-2 max-md:focus:shadow-[0_0_0_5px_var(--accent-glow-soft),0_6px_18px_-8px_var(--accent-glow)] disabled:cursor-not-allowed disabled:opacity-60";

const VALID_BORDER =
  "border-[var(--color-border)] focus:border-[var(--color-accent)] focus:ring-[var(--color-accent)]/15";

const INVALID_BORDER = "border-red-500 focus:border-red-500 focus:ring-red-500/20";

function controlClassName(className: string, invalid?: boolean) {
  return `${CONTROL_BASE} ${invalid ? INVALID_BORDER : VALID_BORDER} ${className}`;
}

function Label({ className = "", ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={`block text-[12px] font-medium tracking-wide text-[var(--color-ink-soft)] ${className}`}
      {...props}
    />
  );
}

type InvalidProp = { invalid?: boolean };

export function TextInput({
  className = "",
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & InvalidProp) {
  // Extensions such as temp-mail stamp data attributes and a background
  // image onto email inputs before hydrate. This only covers this node.
  return (
    <input
      className={controlClassName(className, invalid)}
      aria-invalid={invalid || undefined}
      {...props}
      suppressHydrationWarning
    />
  );
}

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & InvalidProp
>(function TextArea({ className = "", invalid, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={`${controlClassName(className, invalid)} resize-y`}
      aria-invalid={invalid || undefined}
      {...props}
      suppressHydrationWarning
    />
  );
});

export function Select({
  className = "",
  invalid,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & InvalidProp) {
  return (
    <select className={controlClassName(className, invalid)} aria-invalid={invalid || undefined} {...props}>
      {children}
    </select>
  );
}

export function FieldGroup({
  label,
  hint,
  error,
  warning,
  required,
  children,
  htmlFor,
  labelRight,
}: {
  label: string;
  hint?: string;
  /** Shown instead of the hint, styled as a validation error. Meant to be
   * paired with an onBlur-driven "touched" flag so it only appears once the
   * user has actually left the field. */
  error?: string;
  /** Shown instead of the hint (an error wins): something worth a second
   * look that doesn't block, like a start date in the future. */
  warning?: string;
  required?: boolean;
  children: ReactNode;
  htmlFor?: string;
  /** Sits on the right of the label row — used for compact controls like
   * the Present checkbox on a date field. */
  labelRight?: ReactNode;
}) {
  const errorId = htmlFor ? `${htmlFor}-error` : undefined;
  return (
    <div className="group/field min-w-0">
      <div className="mb-1.5 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
        <Label
          htmlFor={htmlFor}
          className="min-w-0 transition-colors duration-150 max-md:group-focus-within/field:text-[var(--color-accent)]"
        >
          {label}
        </Label>
        {required ? (
          <span className="text-[12px] text-red-600" aria-hidden="true">
            *
          </span>
        ) : null}
        {labelRight ? <div className="ml-auto shrink-0">{labelRight}</div> : null}
      </div>
      {children}
      {/* A line is always kept for the message. Errors appear on blur, and
          one that pushed the form down would move the button being clicked
          (Next, Add, a second field) out from under the pointer between
          press and release, so the click was lost. */}
      <div data-field-message="" className="mt-1 min-h-[1.5em] text-[11.5px] leading-[1.5]">
        {error ? (
          <p role="alert" id={errorId} className="text-red-600">
            {error}
          </p>
        ) : warning ? (
          <p role="status" className="text-amber-700 dark:text-amber-400">
            {warning}
          </p>
        ) : (
          hint && <p className="text-[var(--color-ink-faint)]">{hint}</p>
        )}
      </div>
    </div>
  );
}

export { PhoneField } from "./PhoneField";
