-- CreateEnum
CREATE TYPE "medical_record_type" AS ENUM ('CONSULTATION', 'ADMISSION_NOTE', 'DISCHARGE_SUMMARY', 'SURGERY', 'FOLLOWUP', 'LAB_REPORT', 'IMAGING_REPORT', 'PROGRESS_NOTE');

-- CreateEnum
CREATE TYPE "lab_order_status" AS ENUM ('ORDERED', 'SAMPLE_COLLECTED', 'IN_ANALYSIS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "lab_priority" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "radiology_order_status" AS ENUM ('ORDERED', 'SCHEDULED', 'PERFORMED', 'REPORT_PENDING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "prescription_status" AS ENUM ('PENDING', 'DISPENSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('DRAFT', 'ISSUED', 'PARTIAL_PAID', 'PAID', 'OVERDUE', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'INSURANCE', 'ONLINE');

-- CreateEnum
CREATE TYPE "inventory_category" AS ENUM ('MEDICATION', 'SURGICAL', 'PPE', 'EQUIPMENT', 'LAB_SUPPLY', 'GENERAL');

-- CreateEnum
CREATE TYPE "inventory_transaction_type" AS ENUM ('IN', 'OUT', 'ADJUST');

-- CreateEnum
CREATE TYPE "employment_type" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'VISITING');

-- CreateEnum
CREATE TYPE "staff_status" AS ENUM ('ACTIVE', 'ON_LEAVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "shift_type" AS ENUM ('MORNING', 'EVENING', 'NIGHT', 'ROTATING');

-- CreateEnum
CREATE TYPE "leave_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "medical_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "record_type" "medical_record_type" NOT NULL DEFAULT 'CONSULTATION',
    "diagnosis" TEXT,
    "symptoms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "vitals" JSONB,
    "notes" TEXT NOT NULL,
    "treatment_plan" TEXT,
    "follow_up_date" TIMESTAMPTZ(6),
    "is_confidential" BOOLEAN NOT NULL DEFAULT false,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "medical_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "ordered_by_id" UUID NOT NULL,
    "verified_by_id" UUID,
    "test_name" TEXT NOT NULL,
    "specimen_type" TEXT,
    "priority" "lab_priority" NOT NULL DEFAULT 'ROUTINE',
    "status" "lab_order_status" NOT NULL DEFAULT 'ORDERED',
    "clinical_notes" TEXT,
    "result_value" TEXT,
    "reference_range" TEXT,
    "result_notes" TEXT,
    "collected_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "cancelled_reason" TEXT,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "ordered_by_id" UUID NOT NULL,
    "reported_by_id" UUID,
    "study_name" TEXT NOT NULL,
    "modality" TEXT,
    "body_part" TEXT,
    "priority" "lab_priority" NOT NULL DEFAULT 'ROUTINE',
    "status" "radiology_order_status" NOT NULL DEFAULT 'ORDERED',
    "clinical_notes" TEXT,
    "scheduled_at" TIMESTAMPTZ(6),
    "performed_at" TIMESTAMPTZ(6),
    "findings" TEXT,
    "impression" TEXT,
    "cancelled_reason" TEXT,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "radiology_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "prescribed_by_id" UUID NOT NULL,
    "dispensed_by_id" UUID,
    "status" "prescription_status" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "dispensed_at" TIMESTAMPTZ(6),
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "medication_name" TEXT NOT NULL,
    "dosage" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "instructions" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'DRAFT',
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "due_date" TIMESTAMPTZ(6),
    "notes" TEXT,
    "insurance_provider" TEXT,
    "insurance_claim_number" TEXT,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "received_by_id" UUID NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "contact_person" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "inventory_category" NOT NULL DEFAULT 'GENERAL',
    "unit" TEXT NOT NULL DEFAULT 'unit',
    "quantity_on_hand" INTEGER NOT NULL DEFAULT 0,
    "reorder_level" INTEGER NOT NULL DEFAULT 10,
    "unit_price" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "supplier_id" UUID,
    "expiry_date" TIMESTAMPTZ(6),
    "location" TEXT,
    "notes" TEXT,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "type" "inventory_transaction_type" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reason" TEXT,
    "performed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "staff_number" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "department_id" UUID,
    "email" TEXT,
    "phone" TEXT,
    "employment_type" "employment_type" NOT NULL DEFAULT 'FULL_TIME',
    "shift_preference" "shift_type" NOT NULL DEFAULT 'MORNING',
    "join_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "license_number" TEXT,
    "status" "staff_status" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "staff_id" UUID NOT NULL,
    "shift_date" DATE NOT NULL,
    "shift" "shift_type" NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_leaves" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "staff_id" UUID NOT NULL,
    "leave_type" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reason" TEXT,
    "status" "leave_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medical_records_legacy_convex_id_key" ON "medical_records"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "medical_records_patient_id_created_at_idx" ON "medical_records"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "medical_records_doctor_id_created_at_idx" ON "medical_records"("doctor_id", "created_at");

-- CreateIndex
CREATE INDEX "medical_records_record_type_idx" ON "medical_records"("record_type");

-- CreateIndex
CREATE INDEX "medical_records_deleted_at_idx" ON "medical_records"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "lab_orders_order_number_key" ON "lab_orders"("order_number");

-- CreateIndex
CREATE UNIQUE INDEX "lab_orders_legacy_convex_id_key" ON "lab_orders"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "lab_orders_patient_id_created_at_idx" ON "lab_orders"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "lab_orders_status_created_at_idx" ON "lab_orders"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_orders_order_number_key" ON "radiology_orders"("order_number");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_orders_legacy_convex_id_key" ON "radiology_orders"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "radiology_orders_patient_id_created_at_idx" ON "radiology_orders"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "radiology_orders_status_created_at_idx" ON "radiology_orders"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_prescription_number_key" ON "prescriptions"("prescription_number");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_legacy_convex_id_key" ON "prescriptions"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "prescriptions_patient_id_created_at_idx" ON "prescriptions"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "prescriptions_status_created_at_idx" ON "prescriptions"("status", "created_at");

-- CreateIndex
CREATE INDEX "prescription_items_prescription_id_idx" ON "prescription_items"("prescription_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_legacy_convex_id_key" ON "invoices"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "invoices_patient_id_created_at_idx" ON "invoices"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "invoices_status_created_at_idx" ON "invoices"("status", "created_at");

-- CreateIndex
CREATE INDEX "invoice_items_invoice_id_idx" ON "invoice_items"("invoice_id");

-- CreateIndex
CREATE INDEX "payments_invoice_id_paid_at_idx" ON "payments"("invoice_id", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_code_key" ON "inventory_items"("code");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_legacy_convex_id_key" ON "inventory_items"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "inventory_items_category_idx" ON "inventory_items"("category");

-- CreateIndex
CREATE INDEX "inventory_items_name_idx" ON "inventory_items"("name");

-- CreateIndex
CREATE INDEX "inventory_transactions_item_id_created_at_idx" ON "inventory_transactions"("item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_user_id_key" ON "staff_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_staff_number_key" ON "staff_profiles"("staff_number");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_legacy_convex_id_key" ON "staff_profiles"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "staff_profiles_department_id_idx" ON "staff_profiles"("department_id");

-- CreateIndex
CREATE INDEX "staff_profiles_status_idx" ON "staff_profiles"("status");

-- CreateIndex
CREATE INDEX "staff_schedules_staff_id_shift_date_idx" ON "staff_schedules"("staff_id", "shift_date");

-- CreateIndex
CREATE INDEX "staff_schedules_shift_date_idx" ON "staff_schedules"("shift_date");

-- CreateIndex
CREATE INDEX "staff_leaves_staff_id_start_date_idx" ON "staff_leaves"("staff_id", "start_date");

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_ordered_by_id_fkey" FOREIGN KEY ("ordered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_ordered_by_id_fkey" FOREIGN KEY ("ordered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_orders" ADD CONSTRAINT "radiology_orders_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_prescribed_by_id_fkey" FOREIGN KEY ("prescribed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_dispensed_by_id_fkey" FOREIGN KEY ("dispensed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_schedules" ADD CONSTRAINT "staff_schedules_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_leaves" ADD CONSTRAINT "staff_leaves_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─────────────────────────────────────────────────────────────
-- Integrity checks
-- ─────────────────────────────────────────────────────────────
ALTER TABLE invoices
  ADD CONSTRAINT invoices_amounts_not_negative CHECK (
    subtotal >= 0 AND discount >= 0 AND tax >= 0 AND total_amount >= 0 AND paid_amount >= 0
  );
ALTER TABLE invoice_items
  ADD CONSTRAINT invoice_items_values_valid CHECK (quantity > 0 AND unit_price >= 0 AND line_total >= 0);
ALTER TABLE payments
  ADD CONSTRAINT payments_amount_positive CHECK (amount > 0);
ALTER TABLE inventory_items
  ADD CONSTRAINT inventory_quantity_not_negative CHECK (quantity_on_hand >= 0 AND reorder_level >= 0 AND unit_price >= 0);
ALTER TABLE prescription_items
  ADD CONSTRAINT prescription_items_quantity_positive CHECK (quantity > 0);
ALTER TABLE staff_leaves
  ADD CONSTRAINT staff_leaves_range_valid CHECK (end_date >= start_date);

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
ALTER TABLE medical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medical_records FORCE ROW LEVEL SECURITY;
ALTER TABLE lab_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE radiology_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE radiology_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE prescription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescription_items FORCE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items FORCE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_leaves FORCE ROW LEVEL SECURITY;

-- Staff names and departments are needed for joins in clinical modules.
-- API endpoints for /users still require users.view and return safe columns only.
DROP POLICY IF EXISTS users_select_staff_names ON users;
CREATE POLICY users_select_staff_names ON users
  FOR SELECT USING (app_has_permission('staff.view'));
DROP POLICY IF EXISTS departments_select_staff ON departments;
CREATE POLICY departments_select_staff ON departments
  FOR SELECT USING (app_has_permission('staff.view'));

-- Appointments base policies tracked in migration history (idempotent).
DROP POLICY IF EXISTS appointments_select ON appointments;
CREATE POLICY appointments_select ON appointments
  FOR SELECT USING (app_has_permission('appointments.view'));
DROP POLICY IF EXISTS appointments_insert ON appointments;
CREATE POLICY appointments_insert ON appointments
  FOR INSERT WITH CHECK (app_has_permission('appointments.create'));
DROP POLICY IF EXISTS appointments_update ON appointments;
CREATE POLICY appointments_update ON appointments
  FOR UPDATE USING (app_has_permission('appointments.update') OR app_has_permission('appointments.cancel'))
  WITH CHECK (app_has_permission('appointments.update') OR app_has_permission('appointments.cancel'));
DROP POLICY IF EXISTS appointments_delete ON appointments;
CREATE POLICY appointments_delete ON appointments
  FOR DELETE USING (app_has_permission('appointments.cancel'));
DROP POLICY IF EXISTS appointment_status_logs_select ON appointment_status_logs;
CREATE POLICY appointment_status_logs_select ON appointment_status_logs
  FOR SELECT USING (app_has_permission('appointments.view'));

-- Medical records
CREATE POLICY medical_records_select ON medical_records
  FOR SELECT USING (
    app_has_permission('medical_records.view') AND
    (is_confidential = false OR app_has_permission('medical_records.view_confidential'))
  );
CREATE POLICY medical_records_insert ON medical_records
  FOR INSERT WITH CHECK (app_has_permission('medical_records.create'));
CREATE POLICY medical_records_update ON medical_records
  FOR UPDATE USING (app_has_permission('medical_records.update'))
  WITH CHECK (app_has_permission('medical_records.update'));

-- Laboratory
CREATE POLICY lab_orders_select ON lab_orders
  FOR SELECT USING (app_has_permission('laboratory.view'));
CREATE POLICY lab_orders_insert ON lab_orders
  FOR INSERT WITH CHECK (app_has_permission('laboratory.create'));
CREATE POLICY lab_orders_update ON lab_orders
  FOR UPDATE USING (
    app_has_permission('laboratory.collect_sample') OR
    app_has_permission('laboratory.enter_result') OR
    app_has_permission('laboratory.verify_result') OR
    app_has_permission('laboratory.create')
  )
  WITH CHECK (
    app_has_permission('laboratory.collect_sample') OR
    app_has_permission('laboratory.enter_result') OR
    app_has_permission('laboratory.verify_result') OR
    app_has_permission('laboratory.create')
  );

-- Radiology
CREATE POLICY radiology_orders_select ON radiology_orders
  FOR SELECT USING (app_has_permission('radiology.view'));
CREATE POLICY radiology_orders_insert ON radiology_orders
  FOR INSERT WITH CHECK (app_has_permission('radiology.create'));
CREATE POLICY radiology_orders_update ON radiology_orders
  FOR UPDATE USING (
    app_has_permission('radiology.perform') OR
    app_has_permission('radiology.report') OR
    app_has_permission('radiology.create')
  )
  WITH CHECK (
    app_has_permission('radiology.perform') OR
    app_has_permission('radiology.report') OR
    app_has_permission('radiology.create')
  );

-- Pharmacy
CREATE POLICY prescriptions_select ON prescriptions
  FOR SELECT USING (app_has_permission('pharmacy.view'));
CREATE POLICY prescriptions_insert ON prescriptions
  FOR INSERT WITH CHECK (app_has_permission('pharmacy.prescribe'));
CREATE POLICY prescriptions_update ON prescriptions
  FOR UPDATE USING (
    app_has_permission('pharmacy.dispense') OR app_has_permission('pharmacy.prescribe')
  )
  WITH CHECK (
    app_has_permission('pharmacy.dispense') OR app_has_permission('pharmacy.prescribe')
  );
CREATE POLICY prescription_items_select ON prescription_items
  FOR SELECT USING (app_has_permission('pharmacy.view'));
CREATE POLICY prescription_items_insert ON prescription_items
  FOR INSERT WITH CHECK (app_has_permission('pharmacy.prescribe'));
CREATE POLICY prescription_items_update ON prescription_items
  FOR UPDATE USING (app_has_permission('pharmacy.prescribe'))
  WITH CHECK (app_has_permission('pharmacy.prescribe'));

-- Billing
CREATE POLICY invoices_select ON invoices
  FOR SELECT USING (app_has_permission('billing.view'));
CREATE POLICY invoices_insert ON invoices
  FOR INSERT WITH CHECK (app_has_permission('billing.create'));
CREATE POLICY invoices_update ON invoices
  FOR UPDATE USING (
    app_has_permission('billing.create') OR
    app_has_permission('billing.record_payment') OR
    app_has_permission('billing.refund')
  )
  WITH CHECK (
    app_has_permission('billing.create') OR
    app_has_permission('billing.record_payment') OR
    app_has_permission('billing.refund')
  );
CREATE POLICY invoice_items_select ON invoice_items
  FOR SELECT USING (app_has_permission('billing.view'));
CREATE POLICY invoice_items_insert ON invoice_items
  FOR INSERT WITH CHECK (app_has_permission('billing.create'));
CREATE POLICY payments_select ON payments
  FOR SELECT USING (app_has_permission('billing.view'));
CREATE POLICY payments_insert ON payments
  FOR INSERT WITH CHECK (app_has_permission('billing.record_payment'));

-- Inventory and procurement
CREATE POLICY suppliers_select ON suppliers
  FOR SELECT USING (app_has_permission('inventory.view'));
CREATE POLICY suppliers_insert ON suppliers
  FOR INSERT WITH CHECK (app_has_permission('inventory.manage_suppliers'));
CREATE POLICY suppliers_update ON suppliers
  FOR UPDATE USING (app_has_permission('inventory.manage_suppliers'))
  WITH CHECK (app_has_permission('inventory.manage_suppliers'));
CREATE POLICY inventory_items_select ON inventory_items
  FOR SELECT USING (
    app_has_permission('inventory.view') OR
    app_has_permission('pharmacy.view') OR
    app_has_permission('laboratory.view')
  );
CREATE POLICY inventory_items_insert ON inventory_items
  FOR INSERT WITH CHECK (app_has_permission('inventory.manage_items'));
CREATE POLICY inventory_items_update ON inventory_items
  FOR UPDATE USING (
    app_has_permission('inventory.manage_items') OR
    app_has_permission('inventory.move_stock') OR
    app_has_permission('pharmacy.manage_stock')
  )
  WITH CHECK (
    app_has_permission('inventory.manage_items') OR
    app_has_permission('inventory.move_stock') OR
    app_has_permission('pharmacy.manage_stock')
  );
CREATE POLICY inventory_transactions_select ON inventory_transactions
  FOR SELECT USING (app_has_permission('inventory.view'));
CREATE POLICY inventory_transactions_insert ON inventory_transactions
  FOR INSERT WITH CHECK (
    app_has_permission('inventory.move_stock') OR app_has_permission('pharmacy.manage_stock')
  );

-- Staff and HR
CREATE POLICY staff_profiles_select ON staff_profiles
  FOR SELECT USING (app_has_permission('staff.view') OR app_has_permission('hr.view'));
CREATE POLICY staff_profiles_insert ON staff_profiles
  FOR INSERT WITH CHECK (app_has_permission('staff.manage'));
CREATE POLICY staff_profiles_update ON staff_profiles
  FOR UPDATE USING (app_has_permission('staff.manage'))
  WITH CHECK (app_has_permission('staff.manage'));
CREATE POLICY staff_schedules_select ON staff_schedules
  FOR SELECT USING (app_has_permission('hr.view') OR app_has_permission('staff.view'));
CREATE POLICY staff_schedules_insert ON staff_schedules
  FOR INSERT WITH CHECK (app_has_permission('hr.manage'));
CREATE POLICY staff_schedules_update ON staff_schedules
  FOR UPDATE USING (app_has_permission('hr.manage'))
  WITH CHECK (app_has_permission('hr.manage'));
CREATE POLICY staff_schedules_delete ON staff_schedules
  FOR DELETE USING (app_has_permission('hr.manage'));
CREATE POLICY staff_leaves_select ON staff_leaves
  FOR SELECT USING (app_has_permission('hr.view') OR app_has_permission('staff.view'));
CREATE POLICY staff_leaves_insert ON staff_leaves
  FOR INSERT WITH CHECK (app_has_permission('hr.manage'));
CREATE POLICY staff_leaves_update ON staff_leaves
  FOR UPDATE USING (app_has_permission('hr.manage'))
  WITH CHECK (app_has_permission('hr.manage'));

GRANT SELECT, INSERT, UPDATE, DELETE ON
  medical_records, lab_orders, radiology_orders, prescriptions, prescription_items,
  invoices, invoice_items, payments, suppliers, inventory_items, inventory_transactions,
  staff_profiles, staff_schedules, staff_leaves
TO gmt_app;
