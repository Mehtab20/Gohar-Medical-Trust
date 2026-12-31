import type { Role } from "@/lib/constants";
import type { ApiIdentity } from "@/lib/api/users";

type Action = "c" | "r" | "u" | "d";
type CrudString = string;

const PERMISSIONS: Record<string, Partial<Record<Role, CrudString>>> = {
  dashboard: {
    super_admin: "crud",
    admin: "crud",
    doctor: "r",
    nurse: "r",
    receptionist: "r",
    pharmacist: "r",
    lab_technician: "r",
    radiologist: "r",
    billing_staff: "r",
    hr: "r",
  },
  patients: {
    super_admin: "crud",
    admin: "crud",
    doctor: "crud",
    nurse: "cru",
    receptionist: "cru",
    pharmacist: "r",
    lab_technician: "r",
    radiologist: "r",
    billing_staff: "r",
  },
  appointments: {
    super_admin: "crud",
    admin: "crud",
    doctor: "crud",
    nurse: "cru",
    receptionist: "crud",
  },
  medicalRecords: {
    super_admin: "crud",
    admin: "crud",
    doctor: "crud",
    nurse: "crud",
    receptionist: "r",
    pharmacist: "r",
    lab_technician: "r",
    radiologist: "r",
  },
  billing: {
    super_admin: "crud",
    admin: "crud",
    billing_staff: "crud",
    receptionist: "r",
  },
  pharmacy: {
    super_admin: "crud",
    admin: "crud",
    doctor: "cru",
    pharmacist: "crud",
  },
  lab: {
    super_admin: "crud",
    admin: "crud",
    doctor: "cru",
    lab_technician: "crud",
  },
  radiology: {
    super_admin: "crud",
    admin: "crud",
    doctor: "cru",
    radiologist: "crud",
  },
  inventory: {
    super_admin: "crud",
    admin: "crud",
    pharmacist: "cru",
    lab_technician: "cru",
    nurse: "r",
  },
  procurement: {
    super_admin: "crud",
    admin: "crud",
    inventory_manager: "crud",
  },
  notifications: {
    super_admin: "crud",
    admin: "crud",
  },
  staff: {
    super_admin: "crud",
    admin: "cru",
    hr: "crud",
    doctor: "r",
    nurse: "r",
    pharmacist: "r",
    lab_technician: "r",
    radiologist: "r",
    billing_staff: "r",
    receptionist: "r",
  },
  hr: {
    super_admin: "crud",
    admin: "cru",
    hr: "crud",
  },
  reports: {
    super_admin: "crud",
    admin: "crud",
    doctor: "r",
    nurse: "r",
    receptionist: "r",
    pharmacist: "r",
    lab_technician: "r",
    radiologist: "r",
    billing_staff: "r",
    hr: "r",
  },
  admin: {
    super_admin: "crud",
    admin: "cru",
  },
  auditLogs: {
    super_admin: "crud",
    admin: "r",
  },
  marketing: {
    super_admin: "crud",
    admin: "crud",
    marketing: "crud",
  },
} as const;

export function hasPermission(
  role: Role,
  module: keyof typeof PERMISSIONS,
  action: Action,
): boolean {
  const modulePerms = PERMISSIONS[module]?.[role];
  if (!modulePerms) return false;
  return modulePerms.includes(action);
}

export function canAccess(
  role: Role | undefined,
  module: keyof typeof PERMISSIONS,
  action: Action = "r",
): boolean {
  if (!role) return false;
  return hasPermission(role, module, action);
}

/**
 * The API permission that opens each navigation module. `null` means every
 * signed-in account may open the module.
 */
const MODULE_VIEW_PERMISSIONS: Record<string, string | null> = {
  dashboard: null,
  patients: "patients.view",
  adt: "adt.view",
  appointments: "appointments.view",
  medicalRecords: "medical_records.view",
  billing: "billing.view",
  pharmacy: "pharmacy.view",
  lab: "laboratory.view",
  radiology: "radiology.view",
  inventory: "inventory.view",
  procurement: "procurement.view",
  notifications: null,
  staff: "staff.view",
  hr: "hr.view",
  reports: "reports.view",
  admin: "users.view",
  auditLogs: "audit_logs.view",
  marketing: "marketing.view",
};

/** Checks one permission key from the API identity. */
export function canUse(identity: ApiIdentity | undefined, permissionKey: string): boolean {
  return identity?.permissions.includes(permissionKey) ?? false;
}

/** True when the account may open this navigation module. */
export function canViewModule(identity: ApiIdentity | undefined, module: string): boolean {
  if (!identity) return false;
  const required = MODULE_VIEW_PERMISSIONS[module];
  if (required === undefined) return false;
  if (required === null) return true;
  return identity.permissions.includes(required);
}

export function getModuleRoles(module: keyof typeof PERMISSIONS): Role[] {
  const modulePerms = PERMISSIONS[module];
  if (!modulePerms) return [];
  return (Object.entries(modulePerms) as [string, string | undefined][])
    .filter(([, perms]) => perms && perms.length > 0)
    .map(([role]) => role as Role);
}
