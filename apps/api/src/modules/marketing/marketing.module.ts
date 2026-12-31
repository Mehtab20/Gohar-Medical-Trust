import { randomUUID } from "crypto";
import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CampaignStatus, CmsStatus, LeadStatus, MediaKind, Prisma } from "@prisma/client";
import { IsEmail, IsEnum, IsNumber, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { PublicRateLimitGuard, RateLimit } from "../../common/public-rate-limit.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, money, parseDateTime, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class PublicContactDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @MinLength(5) @MaxLength(30) @Matches(/^[0-9+\-\s()]+$/, { message: "phone may contain digits, spaces and + - ( ) only" }) phone!: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(160) subject?: string;
  @IsString() @MinLength(5) @MaxLength(2000) message!: string;
}

export class CreatePageDto {
  @IsString() @Matches(SLUG, { message: "slug must be lowercase words joined by hyphens" }) slug!: string;
  @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @IsOptional() @IsString() @MaxLength(400) summary?: string;
  @IsString() @MinLength(2) @MaxLength(20000) body!: string;
  @IsOptional() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(400) seoDescription?: string;
}

export class UpdatePageDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MaxLength(400) summary?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(20000) body?: string;
  @IsOptional() @IsEnum(CmsStatus) status?: CmsStatus;
  @IsOptional() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(400) seoDescription?: string;
}

export class CreateArticleDto {
  @IsString() @Matches(SLUG) slug!: string;
  @IsString() @MinLength(2) @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(500) excerpt?: string;
  @IsString() @MinLength(2) @MaxLength(20000) body!: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(400) seoDescription?: string;
}

export class UpdateArticleDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(500) excerpt?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(20000) body?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsEnum(CmsStatus) status?: CmsStatus;
  @IsOptional() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(400) seoDescription?: string;
}

export class CreateCampaignDto {
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsString() @MinLength(2) @MaxLength(80) channel!: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) budget?: number;
  @IsOptional() @IsString() startDate?: string;
  @IsOptional() @IsString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateCampaignDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsEnum(CampaignStatus) status?: CampaignStatus;
  @IsOptional() @IsNumber() @Min(0) @Max(100_000_000) budget?: number;
  @IsOptional() @IsString() startDate?: string;
  @IsOptional() @IsString() endDate?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateLeadDto {
  @IsEnum(LeadStatus) status!: LeadStatus;
}

export class CreateMediaDto {
  @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @IsEnum(MediaKind) kind!: MediaKind;
  @IsUrl({ require_protocol: true, protocols: ["http", "https"] }, { message: "url must start with http:// or https://" })
  @MaxLength(2000)
  url!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
}

export class UpdateMediaDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) title?: string;
  @IsOptional() @IsEnum(MediaKind) kind?: MediaKind;
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ["http", "https"] }, { message: "url must start with http:// or https://" })
  @MaxLength(2000)
  url?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
}

export class ListMarketingQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsEnum(CmsStatus) status?: CmsStatus;
  @IsOptional() @IsEnum(LeadStatus) leadStatus?: LeadStatus;
  @IsOptional() @IsEnum(CampaignStatus) campaignStatus?: CampaignStatus;
}

