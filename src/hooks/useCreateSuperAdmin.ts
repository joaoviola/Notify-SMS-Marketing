
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface CreateSuperAdminData {
  email: string;
  password: string;
  fullName: string;
  companyName: string;
}

export function useCreateSuperAdmin() {
  const [isLoading, setIsLoading] = useState(false);
  const queryClient = useQueryClient();

  const createSuperAdmin = async (formData: CreateSuperAdminData) => {
    if (!formData.email || !formData.password || !formData.fullName) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }

    setIsLoading(true);

    try {

      // Verificar se já existe um super admin ativo via RPC segura
      const { data: hasSuperAdmin, error: checkError } = await supabase.rpc('has_super_admin');

      if (checkError) {
        console.error('Erro ao verificar super admin existente:', checkError);
        toast.error(`Erro ao verificar sistema: ${checkError.message}`);
        return;
      }

      if (hasSuperAdmin) {
        toast.error("Já existe um Super Admin ativo no sistema");
        await queryClient.invalidateQueries({ queryKey: ['check-super-admin'] });
        return;
      }

      // Criar usuário no Supabase Auth; o trigger on_auth_user_created cria o perfil super_admin atomicamente
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: formData.email.trim(),
        password: formData.password,
        options: {
          data: {
            full_name: formData.fullName.trim(),
            company_name: formData.companyName.trim(),
          }
        }
      });

      if (authError) {
        console.error('Auth error:', authError);
        toast.error(`Erro na autenticação: ${authError.message}`);
        return;
      }

      if (!authData.user) {
        toast.error("Erro ao criar usuário");
        return;
      }

      // Garantir que há sessão ativa caso o signUp não tenha retornado sessão imediata
      if (!authData.session) {
        await supabase.auth.signInWithPassword({
          email: formData.email.trim(),
          password: formData.password,
        });
      }

      // Buscar/garantir o perfil atualizado
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', authData.user.id)
        .single();

      if (profileError || !profile) {
        console.error('Erro ao confirmar perfil:', profileError);
        toast.error(`Erro ao criar perfil: ${profileError?.message || 'Perfil não encontrado'}`);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['check-super-admin'] });
      toast.success("Super Admin criado com sucesso!");

      setTimeout(() => {
        window.location.href = "/";
      }, 800);

    } catch (error) {
      console.error('Erro inesperado:', error);
      toast.error((error as Error)?.message || "Erro inesperado ao criar Super Admin");
    } finally {
      setIsLoading(false);
    }
  };

  return {
    createSuperAdmin,
    isLoading
  };
}
