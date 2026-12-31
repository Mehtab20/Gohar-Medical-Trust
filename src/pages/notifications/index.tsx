import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/data/status-badge";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  Bell,
  CheckCheck,
  Send,
  Inbox,
  BellRing,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendNotification,
  type NotificationCategory,
} from "@/lib/api/notifications";
import { listUsers } from "@/lib/api/users";
import { cn } from "@/lib/utils";

const CATEGORIES: NotificationCategory[] = ["GENERAL", "SYSTEM", "APPOINTMENT", "BILLING", "INVENTORY", "HR", "MARKETING"];

export default function NotificationsPage() {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const canSend = canUse(identity, "notifications.send");
  const canListUsers = canUse(identity, "users.view");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [error, setError] = useState("");

  const [userId, setUserId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<NotificationCategory>("GENERAL");
  const [link, setLink] = useState("");

  const listQuery = useQuery({
    queryKey: ["notifications", "list", unreadOnly],
    queryFn: () => listNotifications(unreadOnly),
    retry: false,
  });
  const countQuery = useQuery({ queryKey: ["notifications", "unread-count"], queryFn: getUnreadCount, retry: false });
  const usersQuery = useQuery({
    queryKey: ["users", "for-notifications"],
    queryFn: () => listUsers({ pageSize: 100, isActive: true }),
    enabled: canSend && canListUsers,
    retry: false,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: async () => {
      await invalidate();
      setError("");
    },
    onError,
  });
  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: async (result) => {
      await invalidate();
      setError("");
      toast.success(result.updated > 0 ? `${result.updated} notification(s) marked as read` : "No unread notifications");
    },
    onError,
  });
  const send = useMutation({
    mutationFn: () =>
      sendNotification({
        userId,
        title: title.trim(),
        body: body.trim(),
        category,
        link: link.trim() || undefined,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notifications", "unread-count"] });
      setError("");
      setTitle("");
      setBody("");
      setLink("");
      toast.success("Notification sent");
    },
    onError,
  });

  const notifications = listQuery.data ?? [];
  const unread = countQuery.data?.count ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="Notifications"
        description={unread > 0 ? `${unread} unread notification(s)` : "You are up to date"}
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="inline-flex rounded-lg border bg-muted/50 p-0.5">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  !unreadOnly ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  unreadOnly ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Unread{unread > 0 ? ` (${unread})` : ""}
              </button>
            </div>
            <Button variant="outline" size="sm" className="h-9" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </Button>
          </div>
        }
      />

      {error && (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.04] px-3.5 py-2.5 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Inbox className="h-4 w-4 text-primary" /> My notifications
              </CardTitle>
            </CardHeader>
            <CardContent>
              {listQuery.isLoading ? (
                <LoadingBlock />
              ) : listQuery.isError ? (
                <ErrorBlock error={listQuery.error} onRetry={() => listQuery.refetch()} fallback="Could not load notifications." />
              ) : notifications.length === 0 ? (
                <EmptyBlock
                  icon={unreadOnly ? <BellRing className="h-7 w-7 text-muted-foreground/60" /> : <Bell className="h-7 w-7 text-muted-foreground/60" />}
                  title={unreadOnly ? "No unread notifications" : "No notifications yet"}
                  description="Messages sent to your account appear here."
                />
              ) : (
                <div className="space-y-3">
                  {notifications.map((item) => (
                    <article
                      key={item.id}
                      className={cn(
                        "rounded-xl border p-4 text-sm transition-colors",
                        item.isRead ? "bg-card" : "border-primary/30 bg-primary/[0.035]",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                              item.isRead ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
                            )}
                          >
                            <Bell className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold leading-snug">{item.title}</p>
                            <p className="mt-1 whitespace-pre-wrap leading-relaxed text-muted-foreground">{item.body}</p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge status={item.category.toLowerCase()} />
                          {!item.isRead && (
                            <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                              New
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                        <div className="flex flex-wrap gap-2">
                          {item.link && (
                            <Button asChild size="sm" variant="outline">
                              <Link to={item.link}>Open <ArrowRight className="h-3.5 w-3.5" /></Link>
                            </Button>
                          )}
                          {!item.isRead && (
                            <Button size="sm" variant="ghost" disabled={markRead.isPending} onClick={() => markRead.mutate(item.id)}>
                              Mark read
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {canSend && (
          <div>
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Send className="h-4 w-4 text-primary" /> Send a notification
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!canListUsers ? (
                  <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
                    You need <code className="rounded bg-muted px-1.5 py-0.5 text-xs">users.view</code> to choose a recipient.
                  </div>
                ) : (
                  <form
                    className="space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      send.mutate();
                    }}
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="notif-recipient" className="text-xs">Recipient *</Label>
                      <NativeSelect id="notif-recipient" required value={userId} onChange={(e) => setUserId(e.target.value)}>
                        <option value="">Select a person</option>
                        {(usersQuery.data?.items ?? []).filter((u) => u.isActive).map((u) => (
                          <option key={u.id} value={u.id}>{u.fullName} ({u.email})</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="notif-category" className="text-xs">Category</Label>
                      <NativeSelect id="notif-category" value={category} onChange={(e) => setCategory(e.target.value as NotificationCategory)}>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="notif-title" className="text-xs">Title *</Label>
                      <Input id="notif-title" required placeholder="Short title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="notif-body" className="text-xs">Message *</Label>
                      <Textarea id="notif-body" required rows={4} placeholder="Write the message" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="notif-link" className="text-xs">Link <span className="font-normal text-muted-foreground">(optional)</span></Label>
                      <Input id="notif-link" placeholder="/inventory" value={link} onChange={(e) => setLink(e.target.value)} />
                    </div>
                    <Button type="submit" className="w-full" disabled={!userId || title.trim().length < 2 || body.trim().length < 2 || send.isPending}>
                      <Send className="h-4 w-4" /> {send.isPending ? "Sending…" : "Send notification"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </PageContainer>
  );
}
