import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  addDoc,
  arrayUnion
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { auth, db, policeIdAuth, policeIdDb } from '../lib/firebase';
import {
  ClinicAssets,
  ClinicAttendance,
  ClinicConsultation,
  ClinicConsultationReply,
  ClinicDutyRoster,
  ClinicInventoryItem,
  ClinicNotification,
  ClinicPatient,
  ClinicQueueDisplay,
  ClinicStaff,
  ClinicStaffPresence,
  ClinicVisit,
  ClinicalAssistResponse,
  LangMode,
  PoliceIDRecord,
  currentMonthKey,
  getInventoryExpiryStatus,
  hashPassword,
  sanitizeImageDataUrl,
  sanitizeText,
  todayDateKey
} from './types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    // Permission error on test/connection still confirms Firestore server is reachable
    return true;
  }
}

export async function ensureAnonymousFirebaseAuth(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid;
  try {
    const cred = await signInAnonymously(auth);
    return cred.user.uid;
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      throw new Error(
        'በFirebase Console (bgp-cms -> Authentication -> Sign-in method) ውስጥ Anonymous sign-in አልበራም። እባክዎ ያብሩት / Enable Anonymous sign-in in Firebase Console (bgp-cms).'
      );
    }
    throw err;
  }
}

export async function ensurePoliceIdAnonymousAuth(): Promise<string | null> {
  try {
    if (policeIdAuth.currentUser) return policeIdAuth.currentUser.uid;
    const cred = await signInAnonymously(policeIdAuth);
    return cred.user.uid;
  } catch {
    return null;
  }
}

/**
 * Ensures default admin/admin account exists in `clinic_users/admin_default`
 * when the clinic system is first initialized.
 */
