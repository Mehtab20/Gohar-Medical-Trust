import { formatDate, formatDateTime, formatCurrency, formatPhone } from "./utils";

export { formatDate, formatDateTime, formatCurrency, formatPhone };

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    active: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    inactive: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
    scheduled: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    requested: "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-400",
    pending_confirmation: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
    confirmed: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
    checked_in: "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400",
    rescheduled: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
    in_progress: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
    completed: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    cancelled: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
    no_show: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
    paid: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    partial_paid: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
    overdue: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
    draft: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
    ordered: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    sample_collected: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
    in_stock: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    low_stock: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
    out_of_stock: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
    received: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    image: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    video: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
    document: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
    general: "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400",
    system: "bg-slate-100 text-slate-800 dark:bg-slate-900/30 dark:text-slate-400",
    appointment: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    inventory: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
    hr: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
    marketing: "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-400",
  };
  return colors[status] ?? "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400";
}

export function getStatusLabel(status: string): string {
  if (status === "pending_confirmation") return "Pending confirmation";
  return status
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
