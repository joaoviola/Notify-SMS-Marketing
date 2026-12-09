
import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/integrations/supabase/client";
import type { Database } from '@/integrations/supabase/types';

export interface UserProfile {
  id: string;
  user_id: string;
  full_name?: string;
  company_name?: string;
  phone?: string;
  ombala_token?: string;
  user_type: 'super_admin' | 'admin' | 'user';
  is_active: boolean;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  email?: string;
  webhook_data?: any;
  webhook_event_type?: string;
  created_at: string;
  updated_at: string;
}

export interface ContactGroup {
  id: string;
  user_id: string;
  name: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface SMSMessage {
  id: string;
  user_id: string;
  message_text: string;
  sender_name: string;
  recipients: string[];
  status: string;
  is_scheduled: boolean;
  scheduled_at?: string;
  sent_at?: string;
  group_name?: string;
  delivery_rate?: number;
  provider?: string;
  provider_message_id?: string | null;
  error_message?: string | null;
  segments?: number;
  cost?: number | null;
  batch_id?: string | null;
  notification_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message_text: string;
  notification_type: string;
  sender_name: string;
  recipients: string[];
  contact_groups?: string[];
  status: string;
  is_scheduled: boolean;
  scheduled_at?: string;
  sent_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CreditLog {
  id: string;
  user_id: string;
  balance: number;
  change_amount?: number;
  change_reason?: string;
  created_at: string;
}

// Profile functions
export const getUserProfile = async (): Promise<UserProfile | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (error) {
      console.error('Error fetching profile:', error);
      return null;
    }
    return data;
  } catch (error) {
    console.error('Error in getUserProfile:', error);
    return null;
  }
};

export const updateUserProfile = async (profile: Partial<UserProfile>): Promise<UserProfile> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessao expirada. Entre novamente.');

  // Campos controlados por RPC/trigger nao podem ir no update direto
  const { user_type, is_active, created_by, id, user_id, created_at, updated_at, ...safe } = profile as Record<string, unknown> & Partial<UserProfile>;

  const { data, error } = await supabase
    .from('profiles')
    .update(safe)
    .eq('user_id', user.id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as UserProfile;
};

// Admin functions
export const createUser = async (userData: {
  email: string;
  password: string;
  full_name: string;
  company_name?: string;
  phone?: string;
  user_type: 'admin' | 'user';
}): Promise<{ user: any; profile: UserProfile }> => {
  try {
    // Use an isolated auth client so creating a tenant user does not replace the admin session
    const isolatedAuthClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: authData, error: authError } = await isolatedAuthClient.auth.signUp({
      email: userData.email.trim(),
      password: userData.password,
      options: {
        data: {
          full_name: userData.full_name.trim(),
          company_name: userData.company_name?.trim() || null,
          phone: userData.phone?.trim() || null,
        }
      }
    });

    if (authError) throw authError;
    if (!authData.user) throw new Error('Failed to create user');

    const { data: profileData, error: profileError } = await supabase.rpc('admin_configure_user_profile', {
      target_user_id: authData.user.id,
      p_full_name: userData.full_name.trim(),
      p_company_name: userData.company_name?.trim() || null,
      p_phone: userData.phone?.trim() || null,
      p_user_type: userData.user_type,
    });

    if (profileError || !profileData) {
      throw new Error(
        profileError?.message || 'Nao foi possivel configurar o perfil do usuario',
      );
    }
    return { user: authData.user, profile: profileData as UserProfile };
  } catch (error) {
    console.error('Error creating user:', error);
    // Propaga a mensagem real: antes a UI mostrava sempre "Erro ao criar usuario"
    throw new Error((error as Error).message || 'Erro ao criar usuario');
  }
};

export const getAllUsers = async (): Promise<UserProfile[]> => {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching users:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getAllUsers:', error);
    return [];
  }
};

export const updateUserStatus = async (userId: string, isActive: boolean): Promise<boolean> => {
  const { error } = await supabase
    .from('profiles')
    .update({ is_active: isActive })
    .eq('user_id', userId);

  if (error) throw new Error(error.message);
  return true;
};

// Role checking functions - usando a nova função check_user_role
export const isAdmin = async (): Promise<boolean> => {
  try {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return false;

    const { data: isAdminResult } = await supabase.rpc('check_user_role', {
      user_uuid: user.user.id,
      required_role: 'admin'
    });

    const { data: isSuperAdminResult } = await supabase.rpc('check_user_role', {
      user_uuid: user.user.id,
      required_role: 'super_admin'
    });

    return isAdminResult || isSuperAdminResult || false;
  } catch (error) {
    console.error('Error checking admin status:', error);
    return false;
  }
};

export const isSuperAdmin = async (): Promise<boolean> => {
  try {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return false;

    const { data: result } = await supabase.rpc('check_user_role', {
      user_uuid: user.user.id,
      required_role: 'super_admin'
    });

    return result || false;
  } catch (error) {
    console.error('Error checking super admin status:', error);
    return false;
  }
};