export async function bootstrapClinicAdminIfMissing(): Promise<void> {
  try {
    await ensureAnonymousFirebaseAuth();
    const q = query(collection(db, 'clinic_users'), where('username_lower', '==', 'admin'), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) {
      const defaultAdminRef = doc(db, 'clinic_users', 'admin_default');
      const existingDefault = await getDoc(defaultAdminRef).catch(() => null);
      if (!existingDefault?.exists()) {
        const hashed = await hashPassword('admin');
        await setDoc(defaultAdminRef, {
          username: 'admin',
          username_lower: 'admin',
          password: hashed,
          role: 'Administrator',
          full_name: 'Health Department Administrator',
          department: 'Administration',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }
    }
  } catch (e) {
    console.warn('Bootstrap notice:', e);
  }
}

const ASSETS_CACHE_KEY = 'bgr_clinic_assets_cache_v1';
const ASSETS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function clearClinicAssetsCache(): void {
  try {
    localStorage.removeItem(ASSETS_CACHE_KEY);
  } catch {}
}

/**
 * Fetches branding assets from local cache first, then bgp-cms, falling back to bg-police-id-system.
 */
export async function fetchClinicAssets(): Promise<ClinicAssets> {
  try {
    const raw = localStorage.getItem(ASSETS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { savedAt: number; data: ClinicAssets };
      if (parsed?.data && Date.now() - Number(parsed.savedAt || 0) < ASSETS_CACHE_TTL_MS) {
        return parsed.data;
      }
    }
  } catch {}

  const keys: (keyof ClinicAssets)[] = ['police_logo', 'health_logo', 'bgr_flag', 'eth_flag'];
  const result: ClinicAssets = {};
  await Promise.all(
    keys.map(async (k) => {
      try {
        const localSnap = await getDoc(doc(db, 'assets', k));
        if (localSnap.exists() && localSnap.data()?.value) {
          result[k] = String(localSnap.data().value);
          return;
        }
      } catch {}
      try {
        const policeSnap = await getDoc(doc(policeIdDb, 'assets', k));
        if (policeSnap.exists() && policeSnap.data()?.value) {
          result[k] = String(policeSnap.data().value);
        }
      } catch {}
    })
  );

  try {
    if (Object.keys(result).length > 0) {
      localStorage.setItem(
        ASSETS_CACHE_KEY,
        JSON.stringify({ savedAt: Date.now(), data: result })
      );
    }
  } catch {}

  return result;
}

/**
 * On-demand lookup into the connected Police Digital ID registry (`bg-police-id-system` -> `ids`).
 * ONLY approves active, approved, non-deleted, non-expired police members.
 */
export async function lookupApprovedPoliceId(
  rawIdNumber: string
): Promise<{
  found: boolean;
  approved: boolean;
  expired: boolean;
  deleted: boolean;
  record: PoliceIDRecord | null;
}> {
  await ensureAnonymousFirebaseAuth();
  await ensurePoliceIdAnonymousAuth();
  const cleanId = sanitizeText(rawIdNumber, 64).toUpperCase();
  const variants = Array.from(new Set([sanitizeText(rawIdNumber, 64), cleanId].filter(Boolean)));

  const evaluateDoc = (docSnap: any) => {
    const raw = docSnap.data() as any;
    const record: PoliceIDRecord = { id: docSnap.id, ...raw };
    const deleted = Boolean(record.deleted);
    const approved = record.status === 'approved' && !deleted;
    const expiry = record.expires_at
      ? new Date(
          /^\d{4}-\d{2}-\d{2}$/.test(record.expires_at)
            ? `${record.expires_at}T23:59:59`
            : record.expires_at
        )
      : null;
    const expired = Boolean(expiry && !Number.isNaN(expiry.getTime()) && expiry < new Date());
    return { found: true, approved, expired, deleted, record };
  };

  for (const candidate of variants) {
    try {
      const q = query(collection(policeIdDb, 'ids'), where('id_number', '==', candidate), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        return evaluateDoc(snap.docs[0]);
      }
    } catch (error) {
      console.warn('Police ID secondary lookup notice:', error);
    }

    try {
      const qLocal = query(collection(db, 'ids'), where('id_number', '==', candidate), limit(1));
      const snapLocal = await getDocs(qLocal);
      if (!snapLocal.empty) {
        return evaluateDoc(snapLocal.docs[0]);
      }
    } catch {}
  }
  return { found: false, approved: false, expired: false, deleted: false, record: null };
}

/**
 * Checks if a Police ID Number is already registered in `clinic_patients`
 * to strictly enforce one unique Medical Card Number per Police member.
 */
export async function findRegisteredPatientByPoliceId(
  policeIdNumber: string
): Promise<ClinicPatient | null> {
  await ensureAnonymousFirebaseAuth();
  const clean = sanitizeText(policeIdNumber, 64);
  if (!clean) return null;
  try {
    const q = query(
      collection(db, 'clinic_patients'),
      where('police_id_number', '==', clean),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as any) } as ClinicPatient;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clinic_patients');
  }
}

export async function findRegisteredPatientByCardNumber(
  cardNumber: string
): Promise<ClinicPatient | null> {
  await ensureAnonymousFirebaseAuth();
  const clean = sanitizeText(cardNumber, 20);
  if (!clean) return null;
  const normalized = /^\d+$/.test(clean) && clean.length < 5 ? clean.padStart(5, '0') : clean;
  try {
    const q = query(
      collection(db, 'clinic_patients'),
      where('card_number', '==', normalized),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as any) } as ClinicPatient;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clinic_patients');
  }
}

/**
 * Atomically allocates the next sequential Card Number starting at "00001".
 */
export async function allocateNextCardNumber(): Promise<string> {
  await ensureAnonymousFirebaseAuth();
  const counterRef = doc(db, 'clinic_counters', 'patient_card');
  try {
    const nextSeq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        tx.set(counterRef, { seq: 1, updated_at: nowIso });
        return 1;
      }
      const currentSeq = Number(snap.data()?.seq || 0);
      const incremented = currentSeq + 1;
      tx.update(counterRef, { seq: incremented, updated_at: nowIso });
      return incremented;
    });
    return String(nextSeq).padStart(5, '0');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clinic_counters/patient_card');
  }
}

/**
 * Registers a new patient in Firestore with an automatically assigned unique Card Number (00001...).
 */
