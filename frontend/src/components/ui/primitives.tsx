import React, { useEffect, useState } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, CheckCircle2, ChevronDown, Loader2, X } from "lucide-react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "relative overflow-hidden inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-all duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-2 focus-visible:ring-offset-ivory disabled:pointer-events-none disabled:opacity-45 active:scale-[0.97]",
  {
    variants: {
      variant: {
        default:
          "bg-navy text-ivory border border-champagne/45 shadow-[inset_0_1px_0_rgba(201,169,97,0.35),0_2px_6px_rgba(15,31,56,0.22)] hover:bg-[#162C4E] hover:shadow-[inset_0_1px_0_rgba(201,169,97,0.5),0_4px_12px_rgba(15,31,56,0.26)]",
        secondary:
          "border border-stone bg-paper text-ink shadow-card hover:border-navy/40 hover:bg-ivory",
        outline:
          "border border-stone bg-paper text-ink shadow-card hover:border-navy/40 hover:bg-ivory",
        ghost: "text-ink/75 hover:bg-stone/40 hover:text-navy",
        destructive:
          "bg-burgundy text-paper border border-burgundy shadow-sm hover:bg-[#732432]",
        success:
          "bg-forest text-paper border border-forest shadow-sm hover:bg-[#255740]",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs rounded-md",
        lg: "h-10 px-5 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  loading,
  children,
  disabled,
  onClick,
  ...props
}: ButtonProps) {
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setRipple({
      x: e.clientX ? e.clientX - rect.left : rect.width / 2,
      y: e.clientY ? e.clientY - rect.top : rect.height / 2,
      key: Date.now(),
    });
    onClick?.(e);
  };

  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      onClick={handleClick}
      {...props}
    >
      {ripple && (
        <span
          key={ripple.key}
          onAnimationEnd={() => setRipple(null)}
          style={{ left: ripple.x - 16, top: ripple.y - 16 }}
          className="animate-btn-ripple pointer-events-none absolute h-8 w-8 rounded-full bg-champagne/35"
        />
      )}
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-stone bg-paper shadow-card",
        className
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-9 w-full rounded-lg border border-stone bg-paper px-3 py-1.5 text-sm text-ink placeholder:text-ink/40 transition-colors focus:border-navy focus:outline-none focus:ring-2 focus:ring-champagne/35 disabled:bg-ivory disabled:text-ink/50",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-lg border border-stone bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink/40 transition-colors focus:border-navy focus:outline-none focus:ring-2 focus:ring-champagne/35 disabled:bg-ivory disabled:text-ink/50",
        className
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("text-xs font-semibold tracking-wide text-ink/70", className)}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-lg border border-stone bg-paper px-3 py-1.5 text-sm text-ink transition-colors focus:border-navy focus:outline-none focus:ring-2 focus:ring-champagne/35 disabled:bg-ivory disabled:text-ink/50",
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "success" | "warning" | "error" | "info";
  className?: string;
  children: React.ReactNode;
}) {
  const styles =
    tone === "success"
      ? "bg-forest/10 text-forest ring-forest/25"
      : tone === "warning"
        ? "bg-amber/10 text-amber ring-amber/25"
        : tone === "error"
          ? "bg-burgundy/10 text-burgundy ring-burgundy/25"
          : tone === "info"
            ? "bg-navy/10 text-navy ring-navy/20"
            : "bg-ivory text-ink/80 ring-stone";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        styles,
        className
      )}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone/80 pb-4">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-ink/70">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-stone/60", className)} />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone bg-paper/70 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-champagne/40 bg-champagne/15 text-navy">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="font-display text-base font-semibold text-navy">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink/65">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function AlertBanner({
  tone = "error",
  message,
  onClose,
}: {
  tone?: "error" | "success" | "info";
  message: string;
  onClose?: () => void;
}) {
  const styles =
    tone === "success"
      ? "border-forest/30 bg-forest/10 text-forest"
      : tone === "info"
        ? "border-champagne/50 bg-champagne/15 text-navy"
        : "border-burgundy/30 bg-burgundy/10 text-burgundy";
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm", styles)}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="rounded p-0.5 opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Toast({
  message,
  tone = "success",
  onClose,
}: {
  message: string;
  tone?: "success" | "error" | "info";
  onClose?: () => void;
}) {
  useEffect(() => {
    if (!onClose) return;
    const t = setTimeout(onClose, 3200);
    return () => clearTimeout(t);
  }, [message, onClose]);

  return (
    <div className="animate-toast-in fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-champagne/60 bg-navy px-4 py-2.5 text-xs font-medium text-ivory shadow-float">
      {tone === "success" && <CheckCircle2 className="h-4 w-4 text-champagne" />}
      {tone === "error" && <AlertCircle className="h-4 w-4 text-rose-300" />}
      <span>{message}</span>
    </div>
  );
}

export function ScoreRing({
  percentage,
  size = 64,
  strokeWidth = 6,
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  const offset = filled ? circumference * (1 - clamped / 100) : circumference;
  const strokeColor =
    clamped >= 80 ? "#2F6B4F" : clamped >= 60 ? "#8A5A0B" : "#8B2E3F";

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#DDD6C8"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      <span className="absolute text-xs font-bold text-navy">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
}

export function AnimatedProgressBar({
  percentage,
  tone,
  className,
}: {
  percentage: number;
  tone?: "forest" | "amber" | "burgundy" | "navy";
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  const barTone =
    tone === "forest"
      ? "bg-forest"
      : tone === "amber"
        ? "bg-amber"
        : tone === "burgundy"
          ? "bg-burgundy"
          : tone === "navy"
            ? "bg-navy"
            : clamped >= 80
              ? "bg-forest"
              : clamped >= 60
                ? "bg-amber"
                : "bg-burgundy";

  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-stone/60", className)}>
      <div
        style={{ width: filled ? `${clamped}%` : "0%" }}
        className={cn("h-full rounded-full transition-[width] duration-300 ease-out", barTone)}
      />
    </div>
  );
}

export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="AI Tutor is typing">
      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-navy/60" />
      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-navy/60" />
      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-navy/60" />
    </span>
  );
}

export function Accordion({
  title,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-stone bg-paper">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ivory/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-navy">{title}</div>
          {subtitle && <div className="mt-0.5 text-xs text-ink/65">{subtitle}</div>}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-ink/60 transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div className="border-t border-stone/70 px-4 py-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "default",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "default" | "success" | "destructive";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-stone bg-paper p-6 shadow-paper">
        <h3 className="font-display text-lg font-semibold text-navy">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink/75">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <Button variant="outline" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
