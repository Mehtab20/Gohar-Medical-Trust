/**
 * Live appointments security check. Runs in ONE transaction and always rolls
 * back, so no test data stays in the database.
 *
 * It proves with real PostgreSQL and the API database role (`gmt_app`):
 *  - the unique active-slot index blocks double-booking at database level;
 *  - RLS hides appointments from a user without appointments.view;
 *  - schedule tables are writable only with appointments.manage_schedule;
 *  - appointment staff can insert a status log and a doctor notification;
 *  - RLS is enabled and forced on the new tables.
 *
 * Run from apps/api: node scripts/verify-appointments-rls.mjs
 */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const role = process.env.DB_RLS_ROLE || "gmt_app";
let failed = false;

class Rollback extends Error {}

function check(label, condition, detail = "") {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failed = true;
    console.error(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function expectFailure(tx, fn, label) {
  await tx.$executeRawUnsafe("SAVEPOINT sp_check");
  try {
    await fn();
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT sp_check");
    check(label, false, "statement succeeded but should have failed");
  } catch (error) {
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT sp_check");
    check(label, true);
  }
}

try {
  await prisma.$transaction(
    async (tx) => {
      const receptionId = randomUUID();
      const doctorId = randomUUID();
      const marketingId = randomUUID();
      const departmentId = randomUUID();
      const patientId = randomUUID();
      const appointmentId = randomUUID();
      const logId = randomUUID();
      const notificationId = randomUUID();
      const scheduleId = randomUUID();

      await tx.$executeRawUnsafe(
        `INSERT INTO users (id, auth_user_id, email, full_name) VALUES
           ($1::uuid, gen_random_uuid(), $2, 'Reception Check'),
           ($3::uuid, gen_random_uuid(), $4, 'Doctor Check'),
           ($5::uuid, gen_random_uuid(), $6, 'Marketing Check')`,
        receptionId,
        `reception-${receptionId.slice(0, 8)}@example.invalid`,
        doctorId,
        `doctor-${doctorId.slice(0, 8)}@example.invalid`,
        marketingId,
        `marketing-${marketingId.slice(0, 8)}@example.invalid`,
      );
      const roles = await tx.$queryRawUnsafe(
        `SELECT id, slug FROM roles WHERE slug IN ('receptionist', 'doctor', 'marketing')`,
      );
      const roleId = (slug) => {
        const found = roles.find((row) => row.slug === slug);
        if (!found) throw new Error(`${slug} role is missing; run the seed first`);
        return found.id;
      };
      await tx.$executeRawUnsafe(
        `INSERT INTO user_roles (user_id, role_id) VALUES
           ($1::uuid, $2::uuid), ($3::uuid, $4::uuid), ($5::uuid, $6::uuid)`,
        receptionId,
        roleId("receptionist"),
        doctorId,
        roleId("doctor"),
        marketingId,
        roleId("marketing"),
      );

      await tx.$executeRawUnsafe(
        `INSERT INTO departments (id, code, name) VALUES ($1::uuid, $2, 'Appointments Check')`,
        departmentId,
        `A${randomUUID().replace(/[^a-z]/g, "").toUpperCase().slice(0, 5)}`,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO patients (id, medical_record_number, first_name, last_name, date_of_birth, gender, phone)
         VALUES ($1::uuid, $2, 'Check', 'Patient', '1990-01-01', 'MALE', '03000000000')`,
        patientId,
        `GMT-2027-${Math.floor(10000 + Math.random() * 89999)}`,
      );

      // Doctor schedule written as the table owner.
      await tx.$executeRawUnsafe(
        `INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time, slot_minutes)
         VALUES ($1::uuid, $2::uuid, 4, '09:00', '17:00', 30)`,
        scheduleId,
        doctorId,
      );

      // ── Receptionist (appointments.create, confirm, cancel, reschedule, checkin) ──
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
      await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', $1, true)`, receptionId);

      await tx.$executeRawUnsafe(
        `INSERT INTO appointments
           (id, patient_id, doctor_id, department_id, scheduled_date, start_time, end_time, duration,
            status, reason, booking_source, created_by_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, '2027-01-07T00:00:00Z', '09:00', '09:30', 30,
                 'PENDING_CONFIRMATION', 'Checkup', 'RECEPTION', $5::uuid)`,
        appointmentId,
        patientId,
        doctorId,
        departmentId,
        receptionId,
      );
      check("receptionist can create an appointment under RLS", true);

      const visible = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM appointments WHERE id = $1::uuid`, appointmentId);
      check("receptionist can read the appointment back", visible[0].n === 1);

      await expectFailure(
        tx,
        () =>
          tx.$executeRawUnsafe(
            `INSERT INTO appointments
               (patient_id, doctor_id, department_id, scheduled_date, start_time, end_time, duration, status, reason)
             VALUES ($1::uuid, $2::uuid, $3::uuid, '2027-01-07T00:00:00Z', '09:00', '09:30', 30, 'CONFIRMED', 'Duplicate')`,
            patientId,
            doctorId,
            departmentId,
          ),
        "database unique index rejects the same doctor, date and slot (no double-booking)",
      );

      await tx.$executeRawUnsafe(
        `INSERT INTO appointment_status_logs (id, appointment_id, status, changed_by_id, reason)
         VALUES ($1::uuid, $2::uuid, 'PENDING_CONFIRMATION', $3::uuid, 'Booked')`,
        logId,
        appointmentId,
        receptionId,
      );
      check("receptionist can append a status log row", true);

      // Notification for the doctor: raw insert, no RETURNING (sender cannot read it).
      await tx.$executeRawUnsafe(
        `INSERT INTO notifications (id, user_id, title, body, category, link)
         VALUES ($1::uuid, $2::uuid, 'New appointment request', 'Check patient booked', 'APPOINTMENT', $3)`,
        notificationId,
        doctorId,
        `/appointments/${appointmentId}`,
      );
      check("receptionist can notify the assigned doctor", true);

      await expectFailure(
        tx,
        () =>
          tx.$executeRawUnsafe(
            `INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_minutes)
             VALUES ($1::uuid, 5, '09:00', '12:00', 30)`,
            doctorId,
          ),
        "receptionist cannot change a doctor schedule (needs appointments.manage_schedule)",
      );

      await expectFailure(
        tx,
        () =>
          tx.$executeRawUnsafe(
            `INSERT INTO doctor_time_off (doctor_id, date) VALUES ($1::uuid, '2027-01-08')`,
            doctorId,
          ),
        "receptionist cannot add doctor time off",
      );

      // ── Doctor (appointments.view, manage_schedule, complete) ──
      await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', $1, true)`, doctorId);

      const doctorSchedules = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM doctor_schedules WHERE doctor_id = $1::uuid`, doctorId);
      check("doctor can read their own schedule", doctorSchedules[0].n === 1);

      await tx.$executeRawUnsafe(
        `INSERT INTO doctor_time_off (doctor_id, date, reason)
         VALUES ($1::uuid, '2027-01-08', 'Check leave')`,
        doctorId,
      );
      check("doctor can add their own time off", true);

      const doctorAppointments = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM appointments WHERE id = $1::uuid`, appointmentId);
      check("doctor can read appointments (own-queue scoping is enforced in the API service)", doctorAppointments[0].n === 1);

      // ── Marketing (no appointment permission at all) ──
      await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', $1, true)`, marketingId);

      const marketingAppointments = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM appointments`);
      check("marketing user sees 0 appointments under RLS", marketingAppointments[0].n === 0);
      const marketingSchedules = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM doctor_schedules`);
      check("marketing user sees 0 doctor schedules under RLS", marketingSchedules[0].n === 0);
      const marketingTimeOff = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM doctor_time_off`);
      check("marketing user sees 0 time-off rows under RLS", marketingTimeOff[0].n === 0);
      await expectFailure(
        tx,
        () =>
          tx.$executeRawUnsafe(
            `INSERT INTO appointments
               (patient_id, doctor_id, department_id, scheduled_date, start_time, end_time, duration, status, reason)
             VALUES ($1::uuid, $2::uuid, $3::uuid, '2027-01-09T00:00:00Z', '10:00', '10:30', 30, 'CONFIRMED', 'Not allowed')`,
            patientId,
            doctorId,
            departmentId,
          ),
        "marketing user cannot create an appointment",
      );

      // Back to owner to inspect catalog flags.
      await tx.$executeRawUnsafe(`RESET ROLE`);
      const rlsTables = await tx.$queryRawUnsafe(
        `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
         WHERE relname IN ('appointments', 'appointment_status_logs', 'doctor_schedules', 'doctor_schedule_breaks', 'doctor_time_off')
         ORDER BY relname`,
      );
      for (const row of rlsTables) {
        check(
          `RLS enabled and forced on ${row.relname}`,
          row.relrowsecurity === true && row.relforcerowsecurity === true,
        );
      }

      throw new Rollback("done");
    },
    { timeout: 30_000, maxWait: 5_000 },
  );
} catch (error) {
  if (!(error instanceof Rollback)) {
    failed = true;
    console.error("Appointments RLS check error:", error.message);
  }
} finally {
  await prisma.$disconnect();
}

console.log(failed ? "RESULT: FAILED" : "RESULT: PASSED (all changes rolled back)");
process.exit(failed ? 1 : 0);
