import React, { Component, ErrorInfo, ReactNode, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  ClipboardList,
  CreditCard,
  FlaskConical,
  History,
  Languages,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Pill,
  QrCode,
  RefreshCw,
  Settings,
  Shield,
  Stethoscope,
  Syringe,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  OperationType,
  bootstrapClinicAdminIfMissing,
  ensureAnonymousFirebaseAuth,
  fetchClinicAssets,
  handleFirestoreError,
  testFirestoreConnection
} from './firestoreService';
import {
  ClinicAssets,
  ClinicAttendance,
  ClinicDutyRoster,
  ClinicInventoryItem,
  ClinicPatient,
  ClinicStaff,
  ClinicUser,
  ClinicView,
  ClinicVisit,
  LangMode,
  getInventoryExpiryStatus,
  hashPassword,
  todayDateKey,
  verifyPassword
} from './types';
import { PatientRegistrationWizard } from './components/PatientRegistrationWizard';
import { CardRoomView } from './components/CardRoomView';
import { DoctorView } from './components/DoctorView';
import { LabView } from './components/LabView';
import { InjectionView } from './components/InjectionView';
import { PharmacyInventoryView } from './components/PharmacyInventoryView';
import { LiveQueueScreen } from './components/LiveQueueScreen';
import { AttendanceDutyView } from './components/AttendanceDutyView';
import { PatientHistoryPortal } from './components/PatientHistoryPortal';
import { AdminSettingsView } from './components/AdminSettingsView';
import { QuickQRScannerOverlay } from './components/QuickQRScannerOverlay';

const SESSION_STORAGE_KEY = 'bgr_clinic_session_v1';

class ClinicErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  declare state: { hasError: boolean; message: string };
  declare props: { children: ReactNode };
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Clinic App ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `${parsed.error} (${parsed.path || 'database'})`;
        }
      } catch {}

      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertTriangle size={26} />
            </div>
            <h2 className="text-base font-extrabold text-[#0B1B3A]">
              የሲስተም ስህተት ተፈጥሯል / System Error
            </h2>
            <p className="text-xs text-slate-600 break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <RefreshCw size={15} />
              <span>ገጹን እንደገና አስጀምር / Reload</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ClinicApp() {
  const [lang, setLang] = useState<LangMode>(() => {
    const saved = localStorage.getItem('bgr_clinic_lang');
    return saved === 'en' ? 'en' : 'am';
  });
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const changeLang = (next: LangMode) => {
    setLang(next);
    localStorage.setItem('bgr_clinic_lang', next);
  };

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  const [assets, setAssets] = useState<ClinicAssets>({});
  const [initializing, setInitializing] = useState(true);
  const [currentUser, setCurrentUser] = useState<ClinicUser | null>(null);
  const [profileReady, setProfileReady] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Navigation & active context
  const [activeView, setActiveView] = useState<ClinicView>('hub');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedPatient, setPreselectedPatient] = useState<ClinicPatient | null>(null);
  const [preselectedPoliceIdForReg, setPreselectedPoliceIdForReg] = useState<string>('');
  const [historyCardTarget, setHistoryCardTarget] = useState<string>('');
  const [quickScannerOpen, setQuickScannerOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickScannerOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Live Firestore collections
  const [patients, setPatients] = useState<ClinicPatient[]>([]);
  const [visits, setVisits] = useState<ClinicVisit[]>([]);
  const [inventory, setInventory] = useState<ClinicInventoryItem[]>([]);
  const [staffList, setStaffList] = useState<ClinicStaff[]>([]);
  const [dutyRoster, setDutyRoster] = useState<ClinicDutyRoster[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<ClinicAttendance[]>([]);
  const [clinicUsers, setClinicUsers] = useState<ClinicUser[]>([]);

  // Initial bootstrap & session restoration
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        await testFirestoreConnection();
        await bootstrapClinicAdminIfMissing();
        const loadedAssets = await fetchClinicAssets();
        if (!cancelled) setAssets(loadedAssets);

        const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as ClinicUser;
          if (parsed?.id && parsed?.role) {
            const uid = await ensureAnonymousFirebaseAuth();
            await setDoc(doc(db, 'profiles', uid), {
              email: `${parsed.username_lower}@clinic.bgrpolice.local`,
              username: parsed.username,
              role: parsed.role,
              active: true,
              user_doc_id: parsed.id,
              department: parsed.department || parsed.role,
              last_login: new Date().toISOString()
            });
            if (!cancelled) {
              setCurrentUser(parsed);
              setProfileReady(true);
            }
          }
        }
      } catch (e) {
        console.warn('Clinic init warning:', e);
        localStorage.removeItem(SESSION_STORAGE_KEY);
      } finally {
        if (!cancelled) setInitializing(false);
      }
    };
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to clinic collections once staff session + Firestore profile are active
  useEffect(() => {
    if (!currentUser || !profileReady) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_patients'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicPatient)
          );
          rows.sort((a, b) => (a.card_number || '').localeCompare(b.card_number || ''));
          setPatients(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_patients')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_visits'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicVisit)
          );
          rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
          setVisits(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_visits')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_inventory'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicInventoryItem)
          );
          rows.sort((a, b) => (a.name_am || '').localeCompare(b.name_am || ''));
          setInventory(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_inventory')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_staff'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicStaff)
          );
          rows.sort((a, b) => (a.full_name_am || '').localeCompare(b.full_name_am || ''));
          setStaffList(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_staff')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_duty_roster'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicDutyRoster)
          );
          rows.sort((a, b) => (b.duty_date || '').localeCompare(a.duty_date || ''));
          setDutyRoster(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_duty_roster')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'clinic_attendance'),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicAttendance)
          );
          rows.sort((a, b) => (b.clock_in_at || '').localeCompare(a.clock_in_at || ''));
          setAttendanceLogs(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_attendance')
      )
    );

    if (currentUser.role === 'Administrator') {
      unsubs.push(
        onSnapshot(
          collection(db, 'clinic_users'),
          (snap) => {
            const rows = snap.docs.map((d) => {
              const raw = d.data() as any;
              return {
                id: d.id,
                username: raw.username,
                username_lower: raw.username_lower,
                role: raw.role,
                full_name: raw.full_name || raw.username,
                department: raw.department || raw.role,
                staff_id: raw.staff_id,
                active: raw.active !== false
              } as ClinicUser;
            });
            setClinicUsers(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_users')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.id, currentUser?.role, profileReady]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const uname = loginUsername.trim().toLowerCase();
    if (!uname || !loginPassword) {
      setLoginError(t('እባክዎ የተጠቃሚ ስም እና የይለፍ ቃል ያስገቡ።', 'Enter username and password.'));
      return;
    }

    setLoginLoading(true);
    try {
      const uid = await ensureAnonymousFirebaseAuth();
      await bootstrapClinicAdminIfMissing();

      const q = query(
        collection(db, 'clinic_users'),
        where('username_lower', '==', uname),
        limit(1)
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        setLoginError(t('የተጠቃሚ ስም ወይም የይለፍ ቃል ትክክል አይደለም።', 'Invalid username or password.'));
        return;
      }

      const userDoc = snap.docs[0];
      const data = userDoc.data() as any;
      if (data.active === false) {
        setLoginError(t('ይህ አካውንት ተዘግቷል።', 'This account has been deactivated.'));
        return;
      }

      const valid = await verifyPassword(loginPassword, String(data.password || ''));
      if (!valid) {
        setLoginError(t('የተጠቃሚ ስም ወይም የይለፍ ቃል ትክክል አይደለም።', 'Invalid username or password.'));
        return;
      }

      // Upgrade legacy plaintext password if encountered
      if (!String(data.password || '').startsWith('pbkdf2_sha256$')) {
        const hashed = await hashPassword(loginPassword);
        await updateDoc(doc(db, 'clinic_users', userDoc.id), {
          password: hashed,
          updated_at: new Date().toISOString()
        }).catch(() => {});
      }

      await setDoc(doc(db, 'profiles', uid), {
        email: `${data.username_lower}@clinic.bgrpolice.local`,
        username: data.username,
        role: data.role,
        active: true,
        user_doc_id: userDoc.id,
        department: data.department || data.role,
        last_login: new Date().toISOString()
      });

      const sessionUser: ClinicUser = {
        id: userDoc.id,
        firebaseUid: uid,
        username: data.username,
        username_lower: data.username_lower,
        role: data.role,
        full_name: data.full_name || data.username,
        department: data.department || data.role,
        staff_id: data.staff_id,
        active: true
      };

      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionUser));
      setCurrentUser(sessionUser);
      setProfileReady(true);

      // Default landing route by role
      if (sessionUser.role === 'Doctor') setActiveView('doctor');
      else if (sessionUser.role === 'Lab') setActiveView('lab');
      else if (sessionUser.role === 'Injection') setActiveView('injection');
      else if (sessionUser.role === 'Pharmacy') setActiveView('pharmacy');
      else if (sessionUser.role === 'CardRoom') setActiveView('card_room');
      else setActiveView('hub');
    } catch (err: any) {
      setLoginError(err?.message || t('መግባት አልተቻለም።', 'Login failed.'));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setCurrentUser(null);
    setProfileReady(false);
    setPatients([]);
    setVisits([]);
    setInventory([]);
    setStaffList([]);
  };

  // --- Standalone QR Routes (work directly via phone QR scan without staff login) ---
  if (pathname === '/checkin' || pathname.startsWith('/checkin/')) {
    return (
      <ClinicErrorBoundary>
        <div className="min-h-screen bg-slate-100 p-4 sm:p-6">
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="bg-[#0B1B3A] text-white rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {(assets.health_logo || assets.police_logo) && (
                  <img
                    src={assets.health_logo || assets.police_logo}
                    alt="Logo"
                    className="w-10 h-10 object-contain"
                  />
                )}
                <div>
                  <h1 className="text-sm sm:text-base font-extrabold">
                    {t(
                      'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ — የታካሚ ራስ አገዝ ምዝገባ',
                      'BG Police Health Dept — Self Patient Registration'
                    )}
                  </h1>
                  <p className="text-xs text-slate-300">
                    {t(
                      'የፖሊስ መታወቂያዎን ስካን በማድረግ የህክምና ካርድ ያውጡ',
                      'Scan your Police Digital ID to generate your Medical Card'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => changeLang(lang === 'am' ? 'en' : 'am')}
                className="px-3 py-2 rounded-lg bg-white/10 text-xs font-bold shrink-0"
              >
                {lang === 'am' ? 'English' : 'አማርኛ'}
              </button>
            </div>
            <PatientRegistrationWizard assets={assets} lang={lang} mode="self_qr" />
          </div>
        </div>
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/attendance' || pathname.startsWith('/attendance/')) {
    return (
      <ClinicErrorBoundary>
        <AttendanceDutyView
          mode="standalone_qr"
          assets={assets}
          lang={lang}
          onChangeLang={changeLang}
        />
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/card' || pathname.startsWith('/card/')) {
    const cardNum = pathname.replace(/^\/card\/?/, '').split('/')[0] || '';
    return (
      <ClinicErrorBoundary>
        <PatientHistoryPortal
          initialCardNumber={decodeURIComponent(cardNum)}
          standalone
          assets={assets}
          lang={lang}
          onChangeLang={changeLang}
        />
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/live' || pathname.startsWith('/live/')) {
    return (
      <ClinicErrorBoundary>
        <div className="min-h-screen bg-slate-100 p-4 sm:p-6">
          <LiveQueueScreen assets={assets} lang={lang} />
        </div>
      </ClinicErrorBoundary>
    );
  }

  // Loading gate
  if (initializing) {
    return (
      <div className="min-h-screen bg-[#0B1B3A] flex flex-col items-center justify-center gap-3 text-white">
        <Loader2 className="animate-spin text-[#C89B2B]" size={42} />
        <p className="text-xs font-semibold text-slate-300">
          {t('ሲስተሙን በማስጀመር ላይ...', 'Initializing Health Department System...')}
        </p>
      </div>
    );
  }

  // Login Gate
  if (!currentUser) {
    return (
      <ClinicErrorBoundary>
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-[#0B1B3A] text-white p-6 text-center space-y-3 relative">
              <button
                type="button"
                onClick={() => changeLang(lang === 'am' ? 'en' : 'am')}
                className="absolute top-4 right-4 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1"
              >
                <Languages size={13} />
                <span>{lang === 'am' ? 'EN' : 'አማ'}</span>
              </button>

              <div className="flex items-center justify-center gap-3">
                {assets.eth_flag && (
                  <img
                    src={assets.eth_flag}
                    alt="Ethiopia"
                    className="w-9 h-6 object-cover rounded shadow-sm"
                  />
                )}
                <div className="w-16 h-16 rounded-2xl bg-white/10 border border-[#C89B2B] flex items-center justify-center overflow-hidden">
                  {assets.health_logo || assets.police_logo ? (
                    <img
                      src={assets.health_logo || assets.police_logo}
                      alt="Health Logo"
                      className="w-14 h-14 object-contain"
                    />
                  ) : (
                    <Shield size={32} className="text-[#C89B2B]" />
                  )}
                </div>
                {assets.bgr_flag && (
                  <img
                    src={assets.bgr_flag}
                    alt="BGR"
                    className="w-9 h-6 object-cover rounded shadow-sm"
                  />
                )}
              </div>

              <div>
                <h1 className="text-base sm:text-lg font-extrabold leading-snug">
                  {t(
                    'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ሲስተም',
                    'Benishangul-Gumuz Police Health Dept.'
                  )}
                </h1>
                <p className="text-xs text-slate-300 mt-1">
                  {t(
                    'የታካሚ ካርድ፣ ህክምና፣ ላብ፣ ፋርማሲ እና የባለሙያ አቴንዳንስ',
                    'Digital Medical Card, Clinical Workflow, Pharmacy & Attendance'
                  )}
                </p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('የተጠቃሚ ስም (Username)', 'Username')}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('የይለፍ ቃል (Password)', 'Password')}
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
                />
              </div>

              {loginError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full min-h-[48px] rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loginLoading ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Lock size={17} />
                )}
                <span>{loginLoading ? t('በመግባት ላይ...', 'Signing in...') : t('ግባ (Login)', 'Sign In')}</span>
              </button>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {t('መጀመሪያ መግቢያ፡', 'Default setup:')} <strong className="font-mono">admin / admin</strong>
                </span>
                <div className="flex gap-2">
                  <a
                    href="/live"
                    className="font-bold text-[#0B1B3A] underline"
                  >
                    {t('ቀጥታ ወረፋ', 'Live Screen')}
                  </a>
                  <a
                    href="/attendance"
                    className="font-bold text-[#0B1B3A] underline"
                  >
                    {t('QR አቴንዳንስ', 'QR Attendance')}
                  </a>
                </div>
              </div>
            </form>
          </div>
        </div>
      </ClinicErrorBoundary>
    );
  }

  // Dashboard Metrics
  const today = todayDateKey();
  const todayVisits = visits.filter((v) => v.date_key === today);
  const doctorWaiting = todayVisits.filter((v) => v.current_stage === 'doctor').length;
  const labWaiting = todayVisits.filter((v) => v.current_stage === 'lab').length;
  const injectionWaiting = todayVisits.filter((v) => v.current_stage === 'injection').length;
  const pharmacyWaiting = todayVisits.filter((v) => v.current_stage === 'pharmacy').length;
  const zeroStockCount = inventory.filter((i) => i.quantity <= 0).length;
  const lowStockCount = inventory.filter(
    (i) => i.quantity > 0 && i.quantity <= (i.min_threshold || 10)
  ).length;
  const expiryAlertCount = inventory.filter((i) => {
    const st = getInventoryExpiryStatus(i.expiry_date).status;
    return st === 'expired' || st === 'expiring_soon';
  }).length;
  const onDutyCount = staffList.filter((s) => s.is_on_duty_now).length;

  const upcomingAppointments = visits.filter(
    (v) => v.appointment?.date && v.appointment.status === 'scheduled'
  );

  const navItems: {
    id: ClinicView;
    labelAm: string;
    labelEn: string;
    icon: React.FC<{ size?: number; className?: string }>;
    badge?: number;
    adminOnly?: boolean;
  }[] = [
    { id: 'hub', labelAm: 'ዋና ማዕከል (Hub)', labelEn: 'Command Hub', icon: LayoutGrid },
    { id: 'register', labelAm: 'አዲስ ካርድ ምዝገባ', labelEn: 'Register & Card', icon: QrCode },
    { id: 'card_room', labelAm: 'ካርድ ክፍል', labelEn: 'Card Room', icon: ClipboardList },
    {
      id: 'doctor',
      labelAm: 'ሀኪም ክፍል',
      labelEn: 'Doctor Room',
      icon: Stethoscope,
      badge: doctorWaiting
    },
    { id: 'lab', labelAm: 'ላቦራቶሪ', labelEn: 'Laboratory', icon: FlaskConical, badge: labWaiting },
    {
      id: 'injection',
      labelAm: 'መርፌ ክፍል',
      labelEn: 'Injection Room',
      icon: Syringe,
      badge: injectionWaiting
    },
    {
      id: 'pharmacy',
      labelAm: 'ፋርማሲ እና መጋዘን',
      labelEn: 'Pharmacy & Store',
      icon: Pill,
      badge: pharmacyWaiting
    },
    {
      id: 'appointments',
      labelAm: 'ቀጠሮዎች',
      labelEn: 'Appointments',
      icon: Calendar,
      badge: upcomingAppointments.length
    },
    { id: 'live_screen', labelAm: 'ቀጥታ ወረፋ ስክሪን', labelEn: 'Live Queue Screen', icon: Monitor },
    { id: 'attendance', labelAm: 'አቴንዳንስ እና ዲዉቲ', labelEn: 'Attendance & Duty', icon: UserCheck },
    { id: 'history', labelAm: 'የታካሚ ታሪክ', labelEn: 'Back History', icon: History },
    {
      id: 'admin',
      labelAm: 'አስተዳደር እና ሎጎ',
      labelEn: 'Admin & Assets',
      icon: Settings,
      adminOnly: true
    }
  ];

  const visibleNav = navItems.filter(
    (item) => !item.adminOnly || currentUser.role === 'Administrator'
  );

  return (
    <ClinicErrorBoundary>
      <div className="min-h-screen bg-slate-100 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-[#0B1B3A] text-white border-b border-white/10 px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden min-w-[44px] min-h-[44px] rounded-xl bg-white/10 flex items-center justify-center"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#C89B2B]/60 flex items-center justify-center overflow-hidden shrink-0">
              {assets.health_logo || assets.police_logo ? (
                <img
                  src={assets.health_logo || assets.police_logo}
                  alt="Health Logo"
                  className="w-8 h-8 object-contain"
                />
              ) : (
                <Shield size={20} className="text-[#C89B2B]" />
              )}
            </div>

            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">
                {t('የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ', 'BG Police Health Department')}
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {currentUser.full_name} • <span className="text-[#C89B2B] font-bold">{currentUser.role}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQuickScannerOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#C89B2B] hover:bg-[#b58922] text-[#0B1B3A] text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Ctrl+K"
            >
              <QrCode size={16} />
              <span className="hidden sm:inline">{t('ፈጣን QR ስካን', 'Quick QR Scan')}</span>
              <span className="sm:hidden">{t('ስካን', 'Scan')}</span>
            </button>
            <button
              type="button"
              onClick={() => changeLang(lang === 'am' ? 'en' : 'am')}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Languages size={15} />
              <span>{lang === 'am' ? 'EN' : 'አማ'}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">{t('ውጣ', 'Logout')}</span>
            </button>
          </div>
        </header>

        <div className="flex-1 flex relative">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 p-3 gap-1 shrink-0">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition-colors ${
                    active
                      ? 'bg-[#0B1B3A] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon size={17} className={active ? 'text-[#C89B2B]' : 'text-slate-500'} />
                    <span className="truncate">{t(item.labelAm, item.labelEn)}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums ${
                        active ? 'bg-[#C89B2B] text-[#0B1B3A]' : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-72 max-w-[85vw] h-full bg-white p-3 space-y-1 overflow-y-auto"
              >
                <div className="px-3 py-2 text-xs font-extrabold text-slate-400 uppercase">
                  {t('የክሊኒኩ ክፍሎች', 'Clinic Stations')}
                </div>
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveView(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between ${
                        active ? 'bg-[#0B1B3A] text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon size={17} />
                        <span>{t(item.labelAm, item.labelEn)}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[11px] font-mono">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Workspace */}
          <main className="flex-1 p-3 sm:p-5 lg:p-6 min-w-0 max-w-7xl mx-auto w-full">
            {activeView === 'hub' && (
              <div className="space-y-5">
                {/* Quick QR Triage Action Bar */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#0B1B3A] text-[#C89B2B] flex items-center justify-center shrink-0">
                      <QrCode size={24} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3A]">
                        {t(
                          'ፈጣን የQR ስካን አገልግሎት (ታካሚ፣ መታወቂያ እና ባለሙያ)',
                          'Instant QR Check-In & History Lookup'
                        )}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t(
                          'የታካሚ ካርድ፣ የፖሊስ መታወቂያ ወይም የባለሙያ ኮድ በቀጥታ በካሜራ ስካን ያድርጉ (Ctrl+K)',
                          'Scan a Patient Medical Card, Police Digital ID, or Staff Attendance code from anywhere (Ctrl+K)'
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickScannerOpen(true)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <QrCode size={17} className="text-[#C89B2B]" />
                    <span>{t('QR ስካነር ክፈት', 'Open QR Scanner')}</span>
                  </button>
                </div>

                {/* Zero / Low Stock & Expiry Warning Banner */}
                {(zeroStockCount > 0 || lowStockCount > 0 || expiryAlertCount > 0) && (
                  <div
                    className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
                      expiryAlertCount > 0
                        ? 'bg-red-50 border-red-300 text-red-950'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        size={18}
                        className={expiryAlertCount > 0 ? 'text-red-600 shrink-0' : 'text-amber-700 shrink-0'}
                      />
                      <span>
                        {t(
                          `የመድሀኒት መጋዘን ማስጠንቀቂያ፡ ${zeroStockCount} አልቋል፣ ${lowStockCount} በማለቅ ላይ፣ ${expiryAlertCount} የመጠቀሚያ ጊዜው ያለፈ / ≤ 30 ቀን።`,
                          `Pharmacy Store Alert: ${zeroStockCount} out of stock, ${lowStockCount} low stock, ${expiryAlertCount} expired or expiring ≤ 30 days.`
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveView('pharmacy')}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold"
                    >
                      {t('ወደ ፋርማሲ ሂድ', 'Open Pharmacy Store')}
                    </button>
                  </div>
                )}

                {/* KPI Overview */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500">
                      {t('የተመዘገቡ ታካሚዎች (ካርድ)', 'Registered Medical Cards')}
                    </div>
                    <div className="text-2xl font-black text-[#0B1B3A] tabular-nums mt-1">
                      {patients.length}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500">
                      {t('የዛሬ ጉብኝቶች', 'Today’s Visits')}
                    </div>
                    <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">
                      {todayVisits.length}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500">
                      {t('በስራ ላይ ያሉ ባለሙያዎች', 'Staff Clocked In')}
                    </div>
                    <div className="text-2xl font-black text-[#0B1B3A] tabular-nums mt-1">
                      {onDutyCount}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500">
                      {t('የተያዙ ቀጠሮዎች', 'Scheduled Appointments')}
                    </div>
                    <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
                      {upcomingAppointments.length}
                    </div>
                  </div>
                </div>

                {/* All-in-One Quick Access Grid */}
                <div>
                  <h2 className="text-sm font-extrabold text-[#0B1B3A] mb-3">
                    {t('ሁሉም የክሊኒኩ አገልግሎቶች በአንድ ገጽ', 'All Health Department Stations')}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {visibleNav
                      .filter((n) => n.id !== 'hub')
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveView(item.id)}
                            className="text-left bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all shadow-xs"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-xl bg-[#0B1B3A] text-[#C89B2B] flex items-center justify-center shrink-0">
                                <Icon size={20} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold text-slate-900 truncate">
                                  {t(item.labelAm, item.labelEn)}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {t('ክፍሉን ክፈት', 'Open workspace')}
                                </div>
                              </div>
                            </div>
                            {item.badge !== undefined && item.badge > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black font-mono tabular-nums">
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {activeView === 'register' && (
              <PatientRegistrationWizard
                assets={assets}
                lang={lang}
                mode="card_room"
                initialPoliceId={preselectedPoliceIdForReg}
                onCompleteAndDispatch={(patient) => {
                  setPreselectedPoliceIdForReg('');
                  setPreselectedPatient(patient);
                  setActiveView('card_room');
                }}
              />
            )}

            {activeView === 'card_room' && (
              <CardRoomView
                patients={patients}
                visits={visits}
                staffList={staffList}
                assets={assets}
                lang={lang}
                preselectedPatient={preselectedPatient}
                onGoRegister={() => setActiveView('register')}
                onViewHistory={(cardNumber) => {
                  setHistoryCardTarget(cardNumber);
                  setActiveView('history');
                }}
              />
            )}

            {activeView === 'doctor' && (
              <DoctorView
                visits={visits}
                inventory={inventory}
                currentUserName={currentUser.full_name}
                lang={lang}
                onViewPatientHistory={(cardNumber) => {
                  setHistoryCardTarget(cardNumber);
                  setActiveView('history');
                }}
              />
            )}

            {activeView === 'lab' && (
              <LabView visits={visits} currentUserName={currentUser.full_name} lang={lang} />
            )}

            {activeView === 'injection' && (
              <InjectionView
                visits={visits}
                currentUserName={currentUser.full_name}
                lang={lang}
              />
            )}

            {activeView === 'pharmacy' && (
              <PharmacyInventoryView
                visits={visits}
                inventory={inventory}
                currentUserName={currentUser.full_name}
                lang={lang}
              />
            )}

            {activeView === 'appointments' && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#0B1B3A]">
                      {t('የታካሚዎች ቀጠሮ እና የተመላላሽ መርፌ ዝርዝር', 'Scheduled Appointments & Injection Follow-Ups')}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t(
                        'ቀጠሮ ያላቸው ታካሚዎች ሲመጡ በአንድ ጠቅታ ወደ ካርድ ክፍል ወይም ታሪክ ይግቡ',
                        'Manage scheduled follow-up & repeat injection appointments'
                      )}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold tabular-nums">
                    {upcomingAppointments.length}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {upcomingAppointments.length === 0 ? (
                    <div className="py-14 text-center text-xs text-slate-400">
                      {t('አሁን የተያዘ ቀጠሮ የለም።', 'No scheduled appointments found.')}
                    </div>
                  ) : (
                    upcomingAppointments.map((v) => (
                      <div
                        key={v.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-[#0B1B3A] text-[#C89B2B] text-xs font-mono font-bold">
                              #{v.card_number}
                            </span>
                            <span className="text-sm font-extrabold text-slate-900">
                              {lang === 'am' ? v.patient_name_am : v.patient_name_en || v.patient_name_am}
                            </span>
                            {v.patient_relation !== 'self' && (
                              <span className="text-xs text-slate-500">({v.patient_relation})</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-3">
                            <span className="font-mono font-bold text-amber-800">
                              {v.appointment?.date} {v.appointment?.time || ''}
                            </span>
                            <span>{v.appointment?.reason}</span>
                            {v.appointment?.is_injection_followup && (
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                                {t('ተመላላሽ መርፌ', 'Injection Follow-up')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryCardTarget(v.card_number);
                              setActiveView('history');
                            }}
                            className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            {t('ታሪክ እይ', 'Back History')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const pat = patients.find((p) => p.card_number === v.card_number) || null;
                              setPreselectedPatient(pat);
                              setActiveView('card_room');
                            }}
                            className="min-h-[38px] px-3 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold"
                          >
                            {t('ወደ ካርድ ክፍል አስገባ', 'Check-In')}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeView === 'live_screen' && (
              <LiveQueueScreen assets={assets} lang={lang} />
            )}

            {activeView === 'attendance' && (
              <AttendanceDutyView
                mode="full"
                staffList={staffList}
                dutyRoster={dutyRoster}
                attendanceLogs={attendanceLogs}
                assets={assets}
                isAdmin={currentUser.role === 'Administrator'}
                lang={lang}
              />
            )}

            {activeView === 'history' && (
              <PatientHistoryPortal
                initialCardNumber={historyCardTarget}
                patients={patients}
                visits={visits}
                assets={assets}
                lang={lang}
              />
            )}

            {activeView === 'admin' && currentUser.role === 'Administrator' && (
              <AdminSettingsView
                currentUser={currentUser}
                clinicUsers={clinicUsers}
                staffList={staffList}
                assets={assets}
                onAssetsUpdated={setAssets}
                onCurrentUserUpdated={(updated) => {
                  setCurrentUser(updated);
                  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
                }}
                lang={lang}
              />
            )}
          </main>
        </div>

        <QuickQRScannerOverlay
          open={quickScannerOpen}
          onClose={() => setQuickScannerOpen(false)}
          lang={lang}
          patients={patients}
          staffList={staffList}
          onCheckInPatient={(patient) => {
            setPreselectedPatient(patient);
            setActiveView('card_room');
          }}
          onViewPatientHistory={(cardNumber) => {
            setHistoryCardTarget(cardNumber);
            setActiveView('history');
          }}
          onRegisterPoliceMember={(policeIdNumber) => {
            setPreselectedPoliceIdForReg(policeIdNumber);
            setActiveView('register');
          }}
          onOpenAttendancePage={() => setActiveView('attendance')}
        />
      </div>
    </ClinicErrorBoundary>
  );
}
