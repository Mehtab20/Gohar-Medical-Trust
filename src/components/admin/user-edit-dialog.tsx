import { useEffect, useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  setUserRoles,
  updateUser,
  type ApiRole,
  type ApiUser,
} from "@/lib/api/users";
import {
  toUpdateUserInput,
  validateProfile,
  validateRoleSelection,
  type FieldErrors,
} from "@/lib/validation/users";

interface UserEditDialogProps {
  user: ApiUser;
  roles: readonly ApiRole[];
  canManageProfile: boolean;
  canAssignRoles: boolean;
  canManageSuperAdmin: boolean;
  onClose: () => void;
}

export function UserEditDialog({
  user,
  roles,
  canManageProfile,
  canAssignRoles,
  canManageSuperAdmin,
  onClose,
}: UserEditDialogProps) {
  const queryClient = useQueryClient();
  const titleId = useId();
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [staffNumber, setStaffNumber] = useState(user.staffNumber ?? "");
  const [mfaRequired, setMfaRequired] = useState(user.mfaRequired);
  const [roleSlugs, setRoleSlugs] = useState<string[]>(user.roles.map((role) => role.slug));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const roleOptions = roles.filter((role) => role.slug !== "super_admin" || canManageSuperAdmin);

  const profileChanged =
    canManageProfile &&
    (fullName.trim() !== user.fullName ||
      phone.trim() !== (user.phone ?? "") ||
      staffNumber.trim() !== (user.staffNumber ?? "") ||
      mfaRequired !== user.mfaRequired);

  const rolesChanged =
    canAssignRoles &&
    [...roleSlugs].sort().join(",") !== user.roles.map((role) => role.slug).sort().join(",");

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (canManageProfile && profileChanged) {
        await updateUser(
          user.id,
          toUpdateUserInput({
            fullName,
            phone,
            staffNumber,
            mfaRequired,
          }),
        );
      }
      if (canAssignRoles && rolesChanged) {
        await setUserRoles(user.id, roleSlugs);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
      ]);
      toast.success("User updated");
      onClose();
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not update the user."));
    },
  });

  function toggleRole(slug: string) {
    setRoleSlugs((current) =>
      current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug],
    );
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    setFormError("");

    const nextErrors: FieldErrors = {};
    if (canManageProfile) {
      Object.assign(nextErrors, validateProfile({ fullName, phone, staffNumber }));
    }
    if (canAssignRoles) {
      Object.assign(nextErrors, validateRoleSelection(roleSlugs));
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    if (!profileChanged && !rolesChanged) {
      onClose();
      return;
    }

    saveMutation.mutate();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border bg-card p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5">
          <h2 id={titleId} className="text-lg font-semibold">
            Edit user
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {user.email}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {canManageProfile && (
            <>
              <div className="space-y-2">
                <Label htmlFor="edit-full-name">Full name *</Label>
                <Input
                  id="edit-full-name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  aria-invalid={Boolean(errors.fullName)}
                  aria-describedby={errors.fullName ? "edit-full-name-error" : undefined}
                />
                {errors.fullName && (
                  <p id="edit-full-name-error" className="text-sm text-destructive" role="alert">
                    {errors.fullName}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-phone">Phone</Label>
                  <Input
                    id="edit-phone"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="Optional"
                    aria-invalid={Boolean(errors.phone)}
                  />
                  {errors.phone && (
                    <p className="text-sm text-destructive" role="alert">
                      {errors.phone}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-staff-number">Staff number</Label>
                  <Input
                    id="edit-staff-number"
                    value={staffNumber}
                    onChange={(event) => setStaffNumber(event.target.value)}
                    placeholder="Optional"
                    aria-invalid={Boolean(errors.staffNumber)}
                  />
                  {errors.staffNumber && (
                    <p className="text-sm text-destructive" role="alert">
                      {errors.staffNumber}
                    </p>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4"
                  checked={mfaRequired}
                  onChange={(event) => setMfaRequired(event.target.checked)}
                />
                <span>
                  <span className="font-medium">Require multi-factor authentication</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    The policy flag is saved for this account.
                  </span>
                </span>
              </label>
            </>
          )}

          {canAssignRoles && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Roles *</legend>
              <p className="text-xs text-muted-foreground">
                The selected set replaces the current roles. You cannot change your own roles.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {roleOptions.map((role) => (
                  <label
                    key={role.slug}
                    className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={roleSlugs.includes(role.slug)}
                      onChange={() => toggleRole(role.slug)}
                    />
                    <span>
                      <span className="font-medium">{role.name}</span>
                      {role.description && (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {role.description}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {errors.roleSlugs && (
                <p className="text-sm text-destructive" role="alert">
                  {errors.roleSlugs}
                </p>
              )}
            </fieldset>
          )}

          {formError && (
            <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
