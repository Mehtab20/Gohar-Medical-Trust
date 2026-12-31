import type { ReactNode } from "react";
import { Loader2, ShieldAlert, WifiOff } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/api/http";

export function PermissionCard({ permission }: { permission: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <div className="rounded-full bg-muted p-3 text-muted-foreground">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-base font-semibold">You do not have access to this page</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Ask an administrator to give your role the <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{permission}</code> permission.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="space-y-3 py-2" role="status" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl border border-dashed p-3">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
      <span className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {label}
      </span>
    </div>
  );
}

export function ErrorBlock({
  error,
  onRetry,
  fallback,
}: {
  error: unknown;
  onRetry: () => void;
  fallback: string;
}) {
  return (
    <Card className="border-destructive/25 bg-destructive/[0.03]">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span role="alert" className="flex items-center gap-2.5 text-muted-foreground">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <WifiOff className="h-4 w-4" />
          </span>
          {getApiErrorMessage(error, fallback)}
        </span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}

export function EmptyBlock({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center py-12 text-center">
      {icon && <div className="rounded-2xl bg-muted p-4">{icon}</div>}
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
