import { adminCall } from '@/services/adminApi';

/** Milliy Assistant's chats handed to the operators (taxi-server src/assistant.js), as the admin console reads them. */
export type SupportChatRow = { id: number; status: 'waiting' | 'operator'; topic: string; updated_at: number; phone: string; name: string; last: string | null };
/** `img`: an operator's photo (seen on the Support website); here only marked. */
export type SupportMsg = { id: number; role: 'user' | 'ai' | 'operator' | 'system'; text: string; name: string; at: number; img?: number };
export type SupportChat = { id: number; status: 'ai' | 'waiting' | 'operator' | 'closed'; topic: string; phone: string; name: string };
export type AiSettings = { on: boolean; model: string; models: string[]; has_key: boolean; last4: string | null; from: 'admin' | 'secret' | null };

export const supportApi = {
  chats: () => adminCall<{ chats: SupportChatRow[] }>('GET', '/support-chats'),
  chat: (id: number) => adminCall<{ chat: SupportChat; messages: SupportMsg[] }>('GET', '/support-chats/' + id),
  reply: (id: number, text: string, name: string) => adminCall<{ ok: boolean }>('POST', '/support-chats/' + id, { text, name }),
  close: (id: number) => adminCall<{ ok: boolean }>('POST', '/support-chats/' + id, { close: true }),
  ai: () => adminCall<AiSettings>('GET', '/ai'),
  saveAi: (b: { key?: string; remove?: boolean; model?: string; on?: boolean }) => adminCall<AiSettings>('POST', '/ai', b),
};

/** "5 min", "2 h", "3 d" ago. */
export const agoShort = (at: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - at));
  return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' h' : Math.floor(s / 86400) + ' d';
};

/** Milliy's staff (taxi-server src/staff.js): support operators and admins with their own logins. */
export type StaffRow = { id: number; login: string; name: string; role: 'support' | 'admin'; active: number; created_at: number; last_login_at: number | null };
export type AuditRow = { id: number; action: string; target: string; at: number; login: string; name: string };

export const staffApi = {
  list: () => adminCall<{ staff: StaffRow[] }>('GET', '/staff'),
  add: (b: { login: string; name: string; role: 'support' | 'admin'; password: string }) => adminCall<{ id: number }>('POST', '/staff', b),
  update: (id: number, b: { active?: boolean; password?: string; name?: string; role?: 'support' | 'admin' }) => adminCall<{ ok: boolean }>('POST', '/staff/' + id, b),
  audit: () => adminCall<{ audit: AuditRow[] }>('GET', '/staff/audit'),
};
