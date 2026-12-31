-- CreateEnum
CREATE TYPE "cms_status" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "lead_status" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "campaign_status" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "cms_pages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "body" TEXT NOT NULL,
    "status" "cms_status" NOT NULL DEFAULT 'DRAFT',
    "seo_title" TEXT,
    "seo_description" TEXT,
    "published_at" TIMESTAMPTZ(6),
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cms_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "news_articles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "body" TEXT NOT NULL,
    "category" TEXT,
    "status" "cms_status" NOT NULL DEFAULT 'DRAFT',
    "seo_title" TEXT,
    "seo_description" TEXT,
    "published_at" TIMESTAMPTZ(6),
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" "campaign_status" NOT NULL DEFAULT 'PLANNED',
    "budget" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "start_date" TIMESTAMPTZ(6),
    "end_date" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "subject" TEXT,
    "message" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'website',
    "status" "lead_status" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cms_pages_slug_key" ON "cms_pages"("slug");

-- CreateIndex
CREATE INDEX "cms_pages_status_idx" ON "cms_pages"("status");

-- CreateIndex
CREATE UNIQUE INDEX "news_articles_slug_key" ON "news_articles"("slug");

-- CreateIndex
CREATE INDEX "news_articles_status_published_at_idx" ON "news_articles"("status", "published_at");

-- CreateIndex
CREATE INDEX "campaigns_status_idx" ON "campaigns"("status");

-- CreateIndex
CREATE INDEX "leads_status_created_at_idx" ON "leads"("status", "created_at");


ALTER TABLE cms_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms_pages FORCE ROW LEVEL SECURITY;
ALTER TABLE news_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_articles FORCE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;

-- Public website reads only published content. Marketing staff can read all.
CREATE POLICY cms_pages_select ON cms_pages
  FOR SELECT USING (status = 'PUBLISHED' OR app_has_permission('marketing.view'));
CREATE POLICY cms_pages_insert ON cms_pages
  FOR INSERT WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY cms_pages_update ON cms_pages
  FOR UPDATE USING (app_has_permission('marketing.manage'))
  WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY cms_pages_delete ON cms_pages
  FOR DELETE USING (app_has_permission('marketing.manage'));

CREATE POLICY news_articles_select ON news_articles
  FOR SELECT USING (status = 'PUBLISHED' OR app_has_permission('marketing.view'));
CREATE POLICY news_articles_insert ON news_articles
  FOR INSERT WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY news_articles_update ON news_articles
  FOR UPDATE USING (app_has_permission('marketing.manage'))
  WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY news_articles_delete ON news_articles
  FOR DELETE USING (app_has_permission('marketing.manage'));

CREATE POLICY campaigns_select ON campaigns
  FOR SELECT USING (app_has_permission('marketing.view'));
CREATE POLICY campaigns_insert ON campaigns
  FOR INSERT WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY campaigns_update ON campaigns
  FOR UPDATE USING (app_has_permission('marketing.manage'))
  WITH CHECK (app_has_permission('marketing.manage'));

-- Anyone can send an inquiry from the public website. New leads always start
-- as NEW and can only arrive from public sources.
CREATE POLICY leads_insert_public ON leads
  FOR INSERT WITH CHECK (status = 'NEW' AND source IN ('website', 'phone', 'walk_in'));
CREATE POLICY leads_select ON leads
  FOR SELECT USING (app_has_permission('marketing.leads') OR app_has_permission('marketing.view'));
CREATE POLICY leads_update ON leads
  FOR UPDATE USING (app_has_permission('marketing.leads'))
  WITH CHECK (app_has_permission('marketing.leads'));

GRANT SELECT, INSERT, UPDATE, DELETE ON cms_pages, news_articles, campaigns, leads TO gmt_app;