// SMS Messages functions
export const getSMSMessages = async (page: number = 0, limit: number = 50): Promise<{ data: SMSMessage[]; count: number }> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: [], count: 0 };

    const { data, error, count } = await supabase
      .from('sms_messages')
      .select('*', { count: 'exact' })
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(page * limit, (page + 1) * limit - 1);

    if (error) {
      console.error('Error fetching SMS messages:', error);
      return { data: [], count: 0 };
    }
    return { data: data || [], count: count || 0 };
  } catch (error) {
    console.error('Error in getSMSMessages:', error);
    return { data: [], count: 0 };
  }
};

export const deleteSMSMessage = async (messageId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('sms_messages')
      .delete()
      .eq('id', messageId);

    if (error) {
      console.error('Error deleting SMS message:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in deleteSMSMessage:', error);
    return false;
  }
};

export const updateSMSMessage = async (messageId: string, updates: Partial<SMSMessage>): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('sms_messages')
      .update(updates)
      .eq('id', messageId);

    if (error) {
      console.error('Error updating SMS message:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in updateSMSMessage:', error);
    return false;
  }
};

export const getScheduledMessages = async (): Promise<SMSMessage[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('sms_messages')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_scheduled', true)
      .order('scheduled_at', { ascending: true });

    if (error) {
      console.error('Error fetching scheduled messages:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getScheduledMessages:', error);
    return [];
  }
};

// Contacts functions
export const getContacts = async (): Promise<Contact[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching contacts:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getContacts:', error);
    return [];
  }
};

export const createContact = async (contact: Omit<Contact, 'id' | 'user_id' | 'created_at' | 'updated_at'>): Promise<Contact | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('contacts')
      .insert({ ...contact, user_id: user.id })
      .select()
      .single();

    if (error) {
      console.error('Error creating contact:', error);
      return null;
    }
    return data;
  } catch (error) {
    console.error('Error in createContact:', error);
    return null;
  }
};

export const updateContact = async (contactId: string, updates: Partial<Contact>): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', contactId);

    if (error) {
      console.error('Error updating contact:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in updateContact:', error);
    return false;
  }
};

export const deleteContact = async (contactId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', contactId);

    if (error) {
      console.error('Error deleting contact:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in deleteContact:', error);
    return false;
  }
};

// Contact Groups functions
export const getContactGroups = async (): Promise<ContactGroup[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('contact_groups')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching contact groups:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getContactGroups:', error);
    return [];
  }
};

export const createContactGroup = async (group: Omit<ContactGroup, 'id' | 'user_id' | 'created_at' | 'updated_at'>): Promise<ContactGroup | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('contact_groups')
      .insert({ ...group, user_id: user.id })
      .select()
      .single();

    if (error) {
      console.error('Error creating contact group:', error);
      return null;
    }
    return data;
  } catch (error) {
    console.error('Error in createContactGroup:', error);
    return null;
  }
};

export const updateContactGroup = async (groupId: string, updates: Partial<ContactGroup>): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contact_groups')
      .update(updates)
      .eq('id', groupId);

    if (error) {
      console.error('Error updating contact group:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in updateContactGroup:', error);
    return false;
  }
};

export const deleteContactGroup = async (groupId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contact_groups')
      .delete()
      .eq('id', groupId);

    if (error) {
      console.error('Error deleting contact group:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in deleteContactGroup:', error);
    return false;
  }
};

export const getContactsByGroup = async (groupId: string): Promise<Contact[]> => {
  try {
    const { data, error } = await supabase
      .from('contact_group_members')
      .select('contacts(*)')
      .eq('group_id', groupId);

    if (error) {
      console.error('Error fetching contacts by group:', error);
      return [];
    }
    return data?.map((item: any) => item.contacts).filter(Boolean) || [];
  } catch (error) {
    console.error('Error in getContactsByGroup:', error);
    return [];
  }
};

export const addContactToGroup = async (contactId: string, groupId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contact_group_members')
      .insert({ contact_id: contactId, group_id: groupId });

    if (error) {
      console.error('Error adding contact to group:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in addContactToGroup:', error);
    return false;
  }
};

export const removeContactFromGroup = async (contactId: string, groupId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('contact_group_members')
      .delete()
      .eq('contact_id', contactId)
      .eq('group_id', groupId);

    if (error) {
      console.error('Error removing contact from group:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in removeContactFromGroup:', error);
    return false;
  }
};

// Notifications functions
export const getNotifications = async (): Promise<Notification[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching notifications:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getNotifications:', error);
    return [];
  }
};

export const createNotification = async (notification: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'updated_at'>): Promise<Notification | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('notifications')
      .insert({ ...notification, user_id: user.id })
      .select()
      .single();

    if (error) {
      console.error('Error creating notification:', error);
      return null;
    }
    return data;
  } catch (error) {
    console.error('Error in createNotification:', error);
    return null;
  }
};

export const deleteNotification = async (notificationId: string): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId);

    if (error) {
      console.error('Error deleting notification:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in deleteNotification:', error);
    return false;
  }
};

export const updateNotification = async (notificationId: string, updates: Partial<Notification>): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from('notifications')
      .update(updates)
      .eq('id', notificationId);

    if (error) {
      console.error('Error updating notification:', error);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error in updateNotification:', error);
    return false;
  }
};

