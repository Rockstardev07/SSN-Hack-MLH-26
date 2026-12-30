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
    className: "border-stone bg-ivory text-ink",
    icon: Upload,
  },
  processing: {
    label: "Processing",
    className: "border-navy/25 bg-navy/10 text-navy",
    icon: Loader2,
    spin: true,
  },
  needs_review: {
    label: "Needs review",
    className: "border-amber/30 bg-amber/10 text-amber",
    icon: Clock,
  },
  reviewed: {
    label: "Reviewed",
    className: "border-navy/25 bg-champagne/20 text-navy",
    icon: CheckCircle2,
  },
  approved: {
    label: "Approved",
    className: "border-forest/30 bg-forest/10 text-forest",
    icon: CheckCircle2,
  },
  ready: {
    label: "Ready",
    className: "border-forest/30 bg-forest/10 text-forest",
    icon: CheckCircle2,
  },
  failed: {
    label: "Failed",
    className: "border-burgundy/30 bg-burgundy/10 text-burgundy",
    icon: XCircle,
  },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const cfg = STATUS_MAP[status] || {
    label: status.replace(/_/g, " "),
    className: "border-stone bg-ivory text-ink",
    icon: AlertTriangle,
  };
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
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
      ? "border-burgundy/30 bg-burgundy/10 text-burgundy"
      : classification === "Developing"
        ? "border-amber/30 bg-amber/10 text-amber"
        : "border-forest/30 bg-forest/10 text-forest";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", style)}>
      {classification}
    </span>
  );
}
