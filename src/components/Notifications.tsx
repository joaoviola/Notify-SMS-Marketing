
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Bell, Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getNotifications } from "@/services/supabaseApi";
import { NotificationForm } from "./NotificationForm";
import { NotificationsList } from "./NotificationsList";

export function Notifications() {
  const [isCreating, setIsCreating] = useState(false);

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: getNotifications,
    refetchInterval: 30000,
  });

  const handleSuccess = () => {
    setIsCreating(false);
  };

  const handleCancel = () => {
    setIsCreating(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Notificações</h1>
          <p className="text-gray-600 mt-1">Crie e gerencie notificações curtas e diretas</p>
        </div>
        <Button onClick={() => setIsCreating(true)} className="bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700">
          <Plus className="h-4 w-4 mr-2" />
          Nova Notificação
        </Button>
      </div>

      {isCreating && (
        <NotificationForm onSuccess={handleSuccess} onCancel={handleCancel} />
      )}

      <NotificationsList notifications={notifications} isLoading={isLoading} />
    </div>
  );
}
