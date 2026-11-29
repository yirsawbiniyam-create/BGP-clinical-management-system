export type LangMode = 'am' | 'en';

export type ClinicRole =
  | 'Administrator'
  | 'CardRoom'
  | 'Doctor'
  | 'Lab'
  | 'Pharmacy'
  | 'Injection';

export type ClinicView =
  | 'hub'
  | 'register'
  | 'card_room'
  | 'doctor'
  | 'lab'
  | 'injection'
  | 'pharmacy'
  | 'appointments'
  | 'live_screen'
  | 'attendance'
  | 'history'
  | 'reports'
  | 'system_doc'
  | 'assistant'
  | 'admin';

export interface PoliceIDRecord {
  id: string;
  id_number: string;
  full_name_am: string;
  full_name_en: string;
  rank_am: string;
  rank_en: string;
  responsibility_am: string;
  responsibility_en: string;
  phone: string;
  photo_url: string;
  blood_type: string;
  badge_number: string;
  fayda_number?: string;
  gender: string;
  complexion: string;
  height: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  commissioner_signature: string;
  member_signature?: string;
  issued_at: string;
  expires_at: string;
  status: 'pending' | 'needs_correction' | 'approved' | 'rejected';
  deleted?: boolean;
}

export interface FamilyMember {
  id: string;
  full_name_am: string;
  full_name_en: string;
  relation: 'spouse' | 'child' | 'parent' | 'other';
  gender: 'M' | 'F';
  age: string;
  photo_url: string;
  approval_letter_url: string;
  added_at: string;
}

