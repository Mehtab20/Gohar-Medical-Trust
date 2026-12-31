-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "appointment_type" AS ENUM ('CHECKUP', 'FOLLOWUP', 'EMERGENCY', 'SURGERY', 'CONSULTATION');

-- CreateEnum
CREATE TYPE "appointment_priority" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_admission_id_fkey";

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_from_bed_id_fkey";

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_from_room_id_fkey";

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_performed_by_id_fkey";

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_to_bed_id_fkey";

-- DropForeignKey
ALTER TABLE "admission_movements" DROP CONSTRAINT "admission_movements_to_room_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_admitted_by_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_admitting_doctor_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_bed_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_department_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_patient_id_fkey";

-- DropForeignKey
ALTER TABLE "admissions" DROP CONSTRAINT "admissions_room_id_fkey";

-- DropForeignKey
ALTER TABLE "beds" DROP CONSTRAINT "beds_room_id_fkey";

-- DropIndex
DROP INDEX "admission_movements_occurred_idx";

-- DropIndex
DROP INDEX "admissions_status_date_idx";

-- DropIndex
DROP INDEX "patients_registration_date_idx";

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "appointment_type" "appointment_type" NOT NULL DEFAULT 'CHECKUP',
    "scheduled_date" TIMESTAMPTZ(6) NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "duration" INTEGER NOT NULL DEFAULT 30,
    "status" "appointment_status" NOT NULL DEFAULT 'SCHEDULED',
    "priority" "appointment_priority" NOT NULL DEFAULT 'ROUTINE',
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "checked_in_at" TIMESTAMPTZ(6),
    "legacy_convex_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_status_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "appointment_id" UUID NOT NULL,
    "status" "appointment_status" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "appointments_legacy_convex_id_key" ON "appointments"("legacy_convex_id");

-- CreateIndex
CREATE INDEX "appointments_patient_id_status_idx" ON "appointments"("patient_id", "status");

-- CreateIndex
CREATE INDEX "appointments_doctor_id_scheduled_date_status_idx" ON "appointments"("doctor_id", "scheduled_date", "status");

-- CreateIndex
CREATE INDEX "appointments_scheduled_date_status_idx" ON "appointments"("scheduled_date", "status");

-- CreateIndex
CREATE INDEX "appointments_status_scheduled_date_idx" ON "appointments"("status", "scheduled_date");

-- CreateIndex
CREATE INDEX "appointments_department_id_scheduled_date_idx" ON "appointments"("department_id", "scheduled_date");

-- CreateIndex
CREATE INDEX "appointments_deleted_at_idx" ON "appointments"("deleted_at");

-- CreateIndex
CREATE INDEX "appointment_status_logs_appointment_id_created_at_idx" ON "appointment_status_logs"("appointment_id", "created_at");

-- CreateIndex
CREATE INDEX "admission_movements_occurred_at_idx" ON "admission_movements"("occurred_at");

-- CreateIndex
CREATE INDEX "admissions_status_admission_date_idx" ON "admissions"("status", "admission_date");

-- CreateIndex
CREATE INDEX "admissions_admission_number_idx" ON "admissions"("admission_number");

-- CreateIndex
CREATE INDEX "patients_registration_date_idx" ON "patients"("registration_date");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_status_logs" ADD CONSTRAINT "appointment_status_logs_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_status_logs" ADD CONSTRAINT "appointment_status_logs_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_admitting_doctor_id_fkey" FOREIGN KEY ("admitting_doctor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_admitted_by_id_fkey" FOREIGN KEY ("admitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_from_room_id_fkey" FOREIGN KEY ("from_room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_from_bed_id_fkey" FOREIGN KEY ("from_bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_to_room_id_fkey" FOREIGN KEY ("to_room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_to_bed_id_fkey" FOREIGN KEY ("to_bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_movements" ADD CONSTRAINT "admission_movements_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "admission_movements_admission_idx" RENAME TO "admission_movements_admission_id_occurred_at_idx";

-- RenameIndex
ALTER INDEX "admissions_bed_status_idx" RENAME TO "admissions_bed_id_status_idx";

-- RenameIndex
ALTER INDEX "admissions_department_status_idx" RENAME TO "admissions_department_id_status_idx";

-- RenameIndex
ALTER INDEX "admissions_patient_status_idx" RENAME TO "admissions_patient_id_status_idx";

-- RenameIndex
ALTER INDEX "admissions_room_status_idx" RENAME TO "admissions_room_id_status_idx";

-- RenameIndex
ALTER INDEX "beds_room_code_unique" RENAME TO "beds_room_id_bed_code_key";

-- RenameIndex
ALTER INDEX "beds_room_status_idx" RENAME TO "beds_room_id_status_idx";

-- RenameIndex
ALTER INDEX "patients_name_idx" RENAME TO "patients_last_name_first_name_idx";
