
import React from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { BrandProvider } from "@/hooks/useBrand";
import Index from "./pages/Index";
import { Auth } from "./components/Auth";
import { CreateSuperAdmin } from "./components/CreateSuperAdmin";
import NotFound from "./pages/NotFound";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import PublicFunnelForm from "./pages/PublicFunnelForm";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 5,
      refetchOnWindowFocus: false,
    },
  },
});

function AppContent() {
  const { user, isLoading } = useAuth();

  // Verificar se existe algum super admin no sistema via RPC segura
  const {
    data: hasSuperAdmin,
    isLoading: checkingAdmin,
    isError: checkAdminError,
    error: checkAdminErrorObj,
    refetch: refetchSuperAdmin,
  } = useQuery({
    queryKey: ['check-super-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('has_super_admin');

      if (error) {
        console.error('Error checking super admin:', error);
        throw error;
      }

      return Boolean(data);
    },
    enabled: !isLoading && !user,
    retry: 1,
  });

  if (isLoading || checkingAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-gray-600">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user && checkAdminError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50 p-4">
        <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-6 text-center space-y-4">
          <h2 className="text-xl font-bold text-red-600">Erro de conexão com o banco de dados</h2>
          <p className="text-sm text-gray-600">
            Não foi possível verificar o estado do sistema no Supabase ({(checkAdminErrorObj as Error | null)?.message || 'Falha de rede'}).
          </p>
          <button
            onClick={() => refetchSuperAdmin()}
            className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  // Se não há usuário logado e não há super admin, mostrar formulário de criação
  if (!user && hasSuperAdmin === false) {
    return <CreateSuperAdmin />;
  }

  // Se não há usuário logado mas existe super admin, mostrar login
  if (!user) {
    return <Auth />;
  }

  return (
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function App() {
  return (
    <ErrorBoundary area="a aplicação">
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            {/*
              O formulario de um funil e público: fica fora do AuthProvider e do
              gate de login, para que qualquer pessoa com o link consiga abrir.
            */}
            <Route path="/f/:slug" element={<PublicFunnelForm />} />
            <Route
              path="*"
              element={
                <AuthProvider>
                  <BrandProvider>
                    <AppContent />
                  </BrandProvider>
                </AuthProvider>
              }
            />
          </Routes>
          <Toaster />
          <Sonner />
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