export interface ClinicPatient {
  id: string;
  card_number: string; // e.g. "00001"
  police_id_number: string;
  police_id_doc_id: string;
  full_name_am: string;
  full_name_en: string;
  rank_am: string;
  rank_en: string;
  phone: string;
  blood_type: string;
  gender: string;
  photo_url: string;
  badge_number: string;
  fayda_number: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  family_members: FamilyMember[];
  registered_via: 'card_room' | 'self_qr';
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type VisitType = 'new' | 'followup' | 'injection' | 'appointment';
export type VisitStage = 'card_room' | 'doctor' | 'lab' | 'injection' | 'pharmacy' | 'completed';
export type StageStatus = 'pending' | 'in_progress' | 'lab_done' | 'completed';

export interface LabOrderItem {
  id: string;
  test_name: string;
  notes?: string;
  result?: string;
  normal_range?: string;
  status: 'ordered' | 'in_progress' | 'completed';
  completed_at?: string;
}

export interface InjectionOrderItem {
  id: string;
  medication: string;
  dose: string;
  route: string;
  total_doses: number;
  administered_doses: number;
  status: 'pending' | 'completed';
  last_given_at?: string;
  given_by?: string;
}

export interface PrescriptionItem {
  id: string;
  inventory_item_id?: string;
  item_name: string;
  dosage: string;
  duration: string;
  quantity: number;
  prescribed_by: string;
  prescribed_at: string;
  dispense_status: 'pending' | 'given' | 'out_of_stock' | 'not_registered';
  dispensed_by?: string;
  dispensed_at?: string;
  note?: string;
}

export interface VisitAppointment {
  date: string;
  time: string;
  reason: string;
  is_injection_followup: boolean;
  department: VisitStage;
  status: 'scheduled' | 'arrived' | 'completed';
}

export interface VisitTimelineEvent {
  at: string;
  from_stage: string;
  to_stage: string;
  action: string;
  by: string;
}

export interface ClinicVisit {
  id: string;
  card_number: string;
  patient_doc_id: string;
  police_id_number: string;
  patient_name_am: string;
  patient_name_en: string;
  patient_relation: string; // 'self' or FamilyMember full name
  visit_type: VisitType;
  current_stage: VisitStage;
  stage_status: StageStatus;
  queue_number: number;
  priority_order: number;
  assigned_doctor_id: string;
  assigned_doctor_name: string;
  assigned_room: string;
  chief_complaint: string;
  vitals: {
    bp?: string;
    temp?: string;
    pulse?: string;
    weight?: string;
  };
  diagnosis: string;
  clinical_notes: string;
  lab_orders: LabOrderItem[];
  lab_results: LabOrderItem[];
  lab_notes: string;
  lab_technician_name: string;
  injection_orders: InjectionOrderItem[];
  prescriptions: PrescriptionItem[];
  appointment?: VisitAppointment | null;
  timeline: VisitTimelineEvent[];
  date_key: string;
  created_at: string;
  updated_at: string;
}

export interface ClinicQueueDisplay {
  id: string;
  card_number: string;
  queue_number: number;
  from_stage: string;
  current_stage: VisitStage;
  stage_status: StageStatus;
  assigned_room: string;
  assigned_doctor_name: string;
  date_key: string;
  updated_at: string;
}

export interface ClinicInventoryItem {
  id: string;
  name_am: string;
  name_en: string;
  category: 'medicine' | 'supply' | 'equipment';
  unit: string;
  quantity: number;
  min_threshold: number;
  batch_number: string;
  expiry_date: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClinicStaff {
  id: string;
  full_name_am: string;
  full_name_en: string;
  department: string;
  room_name: string;
  role: ClinicRole;
  unique_code: string;
  police_id_number: string;
  phone: string;
  is_on_duty_now: boolean;
  current_mode: 'regular' | 'duty' | 'off';
  last_checkin_at: string;
  active: boolean;
  created_at: string;
}

export interface ClinicStaffPresence {
  id: string;
  full_name_am: string;
  full_name_en: string;
  department: string;
  room_name: string;
  role: ClinicRole;
  is_on_duty_now: boolean;
  current_mode: 'regular' | 'duty' | 'off';
  last_checkin_at: string;
  active: boolean;
}

export interface ClinicDutyRoster {
  id: string;
  staff_id: string;
  staff_name: string;
  unique_code: string;
  department: string;
  duty_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  notes: string;
  created_at: string;
}

export interface ClinicAttendance {
  id: string;
  staff_id: string;
  staff_name: string;
  department: string;
  mode: 'regular' | 'duty';
  date_key: string; // YYYY-MM-DD
  month_key: string; // YYYY-MM
  clock_in_at: string;
  clock_out_at?: string;
  duration_minutes: number;
  duty_roster_id?: string;
  status: 'active' | 'completed';
}

export interface ClinicUser {
  id: string;
  firebaseUid?: string;
  username: string;
  username_lower: string;
  role: ClinicRole;
  full_name: string;
  department: string;
  staff_id?: string;
  active: boolean;
}

export interface ClinicAssets {
  police_logo?: string;
  health_logo?: string;
  bgr_flag?: string;
  eth_flag?: string;
  commissioner_signature?: string;
}

export type ClinicNotificationType =
  | 'dispatch'
  | 'lab'
  | 'injection'
  | 'pharmacy'
  | 'report'
  | 'alert'
  | 'consult';

export interface ClinicNotification {
  id: string;
  title_am: string;
  title_en: string;
  message_am: string;
  message_en: string;
  type: ClinicNotificationType;
  target_role?: string;
  from_department?: string;
  to_department?: string;
  card_number?: string;
  visit_id?: string;
  created_by: string;
  read_by: string[];
  created_at: string;
}

export type ClinicConsultationCategory =
  | 'clinical'
  | 'lab'
  | 'pharmacy'
  | 'referral'
  | 'injection'
  | 'general';

export interface ClinicConsultationReply {
  id: string;
  by_name: string;
  by_role: string;
  text: string;
  created_at: string;
}

export interface ClinicConsultation {
  id: string;
  card_number?: string;
  visit_id?: string;
  from_department: string;
  to_department: string;
  category: ClinicConsultationCategory;
  question: string;
  ai_guidance?: string;
  image_data_url?: string;
  status: 'open' | 'answered' | 'resolved';
  created_by_name: string;
  created_by_role: ClinicRole;
  replies: ClinicConsultationReply[];
  created_at: string;
  updated_at?: string;
}

export interface ClinicalAssistResponse {
  summary: string;
  action_steps: string[];
  red_flags_and_referral: string[];
  department_collaboration: string;
  disclaimer: string;
}

export const ID_CARD_BACKGROUND =
  'linear-gradient(135deg, #fbbf24 0%, #fcd34d 40%, #ffedd5 60%, #fff7ed 100%)';

export const MEDICAL_CARD_BACKGROUND =
  'linear-gradient(135deg, #eff6ff 0%, #fef9c3 48%, #ecfdf5 100%)';

export const sanitizeText = (val: unknown, maxLen = 200): string => {
  if (typeof val === 'number') return String(val).trim().slice(0, maxLen);
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
};

export const sanitizeImageDataUrl = (val: unknown): string => {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
};

export const todayDateKey = (): string => new Date().toISOString().split('T')[0];
export const currentMonthKey = (): string => new Date().toISOString().slice(0, 7);

export type ExpiryStatus = 'none' | 'valid' | 'expiring_soon' | 'expired';

export const getInventoryExpiryStatus = (
  expiryDate?: string
): { status: ExpiryStatus; daysRemaining: number | null } => {
  const clean = (expiryDate || '').trim();
  if (!clean || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return { status: 'none', daysRemaining: null };
  }
  const [y, m, d] = clean.split('-').map(Number);
  const expLocal = new Date(y, m - 1, d);
  if (Number.isNaN(expLocal.getTime())) {
    return { status: 'none', daysRemaining: null };
  }
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysRemaining = Math.round((expLocal.getTime() - todayLocal.getTime()) / 86400000);
  if (daysRemaining < 0) return { status: 'expired', daysRemaining };
  if (daysRemaining <= 30) return { status: 'expiring_soon', daysRemaining };
  return { status: 'valid', daysRemaining };
};

export const hashPassword = async (password: string): Promise<string> => {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const toHex = (arr: Uint8Array) =>
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  return `pbkdf2_sha256$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
};

export const verifyPassword = async (plain: string, stored: string): Promise<boolean> => {
  if (!stored) return false;
  if (!stored.startsWith('pbkdf2_sha256$')) {
    if (plain.length !== stored.length) return false;
    let diff = 0;
    for (let i = 0; i < plain.length; i++) {
      diff |= plain.charCodeAt(i) ^ stored.charCodeAt(i);
    }
    return diff === 0;
  }
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex || saltHex.length % 2 !== 0) return false;
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(plain),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const derivedHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (derivedHex.length !== hashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < derivedHex.length; i++) {
    diff |= derivedHex.charCodeAt(i) ^ hashHex.charCodeAt(i);
  }
  return diff === 0;
};

export const compressImageFile = (
  file: File,
  maxWidth = 640,
  maxHeight = 640,
  preservePng = false
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64Str = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height;
            height = maxHeight;
          }
        }
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (!preservePng) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        resolve(preservePng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(base64Str);
      img.src = base64Str;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
};

export const extractIdFromScannedText = (raw: string): string => {
  const trimmed = sanitizeText(raw, 400);
  if (!trimmed) return '';
  // Match /verify/<ID> or /card/<ID> or raw BGR-POL-...
  const verifyMatch = trimmed.match(/\/verify\/([^/?#\s]+)/i);
  if (verifyMatch) return decodeURIComponent(verifyMatch[1]);
  const cardMatch = trimmed.match(/\/card\/([^/?#\s]+)/i);
  if (cardMatch) return decodeURIComponent(cardMatch[1]);
  return trimmed;
};