export async function registerClinicPatient(
  policeRecord: PoliceIDRecord,
  familyMembers: ClinicPatient['family_members'],
  registeredVia: 'card_room' | 'self_qr'
): Promise<{ patient: ClinicPatient; alreadyExisted: boolean }> {
  await ensureAnonymousFirebaseAuth();
  const existing = await findRegisteredPatientByPoliceId(policeRecord.id_number);
  if (existing) {
    return { patient: existing, alreadyExisted: true };
  }

  let cardNumber = await allocateNextCardNumber();
  // Defensive double-check in case counter was seeded after existing docs
  for (let attempt = 0; attempt < 5; attempt++) {
    const dup = await findRegisteredPatientByCardNumber(cardNumber);
    if (!dup) break;
    cardNumber = await allocateNextCardNumber();
  }

  const nowIso = new Date().toISOString();
  const docId = `pid_${policeRecord.id_number.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const payload = {
    card_number: cardNumber,
    police_id_number: policeRecord.id_number,
    police_id_doc_id: policeRecord.id,
    full_name_am: sanitizeText(policeRecord.full_name_am, 200) || policeRecord.id_number,
    full_name_en: sanitizeText(policeRecord.full_name_en, 200),
    rank_am: sanitizeText(policeRecord.rank_am, 140),
    rank_en: sanitizeText(policeRecord.rank_en, 140),
    phone: sanitizeText(policeRecord.phone, 40),
    blood_type: sanitizeText(policeRecord.blood_type, 20),
    gender: sanitizeText(policeRecord.gender, 20),
    photo_url: String(policeRecord.photo_url || '').slice(0, 880000),
    badge_number: sanitizeText(policeRecord.badge_number, 64),
    fayda_number: sanitizeText(policeRecord.fayda_number || '', 64),
    emergency_contact_name: sanitizeText(policeRecord.emergency_contact_name, 200),
    emergency_contact_phone: sanitizeText(policeRecord.emergency_contact_phone, 40),
    family_members: familyMembers.slice(0, 15),
    registered_via: registeredVia,
    active: true,
    created_at: nowIso,
    updated_at: nowIso
  };

  try {
    await setDoc(doc(db, 'clinic_patients', docId), payload);
    return {
      patient: { id: docId, ...payload } as ClinicPatient,
      alreadyExisted: false
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clinic_patients/${docId}`);
  }
}

/**
 * Syncs the zero-PII public waiting room queue document whenever a visit is created or moved.
 */
export async function syncQueueDisplay(
  visitId: string,
  data: Omit<ClinicQueueDisplay, 'id'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'clinic_queue_display', visitId), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinic_queue_display/${visitId}`);
  }
}

/**
 * Syncs the public live staff presence feed (no unique_code or phone PII).
 */
export async function syncStaffPresence(
  staff: ClinicStaff,
  isOnDutyNow: boolean,
  mode: 'regular' | 'duty' | 'off',
  lastCheckinAt: string
): Promise<void> {
  const presence: Omit<ClinicStaffPresence, 'id'> = {
    full_name_am: staff.full_name_am,
    full_name_en: staff.full_name_en || '',
    department: staff.department,
    room_name: staff.room_name || staff.department,
    role: staff.role,
    is_on_duty_now: isOnDutyNow,
    current_mode: mode,
    last_checkin_at: lastCheckinAt,
    active: staff.active !== false
  };
  try {
    await setDoc(doc(db, 'clinic_staff_presence', staff.id), presence);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `clinic_staff_presence/${staff.id}`);
  }
}

/**
 * Decrements stock atomically when Pharmacy dispenses a prescribed medicine or supply.
 */
export async function dispenseInventoryStock(
  itemId: string,
  amountToDeduct: number
): Promise<{ success: boolean; remaining: number; reason?: string }> {
  const ref = doc(db, 'clinic_inventory', itemId);
  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        return { success: false, remaining: 0, reason: 'not_registered' };
      }
      const data = snap.data() as ClinicInventoryItem;
      const expiryInfo = getInventoryExpiryStatus(data.expiry_date);
      const current = Number(data.quantity || 0);
      if (expiryInfo.status === 'expired') {
        return { success: false, remaining: current, reason: 'expired' };
      }
      if (expiryInfo.status === 'expiring_soon') {
        return { success: false, remaining: current, reason: 'expiring_soon' };
      }
      if (current <= 0) {
        return { success: false, remaining: 0, reason: 'out_of_stock' };
      }
      if (current < amountToDeduct) {
        return { success: false, remaining: current, reason: 'insufficient_stock' };
      }
      const remaining = current - amountToDeduct;
      tx.update(ref, {
        quantity: remaining,
        updated_at: new Date().toISOString()
      });
      return { success: true, remaining };
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinic_inventory/${itemId}`);
  }
}

/**
 * Staff QR Attendance Clock-In / Clock-Out / Duty processor.
 * Enforces Admin pre-registration in `clinic_duty_roster` when mode === 'duty'.
 */
