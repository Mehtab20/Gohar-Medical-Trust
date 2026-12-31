import { apiRequest } from "./http";

export type CmsStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type LeadStatus = "NEW" | "CONTACTED" | "CLOSED";
export type CampaignStatus = "PLANNED" | "ACTIVE" | "COMPLETED" | "CANCELLED";

export interface ApiCmsPage {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string;
  status: CmsStatus;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface ApiArticle extends ApiCmsPage {
  excerpt: string | null;
  category: string | null;
}

export interface ApiCampaign {
  id: string;
  name: string;
  channel: string;
  status: CampaignStatus;
  budget: string;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ApiLead {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  subject: string | null;
  message: string;
  source: string;
  status: LeadStatus;
  createdAt: string;
}

export interface MarketingOverview {
  pages: number;
  publishedPages: number;
  draftPages: number;
  articles: number;
  publishedArticles: number;
  campaigns: number;
  activeCampaigns: number;
  campaignBudget: string;
  leads: number;
  newLeads: number;
}

export const getMarketingOverview = () => apiRequest<MarketingOverview>("/marketing/overview");
export const listCmsPages = () => apiRequest<ApiCmsPage[]>("/marketing/pages");
export const createCmsPage = (input: { slug: string; title: string; summary?: string; body: string; seoTitle?: string; seoDescription?: string }) =>
  apiRequest<ApiCmsPage>("/marketing/pages", { method: "POST", body: JSON.stringify(input) });
export const updateCmsPage = (id: string, input: Partial<{ title: string; summary: string; body: string; status: CmsStatus; seoTitle: string; seoDescription: string }>) =>
  apiRequest<ApiCmsPage>(`/marketing/pages/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });

export const listArticles = () => apiRequest<ApiArticle[]>("/marketing/articles");
export const createArticle = (input: { slug: string; title: string; excerpt?: string; body: string; category?: string }) =>
  apiRequest<ApiArticle>("/marketing/articles", { method: "POST", body: JSON.stringify(input) });
export const updateArticle = (id: string, input: Partial<{ title: string; excerpt: string; body: string; status: CmsStatus; category: string }>) =>
  apiRequest<ApiArticle>(`/marketing/articles/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });

export const listCampaigns = () => apiRequest<ApiCampaign[]>("/marketing/campaigns");
export const createCampaign = (input: { name: string; channel: string; budget?: number; startDate?: string; endDate?: string; notes?: string }) =>
  apiRequest<ApiCampaign>("/marketing/campaigns", { method: "POST", body: JSON.stringify(input) });
export const updateCampaign = (id: string, input: Partial<{ status: CampaignStatus; budget: number; notes: string }>) =>
  apiRequest<ApiCampaign>(`/marketing/campaigns/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });

export const listLeads = () => apiRequest<ApiLead[]>("/marketing/leads");
export const updateLead = (id: string, status: LeadStatus) =>
  apiRequest<ApiLead>(`/marketing/leads/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) });

export type MediaKind = "IMAGE" | "VIDEO" | "DOCUMENT";

export interface ApiMediaAsset {
  id: string;
  title: string;
  kind: MediaKind;
  url: string;
  description: string | null;
  category: string | null;
  createdAt: string;
  updatedAt: string;
  uploadedBy: { id: string; fullName: string } | null;
}

export const listMedia = () => apiRequest<ApiMediaAsset[]>("/marketing/media");
export const createMedia = (input: { title: string; kind: MediaKind; url: string; description?: string; category?: string }) =>
  apiRequest<ApiMediaAsset>("/marketing/media", { method: "POST", body: JSON.stringify(input) });
export const updateMedia = (id: string, input: Partial<{ title: string; kind: MediaKind; url: string; description: string; category: string }>) =>
  apiRequest<ApiMediaAsset>(`/marketing/media/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
export const deleteMedia = (id: string) =>
  apiRequest<{ id: string; deleted: boolean }>(`/marketing/media/${encodeURIComponent(id)}`, { method: "DELETE" });