@Injectable()
export class MarketingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async overview(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [pages, articles, campaigns, leads] = await Promise.all([
        tx.cmsPage.findMany({ select: { status: true } }),
        tx.newsArticle.findMany({ select: { status: true } }),
        tx.campaign.findMany({ select: { status: true, budget: true } }),
        tx.lead.findMany({ select: { status: true } }),
      ]);
      const budget = campaigns.reduce((sum, row) => sum.plus(row.budget), new Prisma.Decimal(0));
      return {
        pages: pages.length,
        publishedPages: pages.filter((p) => p.status === CmsStatus.PUBLISHED).length,
        draftPages: pages.filter((p) => p.status === CmsStatus.DRAFT).length,
        articles: articles.length,
        publishedArticles: articles.filter((a) => a.status === CmsStatus.PUBLISHED).length,
        campaigns: campaigns.length,
        activeCampaigns: campaigns.filter((c) => c.status === CampaignStatus.ACTIVE).length,
        campaignBudget: money(budget),
        leads: leads.length,
        newLeads: leads.filter((l) => l.status === LeadStatus.NEW).length,
      };
    });
  }

  async listPages(actor: AuthenticatedUser, q: ListMarketingQuery) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.cmsPage.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.search ? { OR: [{ title: { contains: q.search, mode: "insensitive" } }, { slug: { contains: q.search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { updatedAt: "desc" },
      }),
    );
  }

  async createPage(actor: AuthenticatedUser, dto: CreatePageDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      try {
        const created = await tx.cmsPage.create({
          data: {
            slug: dto.slug.trim(),
            title: dto.title.trim(),
            summary: clean(dto.summary),
            body: dto.body.trim(),
            seoTitle: clean(dto.seoTitle),
            seoDescription: clean(dto.seoDescription),
            updatedById: actor.id,
          },
        });
        await this.audit.record({ actor, action: "marketing.create_page", resourceType: "cms_pages", resourceId: created.id, after: created }, tx);
        return created;
      } catch (error) {
        if (uniqueTarget(error).includes("slug")) throw AppException.conflict("SLUG_TAKEN", "A page with this slug already exists");
        throw error;
      }
    });
  }

  async updatePage(actor: AuthenticatedUser, id: string, dto: UpdatePageDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.cmsPage.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Page");
      if (dto.status === CmsStatus.PUBLISHED && !actor.permissions.has("marketing.publish")) {
        throw AppException.forbidden("You need marketing.publish to publish content");
      }
      const publishedAt = dto.status === CmsStatus.PUBLISHED ? before.publishedAt ?? new Date() : before.publishedAt;
      const after = await tx.cmsPage.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.summary !== undefined ? { summary: clean(dto.summary) } : {}),
          ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
          ...(dto.status !== undefined ? { status: dto.status, publishedAt } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: clean(dto.seoTitle) } : {}),
          ...(dto.seoDescription !== undefined ? { seoDescription: clean(dto.seoDescription) } : {}),
          updatedById: actor.id,
        },
      });
      await this.audit.record({ actor, action: "marketing.update_page", resourceType: "cms_pages", resourceId: id, before, after }, tx);
      return after;
    });
  }

  async listArticles(actor: AuthenticatedUser, q: ListMarketingQuery) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.newsArticle.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.search ? { OR: [{ title: { contains: q.search, mode: "insensitive" } }, { slug: { contains: q.search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { updatedAt: "desc" },
      }),
    );
  }

  async createArticle(actor: AuthenticatedUser, dto: CreateArticleDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      try {
        const created = await tx.newsArticle.create({
          data: {
            slug: dto.slug.trim(),
            title: dto.title.trim(),
            excerpt: clean(dto.excerpt),
            body: dto.body.trim(),
            category: clean(dto.category),
            seoTitle: clean(dto.seoTitle),
            seoDescription: clean(dto.seoDescription),
            updatedById: actor.id,
          },
        });
        await this.audit.record({ actor, action: "marketing.create_article", resourceType: "news_articles", resourceId: created.id, after: created }, tx);
        return created;
      } catch (error) {
        if (uniqueTarget(error).includes("slug")) throw AppException.conflict("SLUG_TAKEN", "An article with this slug already exists");
        throw error;
      }
    });
  }

  async updateArticle(actor: AuthenticatedUser, id: string, dto: UpdateArticleDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.newsArticle.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Article");
      if (dto.status === CmsStatus.PUBLISHED && !actor.permissions.has("marketing.publish")) {
        throw AppException.forbidden("You need marketing.publish to publish content");
      }
      const publishedAt = dto.status === CmsStatus.PUBLISHED ? before.publishedAt ?? new Date() : before.publishedAt;
      const after = await tx.newsArticle.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.excerpt !== undefined ? { excerpt: clean(dto.excerpt) } : {}),
          ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
          ...(dto.category !== undefined ? { category: clean(dto.category) } : {}),
          ...(dto.status !== undefined ? { status: dto.status, publishedAt } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: clean(dto.seoTitle) } : {}),
          ...(dto.seoDescription !== undefined ? { seoDescription: clean(dto.seoDescription) } : {}),
          updatedById: actor.id,
        },
      });
      await this.audit.record({ actor, action: "marketing.update_article", resourceType: "news_articles", resourceId: id, before, after }, tx);
      return after;
    });
  }

  async listCampaigns(actor: AuthenticatedUser, q: ListMarketingQuery) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const rows = await tx.campaign.findMany({
        where: {
          ...(q.campaignStatus ? { status: q.campaignStatus } : {}),
          ...(q.search ? { name: { contains: q.search, mode: "insensitive" } } : {}),
        },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((row) => ({ ...row, budget: money(row.budget) }));
    });
  }

  async createCampaign(actor: AuthenticatedUser, dto: CreateCampaignDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const created = await tx.campaign.create({
        data: {
          name: dto.name.trim(),
          channel: dto.channel.trim(),
          budget: new Prisma.Decimal(dto.budget ?? 0),
          startDate: dto.startDate ? parseDateTime(dto.startDate, "start date") : null,
          endDate: dto.endDate ? parseDateTime(dto.endDate, "end date") : null,
          notes: clean(dto.notes),
          createdById: actor.id,
        },
      });
      await this.audit.record({ actor, action: "marketing.create_campaign", resourceType: "campaigns", resourceId: created.id, after: { ...created, budget: money(created.budget) } }, tx);
      return { ...created, budget: money(created.budget) };
    });
  }

  async updateCampaign(actor: AuthenticatedUser, id: string, dto: UpdateCampaignDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.campaign.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Campaign");
      const after = await tx.campaign.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.budget !== undefined ? { budget: new Prisma.Decimal(dto.budget) } : {}),
          ...(dto.startDate !== undefined ? { startDate: dto.startDate ? parseDateTime(dto.startDate, "start date") : null } : {}),
          ...(dto.endDate !== undefined ? { endDate: dto.endDate ? parseDateTime(dto.endDate, "end date") : null } : {}),
          ...(dto.notes !== undefined ? { notes: clean(dto.notes) } : {}),
        },
      });
      await this.audit.record(
        { actor, action: "marketing.update_campaign", resourceType: "campaigns", resourceId: id, before: { ...before, budget: money(before.budget) }, after: { ...after, budget: money(after.budget) } },
        tx,
      );
      return { ...after, budget: money(after.budget) };
    });
  }

  async listLeads(actor: AuthenticatedUser, q: ListMarketingQuery) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.lead.findMany({
        where: {
          ...(q.leadStatus ? { status: q.leadStatus } : {}),
          ...(q.search ? { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { phone: { contains: q.search, mode: "insensitive" } }, { email: { contains: q.search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
  }

  async updateLead(actor: AuthenticatedUser, id: string, dto: UpdateLeadDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.lead.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Lead");
      const after = await tx.lead.update({ where: { id }, data: { status: dto.status } });
      await this.audit.record({ actor, action: "marketing.update_lead", resourceType: "leads", resourceId: id, before, after }, tx);
      return after;
    });
  }

  async listMedia(actor: AuthenticatedUser, q: ListMarketingQuery) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.mediaAsset.findMany({
        where: {
          ...(q.search
            ? {
                OR: [
                  { title: { contains: q.search, mode: "insensitive" } },
                  { category: { contains: q.search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 200,
        include: { uploadedBy: { select: { id: true, fullName: true } } },
      }),
    );
  }

  async createMedia(actor: AuthenticatedUser, dto: CreateMediaDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const created = await tx.mediaAsset.create({
        data: {
          title: dto.title.trim(),
          kind: dto.kind,
          url: dto.url.trim(),
          description: clean(dto.description),
          category: clean(dto.category),
          uploadedById: actor.id,
        },
        include: { uploadedBy: { select: { id: true, fullName: true } } },
      });
      await this.audit.record({ actor, action: "marketing.create_media", resourceType: "media_assets", resourceId: created.id, after: created }, tx);
      return created;
    });
  }

  async updateMedia(actor: AuthenticatedUser, id: string, dto: UpdateMediaDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.mediaAsset.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Media asset");
      const after = await tx.mediaAsset.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          ...(dto.url !== undefined ? { url: dto.url.trim() } : {}),
          ...(dto.description !== undefined ? { description: clean(dto.description) } : {}),
          ...(dto.category !== undefined ? { category: clean(dto.category) } : {}),
        },
        include: { uploadedBy: { select: { id: true, fullName: true } } },
      });
      await this.audit.record({ actor, action: "marketing.update_media", resourceType: "media_assets", resourceId: id, before, after }, tx);
      return after;
    });
  }

  async deleteMedia(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.mediaAsset.findUnique({ where: { id } });
      if (!before) throw AppException.notFound("Media asset");
      await tx.mediaAsset.delete({ where: { id } });
      await this.audit.record({ actor, action: "marketing.delete_media", resourceType: "media_assets", resourceId: id, before }, tx);
      return { id, deleted: true };
    });
  }

  /** Public website data: published pages/articles plus active departments and doctors. */
  async publicSite() {
    return this.prisma.withRlsContext(null, async (tx) => {
      const [pages, articles, departments, doctors] = await Promise.all([
        tx.cmsPage.findMany({
          where: { status: CmsStatus.PUBLISHED },
          orderBy: { updatedAt: "desc" },
          select: { slug: true, title: true, summary: true, body: true, seoTitle: true, seoDescription: true, publishedAt: true },
        }),
        tx.newsArticle.findMany({
          where: { status: CmsStatus.PUBLISHED },
          orderBy: { publishedAt: "desc" },
          take: 20,
          select: { slug: true, title: true, excerpt: true, body: true, category: true, publishedAt: true, seoTitle: true, seoDescription: true },
        }),
        // Public fields only: no internal ids, no patient or clinical data.
        tx.department.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: { name: "asc" },
          select: { name: true, description: true, location: true, phone: true },
        }),
        tx.user.findMany({
          where: { isActive: true, deletedAt: null, roles: { some: { role: { slug: "doctor" } } } },
          orderBy: { fullName: "asc" },
          select: { fullName: true, department: { select: { name: true } } },
        }),
      ]);
      return {
        pages,
        articles,
        // Only public fields leave the API. Internal ids stay out of the response.
        departments: departments.map((d) => ({ name: d.name, description: d.description, location: d.location, phone: d.phone })),
        doctors: doctors.map((d) => ({ fullName: d.fullName, department: d.department?.name ?? null })),
      };
    });
  }

  async publicContact(dto: PublicContactDto) {
    return this.prisma.withRlsContext(null, async (tx) => {
      // An anonymous sender has INSERT but not SELECT on leads, so the insert
      // must not use RETURNING. The reference comes from the generated id.
      const id = randomUUID();
      await tx.$executeRaw`
        INSERT INTO leads (id, name, phone, email, subject, message, source, status)
        VALUES (${id}::uuid, ${dto.name.trim()}, ${dto.phone.trim()}, ${clean(dto.email)?.toLowerCase() ?? null},
                ${clean(dto.subject) ?? null}, ${dto.message.trim()}, 'website', 'NEW'::lead_status)
      `;
      return { received: true, reference: id.slice(0, 8).toUpperCase() };
    });
  }
}

