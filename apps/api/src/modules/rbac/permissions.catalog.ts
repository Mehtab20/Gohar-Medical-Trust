/**
 * The permission catalogue is the single source of truth for authorization.
 * Keys follow `<module>.<action>`. The database seed and the API both import
 * this list, so a new permission cannot exist in only one place.
 */
export interface PermissionDefinition {
  key: string;
  module: string;
  description: string;
}

const definition = (module: string, action: string, description: string): PermissionDefinition => ({
  key: `${module}.${action}`,
  module,
  description,
});

export const PERMISSIONS = [
  // Patients
  definition("patients", "view", "View patient demographics and search records"),
  definition("patients", "create", "Register a new patient"),
  definition("patients", "update", "Change patient details"),
  definition("patients", "delete", "Archive a patient record"),

  // Appointments
  definition("appointments", "view", "View appointment schedules"),
  definition("appointments", "create", "Book an appointment"),
  definition("appointments", "update", "Change appointment details and workflow status"),
  definition("appointments", "confirm", "Confirm a requested or pending appointment"),
  definition("appointments", "cancel", "Cancel an appointment"),
  definition("appointments", "reschedule", "Move an appointment to another date, time or doctor"),
  definition("appointments", "checkin", "Check a patient in for an appointment"),
  definition("appointments", "complete", "Complete a consultation"),
  definition("appointments", "manage_schedule", "Configure doctor working hours, breaks and time off"),

  // Medical records
  definition("medical_records", "view", "Read clinical notes and vitals"),
  definition("medical_records", "create", "Write a clinical note"),
  definition("medical_records", "update", "Amend a clinical note"),
  definition("medical_records", "view_confidential", "Read records marked confidential"),

  // ADT
  definition("adt", "view", "View admissions, beds and ward state"),
  definition("adt", "admit", "Admit a patient"),
  definition("adt", "discharge", "Discharge a patient"),
  definition("adt", "transfer", "Transfer a patient between beds"),

  // Laboratory
  definition("laboratory", "view", "View lab orders and results"),
  definition("laboratory", "create", "Order a lab test"),
  definition("laboratory", "collect_sample", "Record sample collection"),
  definition("laboratory", "enter_result", "Enter a lab result"),
  definition("laboratory", "verify_result", "Verify and release a lab result"),

  // Radiology
  definition("radiology", "view", "View imaging orders and reports"),
  definition("radiology", "create", "Order an imaging study"),
  definition("radiology", "perform", "Record a performed study"),
  definition("radiology", "report", "Write a radiology report"),

  // Pharmacy
  definition("pharmacy", "view", "View prescriptions and stock"),
  definition("pharmacy", "prescribe", "Write a prescription"),
  definition("pharmacy", "dispense", "Dispense medication"),
  definition("pharmacy", "manage_stock", "Adjust pharmacy stock"),

  // Billing
  definition("billing", "view", "View invoices and payments"),
  definition("billing", "create", "Create an invoice"),
  definition("billing", "record_payment", "Record a payment"),
  definition("billing", "refund", "Issue a refund"),
  definition("billing", "manage_insurance", "Handle insurance claims"),

  // Inventory
  definition("inventory", "view", "View stock and suppliers"),
  definition("inventory", "manage_items", "Create and edit items"),
  definition("inventory", "move_stock", "Record stock movements"),
  definition("inventory", "manage_suppliers", "Create and edit suppliers"),

  // Procurement
  definition("procurement", "view", "View purchase orders"),
  definition("procurement", "manage", "Create and edit purchase orders"),
  definition("procurement", "receive", "Mark ordered stock as received into inventory"),

  // Notifications
  definition("notifications", "send", "Send notifications to other users"),

  // Staff and HR
  definition("staff", "view", "View the staff directory"),
  definition("staff", "manage", "Create and edit staff profiles"),
  definition("hr", "view", "View rota and attendance"),
  definition("hr", "manage", "Edit rota and attendance"),

  // Reports
  definition("reports", "view", "View operational and financial reports"),
  definition("reports", "export", "Export report data"),

  // Marketing and website content (no clinical access)
  definition("marketing", "view", "View the marketing dashboard and website content"),
  definition("marketing", "manage", "Create and edit website pages, articles and campaigns"),
  definition("marketing", "publish", "Publish website pages and articles"),
  definition("marketing", "leads", "Work with public website leads and inquiries"),

  // Administration
  definition("users", "view", "View user accounts"),
  definition("users", "manage", "Create, deactivate and edit users"),
  definition("users", "assign_roles", "Change role assignments"),
  definition("departments", "view", "View departments and rooms"),
  definition("departments", "manage", "Create and edit departments and rooms"),
  definition("system", "settings.manage", "Change hospital settings"),
  definition("audit_logs", "view", "Read the audit trail"),
  definition("break_glass", "request", "Request emergency access"),
  definition("break_glass", "review", "Review emergency access after the event"),
] as const;

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export interface RoleDefinition {
  slug: string;
  name: string;
  description: string;
  rank: number;
  /** `*` grants every permission. Reserved for the super admin. */
  permissions: readonly string[] | "*";
}