export async function processStaffAttendanceAction(params: {
  staff: ClinicStaff;
  mode: 'regular' | 'duty';
  action: 'in' | 'out';
}): Promise<{
  ok: boolean;
  messageAm: string;
  messageEn: string;
}> {
  await ensureAnonymousFirebaseAuth();
  const { staff, mode, action } = params;
  const dateKey = todayDateKey();
  const monthKey = currentMonthKey();
  const nowIso = new Date().toISOString();

  // Check if staff has an active attendance session right now
  const activeQ = query(
    collection(db, 'clinic_attendance'),
    where('staff_id', '==', staff.id),
    where('status', '==', 'active'),
    limit(5)
  );
  const activeSnap = await getDocs(activeQ);
  const existingActive = activeSnap.docs.find((d) => d.data()?.mode === mode) || activeSnap.docs[0];

  if (action === 'in') {
    if (existingActive) {
      return {
        ok: false,
        messageAm: `ቀድሞውኑ በስራ ላይ ተመዝግበዋል (${existingActive.data().mode === 'duty' ? 'ዲዉቲ' : 'መደበኛ'})።`,
        messageEn: `Already clocked in (${existingActive.data().mode}). Please clock out first.`
      };
    }

    let dutyRosterId: string | undefined;
    if (mode === 'duty') {
      // Strictly require pre-registered Duty Roster entry by Admin for today's date
      const rosterQ = query(
        collection(db, 'clinic_duty_roster'),
        where('staff_id', '==', staff.id),
        where('duty_date', '==', dateKey),
        limit(1)
      );
      const rosterSnap = await getDocs(rosterQ);
      if (rosterSnap.empty) {
        return {
          ok: false,
          messageAm:
            'ይቅርታ! ስምዎ በአድሚኑ የዛሬው የዲዉቲ ተረኞች ዝርዝር ውስጥ አልተመዘገበም። ወደ ዲዉቲ መግባት አይችሉም።',
          messageEn:
            'Access denied: You are not registered on today’s Admin Duty Roster. Only scheduled staff may clock in for Duty.'
        };
      }
      dutyRosterId = rosterSnap.docs[0].id;
    }

    const attPayload: Omit<ClinicAttendance, 'id'> = {
      staff_id: staff.id,
      staff_name: staff.full_name_am,
      department: staff.room_name || staff.department,
      mode,
      date_key: dateKey,
      month_key: monthKey,
      clock_in_at: nowIso,
      duration_minutes: 0,
      status: 'active',
      ...(dutyRosterId ? { duty_roster_id: dutyRosterId } : {})
    };

    try {
      await addDoc(collection(db, 'clinic_attendance'), attPayload);
      await updateDoc(doc(db, 'clinic_staff', staff.id), {
        is_on_duty_now: true,
        current_mode: mode,
        last_checkin_at: nowIso
      });
      await syncStaffPresence(staff, true, mode, nowIso);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'clinic_attendance');
    }

    return {
      ok: true,
      messageAm:
        mode === 'duty'
          ? `መልካም ስራ! የዲዉቲ መግቢያዎ በ ${staff.room_name || staff.department} ተመዝግቧል።`
          : `መልካም ስራ! በ ${staff.room_name || staff.department} ስራ መግባትዎ ተመዝግቧል።`,
      messageEn:
        mode === 'duty'
          ? `Have a great shift! Duty clock-in recorded for ${staff.room_name || staff.department}.`
          : `Have a great shift! Regular clock-in recorded for ${staff.room_name || staff.department}.`
    };
  } else {
    if (!existingActive) {
      return {
        ok: false,
        messageAm: 'ክፍት የመግቢያ መዝገብ አልተገኘም። መጀመሪያ መግቢያ ይመዝግቡ።',
        messageEn: 'No active clock-in session found. Please clock in first.'
      };
    }

    const data = existingActive.data() as ClinicAttendance;
    const startMs = new Date(data.clock_in_at).getTime();
    const endMs = new Date(nowIso).getTime();
    const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));

    try {
      await updateDoc(doc(db, 'clinic_attendance', existingActive.id), {
        clock_out_at: nowIso,
        duration_minutes: durationMinutes,
        status: 'completed'
      });
      await updateDoc(doc(db, 'clinic_staff', staff.id), {
        is_on_duty_now: false,
        current_mode: 'off',
        last_checkin_at: nowIso
      });
      await syncStaffPresence(staff, false, 'off', nowIso);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_attendance/${existingActive.id}`);
    }

    return {
      ok: true,
      messageAm: `መልካም እረፍት! የዛሬው የስራ ቆይታ (${Math.floor(durationMinutes / 60)} ሰዓት ${durationMinutes % 60} ደቂቃ) ተመዝግቧል።`,
      messageEn: `Have a good rest! Shift completed (${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m logged).`
    };
  }
}

export async function verifyStaffByUniqueCode(code: string): Promise<ClinicStaff | null> {
  await ensureAnonymousFirebaseAuth();
  const clean = sanitizeText(code, 40);
  if (!clean) return null;
  try {
    const q = query(collection(db, 'clinic_staff'), where('unique_code', '==', clean), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as any) } as ClinicStaff;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'clinic_staff');
  }
}

export async function createClinicVisitAndQueue(
  visitData: Omit<ClinicVisit, 'id'>
): Promise<ClinicVisit> {
  await ensureAnonymousFirebaseAuth();
  try {
    const ref = doc(collection(db, 'clinic_visits'));
    await setDoc(ref, visitData);
    await syncQueueDisplay(ref.id, {
      card_number: visitData.card_number,
      queue_number: visitData.queue_number,
      from_stage: 'card_room',
      current_stage: visitData.current_stage,
      stage_status: visitData.stage_status,
      assigned_room: visitData.assigned_room,
      assigned_doctor_name: visitData.assigned_doctor_name,
      date_key: visitData.date_key,
      updated_at: visitData.updated_at
    });
    return { id: ref.id, ...visitData };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'clinic_visits');
  }
}

export async function updateClinicPatientCard(
  patientId: string,
  updates: Partial<Omit<ClinicPatient, 'id' | 'card_number' | 'police_id_number' | 'police_id_doc_id' | 'created_at'>>
): Promise<void> {
  await ensureAnonymousFirebaseAuth();
  try {
    await updateDoc(doc(db, 'clinic_patients', patientId), {
      ...updates,
      updated_at: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinic_patients/${patientId}`);
  }
}