export const getScheduledNotifications = async (): Promise<Notification[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_scheduled', true)
      .order('scheduled_at', { ascending: true });

    if (error) {
      console.error('Error fetching scheduled notifications:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getScheduledNotifications:', error);
    return [];
  }
};

// Credit Logs functions
export const getCreditLogs = async (): Promise<CreditLog[]> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await supabase
      .from('credit_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching credit logs:', error);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error('Error in getCreditLogs:', error);
    return [];
  }
};

// ---------------------------------------------------------------------------
// Relatorios reais de mensagens
//
// Antes o dashboard lia estes numeros da API externa e o envio nunca gravava
// nada localmente, por isso tudo aparecia a zero. Agora cada mensagem fica
// registada em sms_messages com o status vindo da Twilio.
// ---------------------------------------------------------------------------

export interface MessageFilters {
  page?: number;
  limit?: number;
  status?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
}

export const getSMSMessagesFiltered = async (
  filters: MessageFilters = {},
): Promise<{ data: SMSMessage[]; count: number }> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { data: [], count: 0 };

  const page = filters.page ?? 0;
  const limit = filters.limit ?? 25;

  let query = supabase
    .from('sms_messages')
    .select('*', { count: 'exact' })
    .eq('user_id', user.id);

  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters.startDate) {
    query = query.gte('created_at', new Date(filters.startDate).toISOString());
  }
  if (filters.endDate) {
    // inclui o dia inteiro da data final
    const end = new Date(filters.endDate);
    end.setHours(23, 59, 59, 999);
    query = query.lte('created_at', end.toISOString());
  }
  if (filters.search?.trim()) {
    const term = `%${filters.search.trim()}%`;
    query = query.or(`message_text.ilike.${term},sender_name.ilike.${term}`);
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(page * limit, (page + 1) * limit - 1);

  if (error) {
    console.error('Error fetching filtered SMS messages:', error);
    return { data: [], count: 0 };
  }
  return { data: (data ?? []) as SMSMessage[], count: count ?? 0 };
};

export interface MessageStats {
  total: number;
  queued: number;
  sent: number;
  delivered: number;
  failed: number;
  undelivered: number;
  scheduled: number;
  blocked: number;
  deliveryRate: number;
  segmentsTotal: number;
}

const EMPTY_STATS: MessageStats = {
  total: 0, queued: 0, sent: 0, delivered: 0, failed: 0,
  undelivered: 0, scheduled: 0, blocked: 0, deliveryRate: 0, segmentsTotal: 0,
};

export const getMessageStats = async (days?: number): Promise<MessageStats> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY_STATS;

  let query = supabase
    .from('sms_messages')
    .select('status, segments')
    .eq('user_id', user.id);

  if (days && days > 0) {
    const since = new Date();
    since.setDate(since.getDate() - days);
    query = query.gte('created_at', since.toISOString());
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching message stats:', error);
    return EMPTY_STATS;
  }

  const stats = { ...EMPTY_STATS };
  for (const row of data ?? []) {
    stats.total += 1;
    stats.segmentsTotal += row.segments ?? 1;
    const key = row.status as keyof MessageStats;
    if (key in stats && key !== 'total' && key !== 'deliveryRate' && key !== 'segmentsTotal') {
      (stats[key] as number) += 1;
    }
  }

  // Taxa de entrega conta apenas mensagens que o provedor ja resolveu
  const resolved = stats.delivered + stats.failed + stats.undelivered;
  stats.deliveryRate = resolved > 0
    ? Math.round((stats.delivered / resolved) * 1000) / 10
    : 0;

  return stats;
};

/** Apaga todas as mensagens de um envio em lote. */
export const deleteSMSBatch = async (batchId: string): Promise<boolean> => {
  const { error } = await supabase.from('sms_messages').delete().eq('batch_id', batchId);
  if (error) throw new Error(error.message);
  return true;
};

/** Exclusao em massa de contatos, com verificacao de posse no servidor. */
export const deleteContactsBulk = async (contactIds: string[]): Promise<number> => {
  if (contactIds.length === 0) return 0;

  const { data, error } = await supabase.rpc('delete_contacts_bulk', {
    p_contact_ids: contactIds,
  });

  if (error) throw new Error(error.message);
  return Number(data ?? 0);
};

/** Quantos contatos ficariam orfaos (e portanto seriam apagados) ao remover o grupo. */
export const countContactsOnlyInGroup = async (groupId: string): Promise<number> => {
  const members = await getContactsByGroup(groupId);
  if (members.length === 0) return 0;

  const ids = members.map((c) => c.id);
  const { data, error } = await supabase
    .from('contact_group_members')
    .select('contact_id, group_id')
    .in('contact_id', ids);

  if (error) {
    console.error('Erro ao calcular contatos do grupo:', error);
    return 0;
  }

  const otherGroups = new Set(
    (data ?? []).filter((m) => m.group_id !== groupId).map((m) => m.contact_id),
  );
  return ids.filter((id) => !otherGroups.has(id)).length;
};
