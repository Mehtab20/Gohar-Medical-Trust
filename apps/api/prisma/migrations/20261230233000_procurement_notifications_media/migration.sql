-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('DRAFT', 'ORDERED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "notification_category" AS ENUM ('SYSTEM', 'APPOINTMENT', 'BILLING', 'INVENTORY', 'HR', 'MARKETING', 'GENERAL');

-- CreateEnum
CREATE TYPE "media_kind" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT');

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'DRAFT',
    "expected_date" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_by_id" UUID,
    "ordered_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purchase_order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "received_quantity" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" "notification_category" NOT NULL DEFAULT 'GENERAL',
    "link" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "kind" "media_kind" NOT NULL DEFAULT 'IMAGE',
    "url" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_order_number_key" ON "purchase_orders"("order_number");
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status");
CREATE INDEX "purchase_orders_supplier_id_idx" ON "purchase_orders"("supplier_id");
CREATE INDEX "purchase_order_items_purchase_order_id_idx" ON "purchase_order_items"("purchase_order_id");
CREATE INDEX "purchase_order_items_item_id_idx" ON "purchase_order_items"("item_id");
CREATE INDEX "notifications_user_id_is_read_idx" ON "notifications"("user_id", "is_read");
CREATE INDEX "notifications_created_at_idx" ON "notifications"("created_at");
CREATE INDEX "media_assets_kind_idx" ON "media_assets"("kind");
CREATE INDEX "media_assets_created_at_idx" ON "media_assets"("created_at");

-- Foreign keys
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Row Level Security
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets FORCE ROW LEVEL SECURITY;

CREATE POLICY purchase_orders_select ON purchase_orders
  FOR SELECT USING (app_has_permission('procurement.view'));
CREATE POLICY purchase_orders_insert ON purchase_orders
  FOR INSERT WITH CHECK (app_has_permission('procurement.manage'));
CREATE POLICY purchase_orders_update ON purchase_orders
  FOR UPDATE USING (app_has_permission('procurement.manage') OR app_has_permission('procurement.receive'))
  WITH CHECK (app_has_permission('procurement.manage') OR app_has_permission('procurement.receive'));
CREATE POLICY purchase_orders_delete ON purchase_orders
  FOR DELETE USING (app_has_permission('procurement.manage'));

CREATE POLICY purchase_order_items_select ON purchase_order_items
  FOR SELECT USING (app_has_permission('procurement.view'));
CREATE POLICY purchase_order_items_insert ON purchase_order_items
  FOR INSERT WITH CHECK (app_has_permission('procurement.manage'));
CREATE POLICY purchase_order_items_update ON purchase_order_items
  FOR UPDATE USING (app_has_permission('procurement.manage') OR app_has_permission('procurement.receive'))
  WITH CHECK (app_has_permission('procurement.manage') OR app_has_permission('procurement.receive'));
CREATE POLICY purchase_order_items_delete ON purchase_order_items
  FOR DELETE USING (app_has_permission('procurement.manage'));

-- A user reads and updates only their own notifications. Senders may insert for others.
CREATE POLICY notifications_select ON notifications
  FOR SELECT USING (user_id = app_current_user_id());
CREATE POLICY notifications_insert ON notifications
  FOR INSERT WITH CHECK (user_id = app_current_user_id() OR app_has_permission('notifications.send'));
CREATE POLICY notifications_update ON notifications
  FOR UPDATE USING (user_id = app_current_user_id())
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY notifications_delete ON notifications
  FOR DELETE USING (user_id = app_current_user_id());

CREATE POLICY media_assets_select ON media_assets
  FOR SELECT USING (app_has_permission('marketing.view'));
CREATE POLICY media_assets_insert ON media_assets
  FOR INSERT WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY media_assets_update ON media_assets
  FOR UPDATE USING (app_has_permission('marketing.manage'))
  WITH CHECK (app_has_permission('marketing.manage'));
CREATE POLICY media_assets_delete ON media_assets
  FOR DELETE USING (app_has_permission('marketing.manage'));

GRANT SELECT, INSERT, UPDATE, DELETE ON purchase_orders, purchase_order_items, notifications, media_assets TO gmt_app;