export async function sendClinicNotification(
  payload: Omit<ClinicNotification, 'id' | 'read_by' | 'created_at'>
): Promise<void> {
  try {
    await ensureAnonymousFirebaseAuth();
    const notifId = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, 'clinic_notifications', notifId), {
      title_am: sanitizeText(payload.title_am, 200) || 'ማሳወቂያ',
      title_en: sanitizeText(payload.title_en, 200),
      message_am: sanitizeText(payload.message_am, 1000) || '-',
      message_en: sanitizeText(payload.message_en, 1000),
      type: payload.type,
      target_role: sanitizeText(payload.target_role || 'all', 40),
      from_department: sanitizeText(payload.from_department || '', 120),
      to_department: sanitizeText(payload.to_department || '', 120),
      card_number: sanitizeText(payload.card_number || '', 20),
      visit_id: sanitizeText(payload.visit_id || '', 128),
      created_by: sanitizeText(payload.created_by || 'Clinic Staff', 200),
      read_by: [],
      created_at: new Date().toISOString()
    });
  } catch (err) {
    console.warn('Notification send notice:', err);
  }
}

export async function markNotificationRead(notifId: string, userId: string): Promise<void> {
  if (!notifId || !userId) return;
  try {
    await updateDoc(doc(db, 'clinic_notifications', notifId), {
      read_by: arrayUnion(userId)
    });
  } catch (err) {
    console.warn('Mark notification read notice:', err);
  }
}

