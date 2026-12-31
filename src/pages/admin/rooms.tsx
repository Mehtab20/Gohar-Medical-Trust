import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/data/status-badge";
import { Loader2, Plus, Bed } from "lucide-react";
import { motion } from "framer-motion";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  ROOM_TYPES,
  createRoom,
  getRoomStats,
  listDepartments,
  listRooms,
  roomTypeLabel,
  type ApiRoom,
} from "@/lib/api/departments";
import { getCurrentIdentity, hasPermission } from "@/lib/api/users";
import {
  toRoomInput,
  validateRoom,
  type FieldErrors,
  type RoomFormValues,
} from "@/lib/validation/departments";

const PAGE_SIZE = 100;

const emptyForm: RoomFormValues = {
  code: "",
  name: "",
  departmentId: "",
  type: "ward",
  floor: "",
  capacity: "1",
  dailyRate: "0",
};

export default function RoomsPage() {
  const queryClient = useQueryClient();

  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: getCurrentIdentity,
    retry: false,
  });
  const identity = identityQuery.data;
  const canView = hasPermission(identity, "departments.view");
  const canManage = hasPermission(identity, "departments.manage");

  const roomsQuery = useQuery({
    queryKey: ["rooms", { page: 1, pageSize: PAGE_SIZE }],
    queryFn: () => listRooms({ page: 1, pageSize: PAGE_SIZE }),
    enabled: canView,
  });
  const rooms = roomsQuery.data?.items ?? [];

  const departmentsQuery = useQuery({
    queryKey: ["departments", { includeInactive: false }],
    queryFn: () => listDepartments(),
    enabled: canView,
  });
  const departments = departmentsQuery.data ?? [];

  const statsQuery = useQuery({
    queryKey: ["rooms", "stats"],
    queryFn: () => getRoomStats(),
    enabled: canView,
  });
  const roomStats = statsQuery.data;

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<RoomFormValues>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");

  function setField<K extends keyof RoomFormValues>(key: K, value: RoomFormValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  const createMutation = useMutation({
    mutationFn: (values: RoomFormValues) => createRoom(toRoomInput(values)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["rooms"] }),
        queryClient.invalidateQueries({ queryKey: ["departments"] }),
      ]);
      toast.success("Room created");
      setForm(emptyForm);
      setFieldErrors({});
      setFormError("");
      setShowForm(false);
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not create the room."));
    },
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    const errors = validateRoom(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    createMutation.mutate(form);
  }

  const occupancyRate =
    roomStats && roomStats.totalCapacity > 0
      ? Math.round((roomStats.occupiedBeds / roomStats.totalCapacity) * 100)
      : 0;

  if (identityQuery.isLoading) {
    return (
      <PageContainer>
        <PageHeader title="Rooms & Beds" description="Manage hospital rooms, wards, and bed occupancy" />
        <div className="flex min-h-[30vh] items-center justify-center" role="status">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  if (identityQuery.isError || !canView) {
    return (
      <PageContainer>
        <PageHeader title="Rooms & Beds" description="Manage hospital rooms, wards, and bed occupancy" />
        <Card>
          <CardContent className="space-y-4 p-6">
            <p className="text-sm text-destructive" role="alert">
              {identityQuery.isError
                ? getApiErrorMessage(identityQuery.error, "Could not load your permissions.")
                : "You do not have permission to view rooms."}
            </p>
            {identityQuery.isError && (
              <Button variant="outline" onClick={() => identityQuery.refetch()}>
                Try again
              </Button>
            )}
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Rooms & Beds"
        description="Manage hospital rooms, wards, and bed occupancy"
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setFormError("");
                setShowForm(!showForm);
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> {showForm ? "Cancel" : "Add Room"}
            </Button>
          ) : undefined
        }
      />

      {roomStats && (
        <div className="mb-6 grid gap-4 sm:grid-cols-4">
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-primary">{roomStats.totalCapacity}</p>
              <p className="text-xs text-muted-foreground">Total Beds</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-green-600">{roomStats.available}</p>
              <p className="text-xs text-muted-foreground">Available Rooms</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-amber-600">{roomStats.occupied}</p>
              <p className="text-xs text-muted-foreground">Occupied Rooms</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-blue-600">{occupancyRate}%</p>
              <p className="text-xs text-muted-foreground">Occupancy Rate</p>
            </CardContent>
          </Card>
        </div>
      )}

      {showForm && canManage && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">New Room / Bed</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-3" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="room-code">Room Number *</Label>
                  <Input
                    id="room-code"
                    value={form.code}
                    onChange={(event) => setField("code", event.target.value)}
                    placeholder="W1-01"
                    aria-invalid={Boolean(fieldErrors.code)}
                  />
                  {fieldErrors.code && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.code}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-name">Room Name</Label>
                  <Input
                    id="room-name"
                    value={form.name}
                    onChange={(event) => setField("name", event.target.value)}
                    placeholder="Defaults to the room number"
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                  {fieldErrors.name && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-department">Department *</Label>
                  <NativeSelect
                    id="room-department"
                    value={form.departmentId}
                    onChange={(event) => setField("departmentId", event.target.value)}
                    aria-invalid={Boolean(fieldErrors.departmentId)}
                  >
                    <option value="">Select department</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </NativeSelect>
                  {fieldErrors.departmentId && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.departmentId}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-type">Room Type</Label>
                  <NativeSelect
                    id="room-type"
                    value={form.type}
                    onChange={(event) => setField("type", event.target.value)}
                  >
                    {ROOM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {roomTypeLabel(type)}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-floor">Floor</Label>
                  <Input
                    id="room-floor"
                    value={form.floor}
                    onChange={(event) => setField("floor", event.target.value)}
                    placeholder="1"
                    aria-invalid={Boolean(fieldErrors.floor)}
                  />
                  {fieldErrors.floor && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.floor}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-capacity">Capacity (beds)</Label>
                  <Input
                    id="room-capacity"
                    type="number"
                    min={1}
                    max={50}
                    value={form.capacity}
                    onChange={(event) => setField("capacity", event.target.value)}
                    aria-invalid={Boolean(fieldErrors.capacity)}
                  />
                  {fieldErrors.capacity && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.capacity}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-rate">Rate/Day (₨)</Label>
                  <Input
                    id="room-rate"
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.dailyRate}
                    onChange={(event) => setField("dailyRate", event.target.value)}
                    aria-invalid={Boolean(fieldErrors.dailyRate)}
                  />
                  {fieldErrors.dailyRate && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.dailyRate}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" size="sm" disabled={createMutation.isPending}>
                    {createMutation.isPending ? "Creating…" : "Create Room"}
                  </Button>
                </div>
                {formError && (
                  <p
                    className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive sm:col-span-3"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}
              </form>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <Card>
        <CardContent className="p-0">
          {roomsQuery.isLoading ? (
            <div className="flex justify-center py-12" role="status">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : roomsQuery.isError ? (
            <div className="space-y-3 py-12 text-center" role="alert">
              <p className="text-sm text-destructive">
                {getApiErrorMessage(roomsQuery.error, "Could not load rooms.")}
              </p>
              <Button variant="outline" size="sm" onClick={() => roomsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : rooms.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Bed className="h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-4 text-lg font-semibold">No rooms configured</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Add rooms and beds to manage occupancy.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {rooms.map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {roomsQuery.data && roomsQuery.data.total > rooms.length && (
        <p className="mt-4 text-sm text-muted-foreground">
          Showing {rooms.length} of {roomsQuery.data.total} rooms.
        </p>
      )}
    </PageContainer>
  );
}

function RoomCard({ room }: { room: ApiRoom }) {
  const rate = Number(room.dailyRate);

  return (
    <Card
      className={`overflow-hidden border-l-4 ${
        room.status === "available"
          ? "border-l-green-500"
          : room.status === "occupied"
            ? "border-l-red-500"
            : room.status === "maintenance"
              ? "border-l-amber-500"
              : "border-l-blue-500"
      }`}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-semibold">{room.name}</p>
            <p className="text-xs text-muted-foreground">
              {room.code} · {roomTypeLabel(room.type)}
            </p>
          </div>
          <StatusBadge status={room.status} />
        </div>
        <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
          {room.floor && <span>Floor {room.floor}</span>}
          {room.floor && <span>·</span>}
          <span>
            {room.occupiedBeds}/{room.capacity} beds
          </span>
        </div>
        {rate > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            ₨{rate.toLocaleString()}/day
          </p>
        )}
        <div className="mt-2 flex gap-1">
          <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                room.occupiedBeds === 0
                  ? "bg-green-500"
                  : room.occupiedBeds >= room.capacity
                    ? "bg-red-500"
                    : "bg-amber-500"
              }`}
              style={{
                width: `${room.capacity > 0 ? (room.occupiedBeds / room.capacity) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