/**
 * Role matrix. It reproduces the modules that exist in the Convex prototype
 * and adds the two roles the hospital needs (ward warden, inventory manager).
 * Clinical roles get read access to patient identity but not to billing.
 */
export const ROLES: readonly RoleDefinition[] = [
  {
    slug: "super_admin",
    name: "Super Administrator",
    description: "Full control of the platform, including roles and settings",
    rank: 100,
    permissions: "*",
  },
  {
    slug: "admin",
    name: "Hospital Administrator",
    description: "Operational management without platform configuration",
    rank: 90,
    permissions: [
      "patients.view",
      "patients.create",
      "patients.update",
      "patients.delete",
      "appointments.view",
      "appointments.create",
      "appointments.update",
      "appointments.confirm",
      "appointments.cancel",
      "appointments.reschedule",
      "appointments.checkin",
      "appointments.complete",
      "appointments.manage_schedule",
      "medical_records.view",
      "medical_records.view_confidential",
      "adt.view",
      "adt.admit",
      "adt.discharge",
      "adt.transfer",
      "laboratory.view",
      "radiology.view",
      "pharmacy.view",
      "billing.view",
      "billing.create",
      "billing.record_payment",
      "billing.manage_insurance",
      "inventory.view",
      "inventory.manage_items",
      "inventory.move_stock",
      "inventory.manage_suppliers",
      "procurement.view",
      "procurement.manage",
      "procurement.receive",
      "notifications.send",
      "staff.view",
      "staff.manage",
      "hr.view",
      "hr.manage",
      "reports.view",
      "reports.export",
      "users.view",
      "users.manage",
      "departments.view",
      "departments.manage",
      "audit_logs.view",
    ],
  },
  {
    slug: "doctor",
    name: "Doctor",
    description: "Clinical care, orders and clinical documentation",
    rank: 70,
    permissions: [
      "patients.view",
      "patients.create",
      "patients.update",
      "appointments.view",
      "appointments.create",
      "appointments.update",
      "appointments.confirm",
      "appointments.cancel",
      "appointments.reschedule",
      "appointments.checkin",
      "appointments.complete",
      "appointments.manage_schedule",
      "medical_records.view",
      "medical_records.create",
      "medical_records.update",
      "medical_records.view_confidential",
      "adt.view",
      "adt.admit",
      "adt.discharge",
      "adt.transfer",
      "laboratory.view",
      "laboratory.create",
      "radiology.view",
      "radiology.create",
      "pharmacy.view",
      "pharmacy.prescribe",
      "billing.view",
      "inventory.view",
      "staff.view",
      "reports.view",
      "break_glass.request",
    ],
  },
  {
    slug: "nurse",
    name: "Nurse",
    description: "Ward care, vitals and medication administration",
    rank: 60,
    permissions: [
      "patients.view",
      "patients.create",
      "patients.update",
      "appointments.view",
      "appointments.create",
      "appointments.update",
      "appointments.checkin",
      "medical_records.view",
      "medical_records.create",
      "medical_records.update",
      "adt.view",
      "adt.admit",
      "adt.transfer",
      "laboratory.view",
      "laboratory.collect_sample",
      "radiology.view",
      "pharmacy.view",
      "pharmacy.dispense",
      "inventory.view",
      "staff.view",
      "break_glass.request",
    ],
  },
  {
    slug: "ward_warden",
    name: "Ward Warden",
    description: "Bed allocation and ward occupancy",
    rank: 55,
    permissions: [
      "patients.view",
      "adt.view",
      "adt.admit",
      "adt.discharge",
      "adt.transfer",
      "departments.view",
      "staff.view",
    ],
  },
  {
    slug: "receptionist",
    name: "Receptionist",
    description: "Registration, appointments and front desk billing",
    rank: 50,
    permissions: [
      "patients.view",
      "patients.create",
      "patients.update",
      "appointments.view",
      "appointments.create",
      "appointments.update",
      "appointments.confirm",
      "appointments.cancel",
      "appointments.reschedule",
      "appointments.checkin",
      "billing.view",
      "billing.create",
      "billing.record_payment",
      "staff.view",
    ],
  },
  {
    slug: "pharmacist",
    name: "Pharmacist",
    description: "Dispensing and pharmacy stock",
    rank: 50,
    permissions: [
      "patients.view",
      "pharmacy.view",
      "pharmacy.dispense",
      "pharmacy.manage_stock",
      "inventory.view",
      "inventory.manage_items",
      "inventory.move_stock",
      "inventory.manage_suppliers",
      "staff.view",
    ],
  },
  {
    slug: "lab_technician",
    name: "Laboratory Technician",
    description: "Sample handling and result entry",
    rank: 45,
    permissions: [
      "patients.view",
      "laboratory.view",
      "laboratory.collect_sample",
      "laboratory.enter_result",
      "inventory.view",
      "inventory.move_stock",
      "staff.view",
    ],
  },
  {
    slug: "radiologist",
    name: "Radiologist",
    description: "Imaging performance and reporting",
    rank: 55,
    permissions: ["patients.view", "radiology.view", "radiology.perform", "radiology.report", "staff.view"],
  },
  {
    slug: "billing_staff",
    name: "Billing Officer",
    description: "Invoices, payments and insurance claims",
    rank: 45,
    permissions: [
      "patients.view",
      "billing.view",
      "billing.create",
      "billing.record_payment",
      "billing.refund",
      "billing.manage_insurance",
      "appointments.view",
      "reports.view",
      "staff.view",
    ],
  },
  {
    slug: "inventory_manager",
    name: "Inventory Manager",
    description: "Stock, suppliers and procurement",
    rank: 55,
    permissions: [
      "inventory.view",
      "inventory.manage_items",
      "inventory.move_stock",
      "inventory.manage_suppliers",
      "procurement.view",
      "procurement.manage",
      "procurement.receive",
      "pharmacy.view",
      "departments.view",
      "reports.view",
      "staff.view",
    ],
  },
  {
    slug: "hr",
    name: "HR Officer",
    description: "Staff records, rota and attendance",
    rank: 50,
    permissions: ["staff.view", "staff.manage", "hr.view", "hr.manage", "users.view", "reports.view"],
  },
  {
    slug: "marketing",
    name: "Marketing Officer",
    description: "Website content, campaigns and leads. No access to clinical records",
    rank: 40,
    permissions: ["marketing.view", "marketing.manage", "marketing.publish", "marketing.leads"],
  },
] as const;

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEYS.includes(value);
}
