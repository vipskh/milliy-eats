import { adminAuthHeader, adminCall } from '@/services/adminApi';
import { config } from '@/services/config';

/** Driver applications (taxi-server src/application.js): the person, the car, the photos of the documents, the kinds of work asked for. */
export type DocPart = { part: string; group: string; label: string; optional: boolean };
export type AppDoc = { part: string; status: 'sent' | 'ok' | 'rejected'; note: string; updated_at: number };
export type AppKind = { kind: 'taxi' | 'delivery' | 'cargo'; car_model_id: string; status: 'pending' | 'approved' | 'rejected'; note: string };
export type DriverApp = {
  user_id: number;
  phone: string;
  name: string;
  full_name: string;
  license_date: string;
  experience_years: number | null;
  car_make: string;
  car_model: string;
  car_year: number | null;
  car_plate: string;
  car_color: string;
  want_kinds: string[];
  app_status: 'draft' | 'sent' | 'approved' | 'rejected';
  app_note: string;
  app_sent_at: number | null;
  verified: number;
  docs: AppDoc[];
  kinds: AppKind[];
};
export type CarModel = { id: string; name: string; category: string; enabled: number };
/** A hall or a studio of Milliy Biznes (taxi-server src/vendors.js, migration 0051). */
export type Vendor = {
  id: number;
  name: string;
  section: 'hall' | 'studio';
  region: string;
  district: string;
  address: string;
  phone: string;
  capacity: number;
  price: number;
  owner_id: number | null;
  enabled: number;
  review: 'pending' | 'approved' | 'rejected';
  review_note: string;
  created_at: number;
};

export const applyApi = {
  list: () => adminCall<{ applications: DriverApp[]; parts: DocPart[] }>('GET', '/applications'),
  answer: (uid: number, b: { docs?: Record<string, { status: AppDoc['status']; note?: string }>; kinds?: Record<string, { status: AppKind['status']; car_model_id?: string; note?: string }>; decision?: 'approved' | 'rejected'; note?: string }) =>
    adminCall<{ ok: boolean }>('PUT', '/application/' + uid, b),
  /** The classes (with their kind: taxi, delivery, cargo), from the console's state. */
  models: () => adminCall<{ car_models: CarModel[] }>('GET', '/state').then((s) => s.car_models.filter((m) => m.enabled)),
  vendors: () => adminCall<{ vendors: Vendor[] }>('GET', '/state').then((s) => s.vendors),
  review: (id: number, review: 'approved' | 'rejected', note = '') => adminCall<{ ok: boolean }>('PUT', '/vendor-review/' + id, { review, note }),
  hide: (id: number, v: Vendor, enabled: boolean) => adminCall<{ ok: boolean }>('PUT', '/vendors/' + id, { ...v, enabled: enabled ? 1 : 0 }),
};

/** A document photo, loaded with the admin's session (the server keeps them private). */
export const docSource = (uid: number, part: string) => ({ uri: config.taxiUrl + '/admin/api/doc/' + uid + '/' + encodeURIComponent(part), headers: adminAuthHeader() });

export const KIND_NAME: Record<string, string> = { taxi: 'Taksi', delivery: 'Yetkazish', cargo: 'Yuk' };
