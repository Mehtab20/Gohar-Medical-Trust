import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: ReactNode;
  tone?: string;
  hint?: string;
}

export function StatCard({ label, value, icon, tone, hint }: StatCardProps) {
  return (
    <div className="group rounded-2xl border bg-card p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        {icon && (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
              tone ?? "bg-primary/10 text-primary",
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>
      <p className="mt-2 truncate text-[1.75rem] font-bold leading-none tracking-tight tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-2 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
