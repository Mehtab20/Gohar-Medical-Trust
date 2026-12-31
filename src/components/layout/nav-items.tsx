import {
  LayoutDashboard,
  Users,
  Calendar,
  ClipboardList,
  Receipt,
  Pill,
  FlaskConical,
  Scan,
  Package,
  UserCog,
  Clock,
  FileBarChart,
  Shield,
  Settings,
  BedDouble,
  Megaphone,
  ShoppingCart,
  Bell,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: React.ReactNode;
  module: string;
  keywords?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: <LayoutDashboard />, module: "dashboard", keywords: "home overview" },
    ],
  },
  {
    label: "Patient care",
    items: [
      { title: "Patients", href: "/patients", icon: <Users />, module: "patients", keywords: "patient record mrn registration" },
      { title: "Wards (ADT)", href: "/adt", icon: <BedDouble />, module: "adt", keywords: "admission discharge bed transfer ward" },
      { title: "Appointments", href: "/appointments", icon: <Calendar />, module: "appointments", keywords: "booking schedule clinic" },
      { title: "Medical Records", href: "/medical-records", icon: <ClipboardList />, module: "medicalRecords", keywords: "chart notes history ehr" },
    ],
  },
  {
    label: "Diagnostics & pharmacy",
    items: [
      { title: "Lab", href: "/lab", icon: <FlaskConical />, module: "lab", keywords: "laboratory tests results" },
      { title: "Radiology", href: "/radiology", icon: <Scan />, module: "radiology", keywords: "imaging x-ray scan" },
      { title: "Pharmacy", href: "/pharmacy", icon: <Pill />, module: "pharmacy", keywords: "prescription medicine drugs" },
    ],
  },
  {
    label: "Operations",
    items: [
      { title: "Billing", href: "/billing", icon: <Receipt />, module: "billing", keywords: "invoice payment finance" },
      { title: "Inventory", href: "/inventory", icon: <Package />, module: "inventory", keywords: "stock items suppliers" },
      { title: "Procurement", href: "/procurement", icon: <ShoppingCart />, module: "procurement", keywords: "purchase order supplier" },
      { title: "Staff", href: "/staff", icon: <UserCog />, module: "staff", keywords: "employees doctors nurses" },
      { title: "HR", href: "/hr", icon: <Clock />, module: "hr", keywords: "attendance leave payroll" },
      { title: "Reports", href: "/reports", icon: <FileBarChart />, module: "reports", keywords: "analytics statistics" },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Marketing", href: "/marketing", icon: <Megaphone />, module: "marketing", keywords: "website cms campaigns leads media" },
      { title: "Notifications", href: "/notifications", icon: <Bell />, module: "notifications", keywords: "messages alerts inbox" },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "Admin", href: "/admin", icon: <Shield />, module: "admin", keywords: "users roles departments rooms audit settings" },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = {
  title: "Settings",
  href: "/admin/settings",
  icon: <Settings />,
  module: "admin",
  keywords: "settings configuration",
};
