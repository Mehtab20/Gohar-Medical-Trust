import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/data/stat-card";
import { StatusBadge } from "@/components/data/status-badge";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { FileText, Newspaper, Megaphone, Inbox, Eye, Send, Images, Trash2, ExternalLink } from "lucide-react";
import {
  createArticle,
  createCampaign,
  createCmsPage,
  createMedia,
  deleteMedia,
  getMarketingOverview,
  listArticles,
  listCampaigns,
  listCmsPages,
  listLeads,
  listMedia,
  updateArticle,
  updateCampaign,
  updateCmsPage,
  updateLead,
  type CmsStatus,
  type LeadStatus,
  type MediaKind,
} from "@/lib/api/marketing";

type Tab = "pages" | "articles" | "campaigns" | "media" | "leads";

export default function MarketingPage() {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const canView = canUse(identity, "marketing.view");
  const canManage = canUse(identity, "marketing.manage");
  const canPublish = canUse(identity, "marketing.publish");
  const canLeads = canUse(identity, "marketing.leads");
  const [tab, setTab] = useState<Tab>("pages");
  const [error, setError] = useState("");

  const [pageSlug, setPageSlug] = useState("");
  const [pageTitle, setPageTitle] = useState("");
  const [pageSummary, setPageSummary] = useState("");
  const [pageBody, setPageBody] = useState("");
  const [pageSeoTitle, setPageSeoTitle] = useState("");
  const [pageSeoDescription, setPageSeoDescription] = useState("");

  const [artSlug, setArtSlug] = useState("");
  const [artTitle, setArtTitle] = useState("");
  const [artExcerpt, setArtExcerpt] = useState("");
  const [artBody, setArtBody] = useState("");
  const [artCategory, setArtCategory] = useState("");

  const [campName, setCampName] = useState("");
  const [campChannel, setCampChannel] = useState("Facebook");
  const [campBudget, setCampBudget] = useState(0);
  const [campStart, setCampStart] = useState("");
  const [campEnd, setCampEnd] = useState("");

  const [mediaTitle, setMediaTitle] = useState("");
  const [mediaKind, setMediaKind] = useState<MediaKind>("IMAGE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaDesc, setMediaDesc] = useState("");
  const [mediaCat, setMediaCat] = useState("");

  const overviewQuery = useQuery({ queryKey: ["marketing", "overview"], queryFn: getMarketingOverview, enabled: canView, retry: false });
  const pagesQuery = useQuery({ queryKey: ["marketing", "pages"], queryFn: listCmsPages, enabled: canView && tab === "pages", retry: false });
  const articlesQuery = useQuery({ queryKey: ["marketing", "articles"], queryFn: listArticles, enabled: canView && tab === "articles", retry: false });
  const campaignsQuery = useQuery({ queryKey: ["marketing", "campaigns"], queryFn: listCampaigns, enabled: canView && tab === "campaigns", retry: false });
  const mediaQuery = useQuery({ queryKey: ["marketing", "media"], queryFn: listMedia, enabled: canView && tab === "media", retry: false });
  const leadsQuery = useQuery({ queryKey: ["marketing", "leads"], queryFn: listLeads, enabled: canView && tab === "leads" && canLeads, retry: false });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["marketing"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };
  const pageCreate = useMutation({
    mutationFn: () => createCmsPage({ slug: pageSlug.trim(), title: pageTitle.trim(), summary: pageSummary.trim() || undefined, body: pageBody.trim(), seoTitle: pageSeoTitle.trim() || undefined, seoDescription: pageSeoDescription.trim() || undefined }),
    onSuccess: async () => { await invalidate(); setError(""); setPageSlug(""); setPageTitle(""); setPageSummary(""); setPageBody(""); setPageSeoTitle(""); setPageSeoDescription(""); toast.success("Page draft created"); },
    onError,
  });
  const pageStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CmsStatus }) => updateCmsPage(id, { status }),
    onSuccess: async () => { await invalidate(); setError(""); toast.success("Page status updated"); },
    onError,
  });
  const articleCreate = useMutation({
    mutationFn: () => createArticle({ slug: artSlug.trim(), title: artTitle.trim(), excerpt: artExcerpt.trim() || undefined, body: artBody.trim(), category: artCategory.trim() || undefined }),
    onSuccess: async () => { await invalidate(); setError(""); setArtSlug(""); setArtTitle(""); setArtExcerpt(""); setArtBody(""); setArtCategory(""); toast.success("Article draft created"); },
    onError,
  });
  const articleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CmsStatus }) => updateArticle(id, { status }),
    onSuccess: async () => { await invalidate(); setError(""); toast.success("Article status updated"); },
    onError,
  });
  const campaignCreate = useMutation({
    mutationFn: () => createCampaign({ name: campName.trim(), channel: campChannel.trim(), budget: campBudget, startDate: campStart ? new Date(`${campStart}T00:00:00.000Z`).toISOString() : undefined, endDate: campEnd ? new Date(`${campEnd}T00:00:00.000Z`).toISOString() : undefined }),
    onSuccess: async () => { await invalidate(); setError(""); setCampName(""); setCampBudget(0); setCampStart(""); setCampEnd(""); toast.success("Campaign created"); },
    onError,
  });
  const campaignStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "PLANNED" | "ACTIVE" | "COMPLETED" | "CANCELLED" }) => updateCampaign(id, { status }),
    onSuccess: async () => { await invalidate(); setError(""); toast.success("Campaign updated"); },
    onError,
  });
  const mediaCreate = useMutation({
    mutationFn: () => createMedia({ title: mediaTitle.trim(), kind: mediaKind, url: mediaUrl.trim(), description: mediaDesc.trim() || undefined, category: mediaCat.trim() || undefined }),
    onSuccess: async () => { await invalidate(); setError(""); setMediaTitle(""); setMediaUrl(""); setMediaDesc(""); setMediaCat(""); toast.success("Media asset added"); },
    onError,
  });
  const mediaDelete = useMutation({
    mutationFn: (id: string) => deleteMedia(id),
    onSuccess: async () => { await invalidate(); setError(""); toast.success("Media asset removed"); },
    onError,
  });
  const leadStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) => updateLead(id, status),
    onSuccess: async () => { await invalidate(); setError(""); toast.success("Lead updated"); },
    onError,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Marketing" description="Website content, campaigns and leads" />
        <PermissionCard permission="marketing.view" />
      </PageContainer>
    );
  }

  const overview = overviewQuery.data;

  return (
    <PageContainer>
      <PageHeader title="Marketing" description="Website content, campaigns and leads" />
      {overviewQuery.isError && <ErrorBlock error={overviewQuery.error} onRetry={() => overviewQuery.refetch()} fallback="Could not load marketing counters." />}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Published pages" value={overview ? overview.publishedPages : "…"} hint={overview ? `${overview.draftPages} drafts · ${overview.pages} total` : undefined} icon={<FileText className="h-4 w-4" />} tone="bg-blue-50 text-blue-600" />
        <StatCard label="Published articles" value={overview ? overview.publishedArticles : "…"} hint={overview ? `${overview.articles} total` : undefined} icon={<Newspaper className="h-4 w-4" />} tone="bg-indigo-50 text-indigo-600" />
        <StatCard label="Campaigns" value={overview ? overview.campaigns : "…"} hint={overview ? `${overview.activeCampaigns} active · PKR ${overview.campaignBudget}` : undefined} icon={<Megaphone className="h-4 w-4" />} tone="bg-emerald-50 text-emerald-600" />
        <StatCard label="New leads" value={overview ? overview.newLeads : "…"} hint={overview ? `${overview.leads} total inquiries` : undefined} icon={<Inbox className="h-4 w-4" />} tone="bg-amber-50 text-amber-600" />
      </div>

      <div className="mb-5 inline-flex flex-wrap gap-1 rounded-xl border bg-card p-1 shadow-card">
        {(["pages", "articles", "campaigns", "media", "leads"] as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-colors ${tab === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            {key}
          </button>
        ))}
      </div>
      {error && <p className="mb-4 rounded-lg border border-destructive/25 bg-destructive/[0.04] px-3.5 py-2.5 text-sm text-destructive" role="alert">{error}</p>}

      {tab === "pages" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Website pages</CardTitle></CardHeader>
            <CardContent>
              {pagesQuery.isLoading ? <LoadingBlock /> : pagesQuery.isError ? (
                <ErrorBlock error={pagesQuery.error} onRetry={() => pagesQuery.refetch()} fallback="Could not load pages." />
              ) : (pagesQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No pages yet.</p>
              ) : (
                <div className="space-y-3">
                  {(pagesQuery.data ?? []).map((page) => (
                    <div key={page.id} className="rounded-xl border bg-card p-4 text-sm shadow-card transition-shadow hover:shadow-card-hover">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{page.title}</span>
                        <StatusBadge status={page.status.toLowerCase()} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">/{page.slug} · SEO: {page.seoTitle ?? "—"}</p>
                      {page.summary && <p className="mt-1 text-xs text-muted-foreground">{page.summary}</p>}
                      {canManage && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {canPublish && page.status !== "PUBLISHED" && (
                            <Button size="sm" variant="outline" disabled={pageStatus.isPending} onClick={() => pageStatus.mutate({ id: page.id, status: "PUBLISHED" })}><Send className="mr-1 h-3 w-3" /> Publish</Button>
                          )}
                          {page.status === "PUBLISHED" && (
                            <Button size="sm" variant="outline" disabled={pageStatus.isPending} onClick={() => pageStatus.mutate({ id: page.id, status: "DRAFT" })}><Eye className="mr-1 h-3 w-3" /> Unpublish</Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">New page draft</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!canManage ? <p className="text-sm text-muted-foreground">You need `marketing.manage` to add pages.</p> : (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); pageCreate.mutate(); }}>
                  <input required placeholder="Slug (e.g. about-us) *" value={pageSlug} onChange={(e) => setPageSlug(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input required placeholder="Title *" value={pageTitle} onChange={(e) => setPageTitle(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="Short summary" value={pageSummary} onChange={(e) => setPageSummary(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <textarea required rows={5} placeholder="Page body *" value={pageBody} onChange={(e) => setPageBody(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="SEO title" value={pageSeoTitle} onChange={(e) => setPageSeoTitle(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="SEO description" value={pageSeoDescription} onChange={(e) => setPageSeoDescription(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <Button size="sm" type="submit" disabled={!pageSlug || pageTitle.trim().length < 2 || pageBody.trim().length < 2 || pageCreate.isPending}>{pageCreate.isPending ? "Saving…" : "Save draft"}</Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "articles" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">News and health articles</CardTitle></CardHeader>
            <CardContent>
              {articlesQuery.isLoading ? <LoadingBlock /> : articlesQuery.isError ? (
                <ErrorBlock error={articlesQuery.error} onRetry={() => articlesQuery.refetch()} fallback="Could not load articles." />
              ) : (articlesQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No articles yet.</p>
              ) : (
                <div className="space-y-3">
                  {(articlesQuery.data ?? []).map((article) => (
                    <div key={article.id} className="rounded-xl border bg-card p-4 text-sm shadow-card transition-shadow hover:shadow-card-hover">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{article.title}</span>
                        <StatusBadge status={article.status.toLowerCase()} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">/{article.slug} · {article.category ?? "General"}</p>
                      {canManage && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {canPublish && article.status !== "PUBLISHED" && (
                            <Button size="sm" variant="outline" disabled={articleStatus.isPending} onClick={() => articleStatus.mutate({ id: article.id, status: "PUBLISHED" })}>Publish</Button>
                          )}
                          {article.status === "PUBLISHED" && (
                            <Button size="sm" variant="outline" disabled={articleStatus.isPending} onClick={() => articleStatus.mutate({ id: article.id, status: "DRAFT" })}>Unpublish</Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">New article draft</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!canManage ? <p className="text-sm text-muted-foreground">You need `marketing.manage` to add articles.</p> : (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); articleCreate.mutate(); }}>
                  <input required placeholder="Slug (e.g. winter-health-tips) *" value={artSlug} onChange={(e) => setArtSlug(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input required placeholder="Title *" value={artTitle} onChange={(e) => setArtTitle(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="Category" value={artCategory} onChange={(e) => setArtCategory(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="Excerpt" value={artExcerpt} onChange={(e) => setArtExcerpt(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <textarea required rows={5} placeholder="Article body *" value={artBody} onChange={(e) => setArtBody(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <Button size="sm" type="submit" disabled={!artSlug || artTitle.trim().length < 2 || artBody.trim().length < 2 || articleCreate.isPending}>{articleCreate.isPending ? "Saving…" : "Save draft"}</Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "campaigns" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Campaigns</CardTitle></CardHeader>
            <CardContent>
              {campaignsQuery.isLoading ? <LoadingBlock /> : campaignsQuery.isError ? (
                <ErrorBlock error={campaignsQuery.error} onRetry={() => campaignsQuery.refetch()} fallback="Could not load campaigns." />
              ) : (campaignsQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No campaigns yet.</p>
              ) : (
                <div className="space-y-3">
                  {(campaignsQuery.data ?? []).map((campaign) => (
                    <div key={campaign.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{campaign.name}</span>
                        <StatusBadge status={campaign.status.toLowerCase()} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{campaign.channel} · Budget PKR {campaign.budget} · {campaign.startDate ? formatDate(campaign.startDate) : "No start"} – {campaign.endDate ? formatDate(campaign.endDate) : "Open"}</p>
                      {canManage && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {campaign.status === "PLANNED" && <Button size="sm" variant="outline" disabled={campaignStatus.isPending} onClick={() => campaignStatus.mutate({ id: campaign.id, status: "ACTIVE" })}>Activate</Button>}
                          {campaign.status === "ACTIVE" && <Button size="sm" variant="outline" disabled={campaignStatus.isPending} onClick={() => campaignStatus.mutate({ id: campaign.id, status: "COMPLETED" })}>Complete</Button>}
                          {campaign.status !== "CANCELLED" && campaign.status !== "COMPLETED" && <Button size="sm" variant="ghost" className="text-destructive" disabled={campaignStatus.isPending} onClick={() => campaignStatus.mutate({ id: campaign.id, status: "CANCELLED" })}>Cancel</Button>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">New campaign</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!canManage ? <p className="text-sm text-muted-foreground">You need `marketing.manage` to add campaigns.</p> : (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); campaignCreate.mutate(); }}>
                  <input required placeholder="Campaign name *" value={campName} onChange={(e) => setCampName(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <select value={campChannel} onChange={(e) => setCampChannel(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                    <option>Facebook</option><option>Instagram</option><option>Google Ads</option><option>WhatsApp</option><option>Radio</option><option>Print</option><option>Community</option>
                  </select>
                  <input type="number" min={0} placeholder="Budget (PKR)" value={campBudget} onChange={(e) => setCampBudget(Math.max(0, Number(e.target.value) || 0))} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={campStart} onChange={(e) => setCampStart(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                    <input type="date" value={campEnd} onChange={(e) => setCampEnd(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  </div>
                  <Button size="sm" type="submit" disabled={campName.trim().length < 2 || campaignCreate.isPending}>{campaignCreate.isPending ? "Saving…" : "Create campaign"}</Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "media" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Media library</CardTitle></CardHeader>
            <CardContent>
              {mediaQuery.isLoading ? <LoadingBlock /> : mediaQuery.isError ? (
                <ErrorBlock error={mediaQuery.error} onRetry={() => mediaQuery.refetch()} fallback="Could not load media." />
              ) : (mediaQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No media assets yet. Add a link to a photo, video or document.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(mediaQuery.data ?? []).map((asset) => (
                    <div key={asset.id} className="overflow-hidden rounded-lg border text-sm">
                      {asset.kind === "IMAGE" && (
                        <img src={asset.url} alt={asset.title} className="h-32 w-full bg-muted object-cover" loading="lazy" />
                      )}
                      <div className="space-y-1 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">{asset.title}</span>
                          <StatusBadge status={asset.kind.toLowerCase()} />
                        </div>
                        <p className="text-xs text-muted-foreground">{asset.category ?? "Uncategorised"} · {asset.uploadedBy?.fullName ?? "Unknown"} · {formatDate(asset.createdAt)}</p>
                        {asset.description && <p className="text-xs text-muted-foreground">{asset.description}</p>}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button asChild size="sm" variant="outline">
                            <a href={asset.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1 h-3 w-3" /> Open</a>
                          </Button>
                          {canManage && (
                            <Button size="sm" variant="ghost" className="text-destructive" disabled={mediaDelete.isPending} onClick={() => mediaDelete.mutate(asset.id)}>
                              <Trash2 className="mr-1 h-3 w-3" /> Remove
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Add media asset</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!canManage ? <p className="text-sm text-muted-foreground">You need `marketing.manage` to add media.</p> : (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); mediaCreate.mutate(); }}>
                  <input required placeholder="Title *" maxLength={160} value={mediaTitle} onChange={(e) => setMediaTitle(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <select value={mediaKind} onChange={(e) => setMediaKind(e.target.value as MediaKind)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                    <option value="IMAGE">Image</option><option value="VIDEO">Video</option><option value="DOCUMENT">Document</option>
                  </select>
                  <input required type="url" placeholder="https://... (media link) *" maxLength={2000} value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="Category (e.g. Events, Doctors)" maxLength={80} value={mediaCat} onChange={(e) => setMediaCat(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <textarea rows={3} placeholder="Description" maxLength={500} value={mediaDesc} onChange={(e) => setMediaDesc(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <Button size="sm" type="submit" disabled={mediaTitle.trim().length < 2 || !/^https?:\/\//i.test(mediaUrl.trim()) || mediaCreate.isPending}>
                    <Images className="mr-1 h-3 w-3" /> {mediaCreate.isPending ? "Saving…" : "Add to library"}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "leads" && (
        <Card>
          <CardHeader><CardTitle className="text-base">Website leads and inquiries</CardTitle></CardHeader>
          <CardContent>
            {!canLeads ? <p className="text-sm text-muted-foreground">You need `marketing.leads` to work with leads.</p> : leadsQuery.isLoading ? <LoadingBlock /> : leadsQuery.isError ? (
              <ErrorBlock error={leadsQuery.error} onRetry={() => leadsQuery.refetch()} fallback="Could not load leads." />
            ) : (leadsQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No inquiries yet.</p>
            ) : (
              <div className="space-y-3">
                {(leadsQuery.data ?? []).map((lead) => (
                  <div key={lead.id} className="rounded-xl border bg-card p-4 text-sm shadow-card transition-shadow hover:shadow-card-hover">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{lead.name} · {lead.phone}</span>
                      <StatusBadge status={lead.status.toLowerCase()} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{lead.email ?? "No email"} · {lead.subject ?? "General"} · {lead.source} · {formatDate(lead.createdAt)}</p>
                    <p className="mt-2 whitespace-pre-wrap">{lead.message}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(["NEW", "CONTACTED", "CLOSED"] as LeadStatus[]).map((status) => (
                        <Button key={status} size="sm" variant={lead.status === status ? "default" : "outline"} disabled={leadStatus.isPending || lead.status === status} onClick={() => leadStatus.mutate({ id: lead.id, status })}>
                          {status.charAt(0) + status.slice(1).toLowerCase()}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
