import { apiRequest } from "./http";

export interface PublicSite {
  pages: {
    slug: string;
    title: string;
    summary: string | null;
    body: string;
    seoTitle: string | null;
    seoDescription: string | null;
    publishedAt: string | null;
  }[];
  articles: {
    slug: string;
    title: string;
    excerpt: string | null;
    body: string;
    category: string | null;
    publishedAt: string | null;
  }[];
  departments: { name: string; description: string | null; location: string | null; phone: string | null }[];
  doctors: { fullName: string; department: string | null }[];
}

export function getPublicSite(): Promise<PublicSite> {
  return apiRequest<PublicSite>("/public/site");
}

export function sendPublicContact(input: {
  name: string;
  phone: string;
  email?: string;
  subject?: string;
  message: string;
}): Promise<{ received: boolean; reference: string }> {
  return apiRequest("/public/contact", { method: "POST", body: JSON.stringify(input) });
}