@ApiTags("public")
@ApiBearerAuth()
@Controller("public")
@UseGuards(PublicRateLimitGuard)
@RateLimit({ limit: 120, windowMs: 60_000 })
export class PublicController {
  constructor(private readonly service: MarketingService) {}

  @Public()
  @Get("site")
  @RateLimit({ limit: 120, windowMs: 60_000 })
  @ApiOperation({ summary: "Public hospital website content: published pages, articles, departments, doctors" })
  site() {
    return this.service.publicSite();
  }

  @Public()
  @Post("contact")
  @RateLimit({ limit: 5, windowMs: 10 * 60_000 })
  @ApiOperation({ summary: "Send a contact or appointment inquiry from the public website" })
  contact(@Body() dto: PublicContactDto) {
    return this.service.publicContact(dto);
  }
}

@ApiTags("marketing")
@ApiBearerAuth()
@Controller("marketing")
export class MarketingController {
  constructor(private readonly service: MarketingService) {}

  @Get("overview")
  @RequirePermissions("marketing.view")
  @ApiOperation({ summary: "Marketing dashboard counters" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user);
  }

  @Get("pages")
  @RequirePermissions("marketing.view")
  listPages(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMarketingQuery) {
    return this.service.listPages(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Post("pages")
  @RequirePermissions("marketing.manage")
  createPage(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePageDto) {
    return this.service.createPage(user, dto);
  }

  @Patch("pages/:id")
  @RequirePermissions("marketing.manage")
  updatePage(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdatePageDto) {
    return this.service.updatePage(user, id, dto);
  }

  @Get("articles")
  @RequirePermissions("marketing.view")
  listArticles(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMarketingQuery) {
    return this.service.listArticles(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Post("articles")
  @RequirePermissions("marketing.manage")
  createArticle(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateArticleDto) {
    return this.service.createArticle(user, dto);
  }

  @Patch("articles/:id")
  @RequirePermissions("marketing.manage")
  updateArticle(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateArticleDto) {
    return this.service.updateArticle(user, id, dto);
  }

  @Get("campaigns")
  @RequirePermissions("marketing.view")
  listCampaigns(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMarketingQuery) {
    return this.service.listCampaigns(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Post("campaigns")
  @RequirePermissions("marketing.manage")
  createCampaign(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCampaignDto) {
    return this.service.createCampaign(user, dto);
  }

  @Patch("campaigns/:id")
  @RequirePermissions("marketing.manage")
  updateCampaign(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateCampaignDto) {
    return this.service.updateCampaign(user, id, dto);
  }

  @Get("media")
  @RequirePermissions("marketing.view")
  @ApiOperation({ summary: "List marketing media library assets" })
  listMedia(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMarketingQuery) {
    return this.service.listMedia(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Post("media")
  @RequirePermissions("marketing.manage")
  @ApiOperation({ summary: "Add a media asset link to the library" })
  createMedia(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateMediaDto) {
    return this.service.createMedia(user, dto);
  }

  @Patch("media/:id")
  @RequirePermissions("marketing.manage")
  @ApiOperation({ summary: "Edit a media asset" })
  updateMedia(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateMediaDto) {
    return this.service.updateMedia(user, id, dto);
  }

  @Delete("media/:id")
  @RequirePermissions("marketing.manage")
  @ApiOperation({ summary: "Remove a media asset from the library" })
  deleteMedia(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.deleteMedia(user, id);
  }

  @Get("leads")
  @RequirePermissions("marketing.leads")
  listLeads(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMarketingQuery) {
    return this.service.listLeads(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Patch("leads/:id")
  @RequirePermissions("marketing.leads")
  updateLead(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateLeadDto) {
    return this.service.updateLead(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [PublicController, MarketingController],
  providers: [MarketingService],
})
export class MarketingModule {}
