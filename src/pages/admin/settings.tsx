import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ensureDefaultSettings, getSettings, updateSettings, type HospitalSettings } from "@/lib/api/admin";
import { hasPermission } from "@/lib/api/users";
import { useIdentity } from "@/hooks/use-identity";
import { Settings } from "lucide-react";

const defaults: HospitalSettings = {
  hospitalName: "Gohar Hospital & Trust",
  tagline: "Compassionate care for Buner, 24/7",
  phone: "",
  email: "",
  address: "",
  currency: "PKR",
  taxPercent: 0,
  appointmentSlotMinutes: 30,
  lowStockThreshold: 10,
  invoicePrefix: "INV",
};

export default function AdminSettingsPage() {
  const identity = useIdentity();
  const allowed = hasPermission(identity, "system.settings.manage");
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: getSettings,
    enabled: allowed,
    retry: false,
  });
  const settings = settingsQuery.data;

  const ensureMutation = useMutation({
    mutationFn: ensureDefaultSettings,
    onSuccess: (created) => {
      queryClient.setQueryData(["admin", "settings"], created);
      toast.success("Default settings created");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not create settings"),
  });

  const saveMutation = useMutation({
    mutationFn: updateSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(["admin", "settings"], saved);
      setError("");
      toast.success("Settings saved");
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save settings."),
  });

  const [form, setForm] = useState<HospitalSettings>(defaults);
  const [error, setError] = useState("");

  useEffect(() => {
    if (settings) {
      setForm({
        hospitalName: settings.hospitalName,
        tagline: settings.tagline,
        phone: settings.phone,
        email: settings.email,
        address: settings.address,
        currency: settings.currency,
        taxPercent: settings.taxPercent,
        appointmentSlotMinutes: settings.appointmentSlotMinutes,
        lowStockThreshold: settings.lowStockThreshold,
        invoicePrefix: settings.invoicePrefix,
      });
    }
  }, [settings]);

  function set<K extends keyof HospitalSettings>(key: K, value: HospitalSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    saveMutation.mutate(form);
  }

  if (!allowed) {
    return (
      <PageContainer>
        <PageHeader title="Hospital Settings" description="Identity, contact details, and defaults" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view or change hospital settings. Ask a Super Admin.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Hospital Settings" description="Identity, contact details, and defaults" />

      {settingsQuery.isError ? (
        <Card className="border-destructive/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span role="alert">
              {settingsQuery.error instanceof Error
                ? settingsQuery.error.message
                : "Could not load settings."}
            </span>
            <Button size="sm" variant="outline" onClick={() => settingsQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : settingsQuery.isLoading ? (
        <div className="flex min-h-[30vh] items-center justify-center" role="status">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : settingsQuery.isSuccess && settings === null ? (
        <Card>
          <CardContent className="space-y-3 p-6">
            <p className="text-sm text-muted-foreground">
              No settings saved yet. Create the default record, then edit it.
            </p>
            <Button disabled={ensureMutation.isPending} onClick={() => ensureMutation.mutate()}>
              {ensureMutation.isPending ? "Creating…" : "Create default settings"}
            </Button>
          </CardContent>
        </Card>
      ) : settings ? (
        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Settings className="h-4 w-4 text-primary" /> Hospital identity
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="hospitalName">Hospital name *</Label>
                <Input id="hospitalName" value={form.hospitalName} onChange={(e) => set("hospitalName", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tagline">Tagline</Label>
                <Input id="tagline" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="address">Address</Label>
                <Textarea id="address" rows={2} value={form.address} onChange={(e) => set("address", e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Defaults</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="currency">Currency</Label>
                <Input id="currency" value={form.currency} onChange={(e) => set("currency", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tax">Default tax (%)</Label>
                <Input id="tax" type="number" min={0} max={100} value={form.taxPercent} onChange={(e) => set("taxPercent", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="slot">Appointment slot (minutes)</Label>
                <Input id="slot" type="number" min={5} value={form.appointmentSlotMinutes} onChange={(e) => set("appointmentSlotMinutes", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lowStock">Low stock threshold</Label>
                <Input id="lowStock" type="number" min={0} value={form.lowStockThreshold} onChange={(e) => set("lowStockThreshold", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prefix">Invoice prefix</Label>
                <Input id="prefix" value={form.invoicePrefix} onChange={(e) => set("invoicePrefix", e.target.value)} />
              </div>
            </CardContent>
          </Card>

          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

          <Button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving…" : "Save settings"}
          </Button>
        </form>
      ) : null}
    </PageContainer>
  );
}
