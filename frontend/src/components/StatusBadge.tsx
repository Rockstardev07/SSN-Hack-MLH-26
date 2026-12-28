import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { cn } from "../lib/utils";

const STATUS_MAP: Record<string, { label: string; className: string; icon: any; spin?: boolean }> = {
  uploaded: {
    label: "Uploaded",
    className: "border-slate-200 bg-slate-100 text-slate-700",
    icon: Upload,
  },
  processing: {
    label: "Processing",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
    icon: Loader2,
    spin: true,
  },
  needs_review: {
    label: "Needs Review",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    icon: Clock,
  },
  reviewed: {
    label: "Reviewed",
    className: "border-sky-200 bg-sky-50 text-sky-700",
    icon: CheckCircle2,
  },
  approved: {
    label: "Approved",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  ready: {
    label: "Ready",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  failed: {
    label: "Failed",
    className: "border-rose-200 bg-rose-50 text-rose-700",
    icon: XCircle,
  },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const cfg = STATUS_MAP[status] || {
    label: status.replace(/_/g, " "),
    className: "border-slate-200 bg-slate-100 text-slate-700",
    icon: AlertTriangle,
  };
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold capitalize",
        cfg.className,
        className
      )}
    >
      <Icon className={cn("h-3 w-3", cfg.spin && "animate-spin")} />
      {cfg.label}
    </span>
  );
}

export function TopicBadge({ classification }: { classification: "Weak" | "Developing" | "Strong" }) {
  const style =
    classification === "Weak"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : classification === "Developing"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-emerald-200 bg-emerald-50 text-emerald-700";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", style)}>
      {classification}
    </span>
  );
}
