// Marca do sistema e permissões do usuário, carregadas uma vez e partilhadas.
//
// A marca vem do banco para o super admin poder renomear tudo (white label)
// sem tocar no código.

import { createContext, useContext, useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getBrandSettings, getMyPermissions, type BrandSettings,
} from "@/services/platformApi";
import { useAuth } from "@/hooks/useAuth";

interface BrandContextValue {
  brand: BrandSettings;
  permissions: string[];
  can: (permission: string) => boolean;
  isLoading: boolean;
}

const FALLBACK: BrandSettings = {
  brand_name: 'Notify',
  brand_slogan: 'SMS Marketing',
  brand_logo_url: null,
  brand_favicon_url: null,
  brand_primary_color: '#2563eb',
  brand_accent_color: '#7c3aed',
  support_email: null,
  support_phone: null,
};

const BrandContext = createContext<BrandContextValue>({
  brand: FALLBACK,
  permissions: [],
  can: () => false,
  isLoading: true,
});

export function BrandProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  const { data: brand = FALLBACK, isLoading: loadingBrand } = useQuery({
    queryKey: ['brand-settings'],
    queryFn: getBrandSettings,
    staleTime: 1000 * 60 * 10,
  });

  const { data: permissions = [], isLoading: loadingPermissions } = useQuery({
    queryKey: ['my-permissions', user?.id],
    queryFn: getMyPermissions,
    enabled: Boolean(user),
    staleTime: 1000 * 60 * 5,
  });

  // Título da aba acompanha a marca
  useEffect(() => {
    if (brand.brand_name) {
      document.title = `${brand.brand_name} — ${brand.brand_slogan}`;
    }
  }, [brand.brand_name, brand.brand_slogan]);

  // O ícone da aba acompanha a marca. Sem isto, um painel renomeado para
  // outra empresa continuava a mostrar o ícone do produto original.
  useEffect(() => {
    if (!brand.brand_favicon_url) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = brand.brand_favicon_url;
  }, [brand.brand_favicon_url]);

  // As cores da marca alimentam as classes .marca-* do index.css, para o
  // painel inteiro usar a mesma identidade da tela de login.
  useEffect(() => {
    const raiz = document.documentElement.style;
    raiz.setProperty('--marca-primaria', brand.brand_primary_color || '#2563eb');
    raiz.setProperty('--marca-acento', brand.brand_accent_color || '#7c3aed');
  }, [brand.brand_primary_color, brand.brand_accent_color]);

  const value = useMemo<BrandContextValue>(() => ({
    brand,
    permissions,
    // '*' é o curinga do super admin
    can: (permission: string) =>
      permissions.includes('*') || permissions.includes(permission),
    isLoading: loadingBrand || loadingPermissions,
  }), [brand, permissions, loadingBrand, loadingPermissions]);

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export const useBrand = () => useContext(BrandContext);
