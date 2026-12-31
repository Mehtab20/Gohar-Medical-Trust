import { Routes, Route, Navigate } from "react-router-dom";
import { useAuthContext } from "@/providers/auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import AuthPage from "@/pages/auth";
import DashboardPage from "@/pages/dashboard";
import PatientsPage from "@/pages/patients";
import NewPatientPage from "@/pages/patients/new";
import EditPatientPage from "@/pages/patients/edit";
import PatientDetailPage from "@/pages/patients/[patientId]";
import AppointmentsPage from "@/pages/appointments";
import NewAppointmentPage from "@/pages/appointments/new";
import AppointmentDetailPage from "@/pages/appointments/[appointmentId]";
import AppointmentSchedulePage from "@/pages/appointments/schedule";
import DepartmentsPage from "@/pages/admin/departments";
import RoomsPage from "@/pages/admin/rooms";
import AdminPage from "@/pages/admin";
import AdminUsersPage from "@/pages/admin/users";
import AdminSettingsPage from "@/pages/admin/settings";
import AuditLogPage from "@/pages/admin/audit-log";
import WardOverviewPage from "@/pages/adt";
import AdmitPatientPage from "@/pages/patients/admit";
import MedicalRecordsPage from "@/pages/medical-records";
import NewMedicalRecordPage from "@/pages/medical-records/new";
import MedicalRecordDetailPage from "@/pages/medical-records/[recordId]";
import LabPage from "@/pages/lab";
import NewLabOrderPage from "@/pages/lab/new";
import LabOrderDetailPage from "@/pages/lab/[orderId]";
import RadiologyPage from "@/pages/radiology";
import NewRadiologyOrderPage from "@/pages/radiology/new";
import RadiologyOrderDetailPage from "@/pages/radiology/[orderId]";
import PharmacyPage from "@/pages/pharmacy";
import NewPrescriptionPage from "@/pages/pharmacy/new";
import PrescriptionDetailPage from "@/pages/pharmacy/[prescriptionId]";
import BillingPage from "@/pages/billing";
import NewInvoicePage from "@/pages/billing/new";
import InvoiceDetailPage from "@/pages/billing/[invoiceId]";
import InventoryPage from "@/pages/inventory";
import NewInventoryItemPage from "@/pages/inventory/new";
import InventoryItemPage from "@/pages/inventory/[itemId]";
import StaffPage from "@/pages/staff";
import NewStaffPage from "@/pages/staff/new";
import StaffDetailPage from "@/pages/staff/[staffId]";
import HrPage from "@/pages/hr";
import ReportsPage from "@/pages/reports";
import MarketingPage from "@/pages/marketing";
import NotificationsPage from "@/pages/notifications";
import ProcurementPage from "@/pages/procurement";
import PublicSitePage from "@/pages/site";
import NotFoundPage from "@/pages/not-found";

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAuthContext();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const returnTo = window.location.pathname + window.location.search;
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicSitePage />} />
      <Route path="/site" element={<PublicSitePage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />

        <Route path="/patients" element={<PatientsPage />} />
        <Route path="/patients/new" element={<NewPatientPage />} />
        <Route path="/patients/admit" element={<AdmitPatientPage />} />
        <Route path="/patients/:patientId/edit" element={<EditPatientPage />} />
        <Route path="/patients/:patientId" element={<PatientDetailPage />} />

        <Route path="/appointments" element={<AppointmentsPage />} />
        <Route path="/appointments/new" element={<NewAppointmentPage />} />
        <Route path="/appointments/schedule" element={<AppointmentSchedulePage />} />
        <Route path="/appointments/:appointmentId" element={<AppointmentDetailPage />} />

        <Route path="/adt" element={<WardOverviewPage />} />

        <Route path="/medical-records" element={<MedicalRecordsPage />} />
        <Route path="/medical-records/new" element={<NewMedicalRecordPage />} />
        <Route path="/medical-records/:recordId" element={<MedicalRecordDetailPage />} />

        <Route path="/lab" element={<LabPage />} />
        <Route path="/lab/new" element={<NewLabOrderPage />} />
        <Route path="/lab/:orderId" element={<LabOrderDetailPage />} />

        <Route path="/radiology" element={<RadiologyPage />} />
        <Route path="/radiology/new" element={<NewRadiologyOrderPage />} />
        <Route path="/radiology/:orderId" element={<RadiologyOrderDetailPage />} />

        <Route path="/pharmacy" element={<PharmacyPage />} />
        <Route path="/pharmacy/new" element={<NewPrescriptionPage />} />
        <Route path="/pharmacy/:prescriptionId" element={<PrescriptionDetailPage />} />

        <Route path="/billing" element={<BillingPage />} />
        <Route path="/billing/new" element={<NewInvoicePage />} />
        <Route path="/billing/:invoiceId" element={<InvoiceDetailPage />} />

        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/inventory/new" element={<NewInventoryItemPage />} />
        <Route path="/inventory/:itemId" element={<InventoryItemPage />} />

        <Route path="/staff" element={<StaffPage />} />
        <Route path="/staff/new" element={<NewStaffPage />} />
        <Route path="/staff/:staffId" element={<StaffDetailPage />} />

        <Route path="/hr" element={<HrPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/marketing" element={<MarketingPage />} />
        <Route path="/procurement" element={<ProcurementPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />

        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/departments" element={<DepartmentsPage />} />
        <Route path="/admin/rooms" element={<RoomsPage />} />
        <Route path="/admin/settings" element={<AdminSettingsPage />} />
        <Route path="/admin/audit-log" element={<AuditLogPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