export async function createClinicConsultation(
  payload: Omit<ClinicConsultation, 'id' | 'replies' | 'status' | 'created_at' | 'updated_at'>
): Promise<ClinicConsultation> {
  await ensureAnonymousFirebaseAuth();
  const consultId = `cns_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const safeDoc: Omit<ClinicConsultation, 'id'> = {
    card_number: sanitizeText(payload.card_number || '', 20),
    visit_id: sanitizeText(payload.visit_id || '', 128),
    from_department: sanitizeText(payload.from_department, 120) || 'Clinic',
    to_department: sanitizeText(payload.to_department, 120) || 'All',
    category: payload.category,
    question: sanitizeText(payload.question, 2000),
    ai_guidance: sanitizeText(payload.ai_guidance || '', 4000),
    image_data_url: sanitizeImageDataUrl(payload.image_data_url).slice(0, 580000),
    status: 'open',
    created_by_name: sanitizeText(payload.created_by_name, 200) || 'Clinic Staff',
    created_by_role: payload.created_by_role,
    replies: [],
    created_at: nowIso,
    updated_at: nowIso
  };
  try {
    await setDoc(doc(db, 'clinic_consultations', consultId), safeDoc);
    await sendClinicNotification({
      title_am: `የክፍል ምክክር ጥያቄ (${safeDoc.from_department} → ${safeDoc.to_department})`,
      title_en: `Peer Consult Request (${safeDoc.from_department} → ${safeDoc.to_department})`,
      message_am: safeDoc.question.slice(0, 200),
      message_en: safeDoc.question.slice(0, 200),
      type: 'consult',
      target_role: safeDoc.to_department === 'All' ? 'all' : safeDoc.to_department,
      from_department: safeDoc.from_department,
      to_department: safeDoc.to_department,
      card_number: safeDoc.card_number,
      visit_id: safeDoc.visit_id,
      created_by: safeDoc.created_by_name
    });
    return { id: consultId, ...safeDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clinic_consultations/${consultId}`);
  }
}

export async function replyToClinicConsultation(
  consult: ClinicConsultation,
  replyText: string,
  byName: string,
  byRole: string,
  nextStatus: 'answered' | 'resolved' = 'answered'
): Promise<void> {
  await ensureAnonymousFirebaseAuth();
  const cleanText = sanitizeText(replyText, 1200);
  const nowIso = new Date().toISOString();
  const nextReplies: ClinicConsultationReply[] = cleanText
    ? [
        ...(consult.replies || []).slice(-29),
        {
          id: `rpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          by_name: sanitizeText(byName, 200) || 'Staff',
          by_role: sanitizeText(byRole, 60) || 'Clinic',
          text: cleanText,
          created_at: nowIso
        }
      ]
    : consult.replies || [];

  try {
    await updateDoc(doc(db, 'clinic_consultations', consult.id), {
      replies: nextReplies,
      status: nextStatus,
      updated_at: nowIso
    });
    if (cleanText) {
      await sendClinicNotification({
        title_am: `ለምክክር ጥያቄዎ መልስ ተሰጥቷል (${byRole})`,
        title_en: `Consultation Reply from ${byRole}`,
        message_am: cleanText.slice(0, 200),
        message_en: cleanText.slice(0, 200),
        type: 'consult',
        target_role: consult.created_by_role || 'all',
        from_department: byRole,
        to_department: consult.from_department,
        card_number: consult.card_number,
        visit_id: consult.visit_id,
        created_by: byName
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clinic_consultations/${consult.id}`);
  }
}

export async function requestClinicalAssistance(params: {
  department: 'doctor' | 'lab' | 'pharmacy' | 'injection' | 'card_room' | 'general';
  question: string;
  contextSummary?: string;
  imageDataUrl?: string;
  lang: LangMode;
}): Promise<ClinicalAssistResponse> {
  await ensureAnonymousFirebaseAuth();

  const sendAttempt = async (forceRefreshToken: boolean): Promise<Response> => {
    const token = await auth.currentUser?.getIdToken(forceRefreshToken);
    if (!token) {
      throw new Error('Authentication token unavailable. Please refresh or sign in again.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      return await fetch('/api/gemini/assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          department: params.department,
          question: params.question,
          contextSummary: params.contextSummary || '',
          imageDataUrl: params.imageDataUrl || '',
          lang: params.lang
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let resp = await sendAttempt(false);

  // Refresh Firebase ID token once if expired/rejected
  if (resp.status === 401) {
    resp = await sendAttempt(true);
  } else if (resp.status >= 500 && resp.status <= 504 && resp.status !== 503) {
    // Brief exponential backoff retry once for transient server/proxy 5xx glitches
    await new Promise((r) => setTimeout(r, 700));
    resp = await sendAttempt(false);
  }

  const rawText = await resp.text().catch(() => '');
  let data: any = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {};
    }
  }

  if (!resp.ok) {
    throw new Error(
      data?.error ||
        (resp.status === 503
          ? 'የAI አገልግሎት ቁልፍ (GEMINI_API_KEY) አልተዋቀረም፤ እባክዎ የመተግበሪያውን Settings > Secrets ያረጋግጡ ወይም ከታች ያለውን የክፍሎች ምክክር እና Offline ማጣቀሻ ይጠቀሙ።'
          : `Assistant request failed (${resp.status})`)
    );
  }

  return data as ClinicalAssistResponse;
}
