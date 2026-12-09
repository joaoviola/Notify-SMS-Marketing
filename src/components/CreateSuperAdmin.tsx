
import { CreateSuperAdminForm } from "./CreateSuperAdminForm";
import { useCreateSuperAdmin } from "@/hooks/useCreateSuperAdmin";

export function CreateSuperAdmin() {
  const { createSuperAdmin, isLoading } = useCreateSuperAdmin();

  return (
    <CreateSuperAdminForm 
      onSubmit={createSuperAdmin}
      isLoading={isLoading}
    />
  );
}
