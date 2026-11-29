import React, { Component, ErrorInfo, ReactNode, Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCheck,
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
  ShieldCheck,
  Sparkles,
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
  orderBy,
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
  markNotificationRead,
  testFirestoreConnection
} from './firestoreService';
import {
  ClinicAssets,
  ClinicAttendance,
  ClinicConsultation,
  ClinicDutyRoster,
  ClinicInventoryItem,
  ClinicNotification,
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
import type { AssistantDepartment } from './components/ClinicalAssistantPanel';
import loginLandscapeBg from '../assets/images/login_green_sea_landscape_1795947537582.jpg';

const PatientRegistrationWizard = lazy(() =>
  import('./components/PatientRegistrationWizard').then((m) => ({
    default: m.PatientRegistrationWizard
  }))
);
const CardRoomView = lazy(() =>
  import('./components/CardRoomView').then((m) => ({ default: m.CardRoomView }))
);
const DoctorView = lazy(() =>
  import('./components/DoctorView').then((m) => ({ default: m.DoctorView }))
);
const LabView = lazy(() =>
  import('./components/LabView').then((m) => ({ default: m.LabView }))
);
const InjectionView = lazy(() =>
  import('./components/InjectionView').then((m) => ({ default: m.InjectionView }))
);
const PharmacyInventoryView = lazy(() =>
  import('./components/PharmacyInventoryView').then((m) => ({
    default: m.PharmacyInventoryView
  }))
);
const LiveQueueScreen = lazy(() =>
  import('./components/LiveQueueScreen').then((m) => ({ default: m.LiveQueueScreen }))
);
const AttendanceDutyView = lazy(() =>
  import('./components/AttendanceDutyView').then((m) => ({
    default: m.AttendanceDutyView
  }))
);
const PatientHistoryPortal = lazy(() =>
  import('./components/PatientHistoryPortal').then((m) => ({
    default: m.PatientHistoryPortal
  }))
);
const AdminSettingsView = lazy(() =>
  import('./components/AdminSettingsView').then((m) => ({ default: m.AdminSettingsView }))
);
const QuickQRScannerOverlay = lazy(() =>
  import('./components/QuickQRScannerOverlay').then((m) => ({
    default: m.QuickQRScannerOverlay
  }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const ClinicalAssistantPanel = lazy(() =>
  import('./components/ClinicalAssistantPanel').then((m) => ({
    default: m.ClinicalAssistantPanel
  }))
);
const SystemDocumentationView = lazy(() =>
  import('./components/SystemDocumentationView').then((m) => ({
    default: m.SystemDocumentationView
  }))
);

const LazyPanelFallback: React.FC = () => (
  <div className="min-h-[240px] bg-white border border-slate-200 rounded-2xl flex flex-col items-center justify-center gap-2.5 text-slate-500">
    <Loader2 size={28} className="animate-spin text-[#0B1B3A]" />
    <span className="text-xs font-bold">በመጫን ላይ... / Loading workspace...</span>
  </div>
);

const SESSION_STORAGE_KEY = 'bgr_clinic_session_v1';
const LOGIN_GUARD_STORAGE_KEY = 'bgr_clinic_login_guard_v1';
const IDLE_AUTO_LOGOUT_MS = 20 * 60 * 1000;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 60 * 1000;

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

  // Login form & brute-force protection state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(LOGIN_GUARD_STORAGE_KEY);
      if (raw) return Number(JSON.parse(raw).attempts || 0);
    } catch {}
    return 0;
  });
  const [lockoutUntilMs, setLockoutUntilMs] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(LOGIN_GUARD_STORAGE_KEY);
      if (raw) {
        const until = Number(JSON.parse(raw).lockoutUntil || 0);
        return until > Date.now() ? until : 0;
      }
    } catch {}
    return 0;
  });
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  // Navigation & active context
  const [activeView, setActiveView] = useState<ClinicView>('hub');
  const [viewHistory, setViewHistory] = useState<ClinicView[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedPatient, setPreselectedPatient] = useState<ClinicPatient | null>(null);
  const [preselectedPoliceIdForReg, setPreselectedPoliceIdForReg] = useState<string>('');
  const [historyCardTarget, setHistoryCardTarget] = useState<string>('');
  const [quickScannerOpen, setQuickScannerOpen] = useState(false);

  // Clinical AI Helper & Peer Consultation Modal state
  const [assistantModalOpen, setAssistantModalOpen] = useState(false);
  const [assistantDept, setAssistantDept] = useState<AssistantDepartment>('doctor');
  const [assistantContext, setAssistantContext] = useState('');
  const [assistantCardNumber, setAssistantCardNumber] = useState('');
  const [assistantVisitId, setAssistantVisitId] = useState('');

  const navigateTo = (nextView: ClinicView) => {
    setActiveView((prev) => {
      if (prev !== nextView) {
        setViewHistory((hist) => [...hist.slice(-19), prev]);
      }
      return nextView;
    });
  };

  const goBack = () => {
    setViewHistory((hist) => {
      if (hist.length === 0) {
        setActiveView('hub');
        return hist;
      }
      const prev = hist[hist.length - 1];
      setActiveView(prev);
      return hist.slice(0, -1);
    });
  };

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
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);
  const [consultations, setConsultations] = useState<ClinicConsultation[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toastNotif, setToastNotif] = useState<ClinicNotification | null>(null);
  const initialNotifLoadedRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  // Initial bootstrap & session restoration (parallelized for fast startup on slow networks)
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        void testFirestoreConnection();

        const restoreSession = async () => {
          const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
          if (!rawSession) return;
          const parsed = JSON.parse(rawSession) as ClinicUser;
          if (!parsed?.id || !parsed?.role) return;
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
        };

        const [loadedAssets] = await Promise.all([
          fetchClinicAssets(),
          bootstrapClinicAdminIfMissing().catch((e) =>
            console.warn('Bootstrap notice:', e)
          ),
          restoreSession()
        ]);

        if (!cancelled) setAssets(loadedAssets);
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
        query(collection(db, 'clinic_visits'), orderBy('created_at', 'desc'), limit(250)),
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
        query(collection(db, 'clinic_attendance'), orderBy('clock_in_at', 'desc'), limit(200)),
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

    unsubs.push(
      onSnapshot(
        query(collection(db, 'clinic_notifications'), orderBy('created_at', 'desc'), limit(60)),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicNotification)
          );
          rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
          const recent = rows;
          setNotifications(recent);

          if (!initialNotifLoadedRef.current) {
            recent.forEach((n) => seenNotifIdsRef.current.add(n.id));
            initialNotifLoadedRef.current = true;
          } else {
            const fresh = recent.find(
              (n) =>
                !seenNotifIdsRef.current.has(n.id) &&
                (!n.read_by || !n.read_by.includes(currentUser.id)) &&
                (!n.target_role ||
                  n.target_role === 'all' ||
                  n.target_role === currentUser.role ||
                  currentUser.role === 'Administrator')
            );
            recent.forEach((n) => seenNotifIdsRef.current.add(n.id));
            if (fresh) {
              setToastNotif(fresh);
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_notifications')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'clinic_consultations'), orderBy('created_at', 'desc'), limit(80)),
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicConsultation)
          );
          rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
          setConsultations(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_consultations')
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

  useEffect(() => {
    if (!toastNotif) return;
    const timer = setTimeout(() => setToastNotif(null), 6500);
    return () => clearTimeout(timer);
  }, [toastNotif]);

  // Brute-force login cooldown countdown
  useEffect(() => {
    if (!lockoutUntilMs || lockoutUntilMs <= Date.now()) {
      setLockSecondsLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.ceil((lockoutUntilMs - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockoutUntilMs(0);
        setLockSecondsLeft(0);
        localStorage.removeItem(LOGIN_GUARD_STORAGE_KEY);
      } else {
        setLockSecondsLeft(remaining);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [lockoutUntilMs]);

  // 20-minute idle auto-logout security guard
  useEffect(() => {
    if (!currentUser) return;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        setCurrentUser(null);
        setProfileReady(false);
        setPatients([]);
        setVisits([]);
        setInventory([]);
        setStaffList([]);
        setNotifications([]);
        setConsultations([]);
        setNotifOpen(false);
        setToastNotif(null);
        setAssistantModalOpen(false);
        setViewHistory([]);
        setActiveView('hub');
        initialNotifLoadedRef.current = false;
        seenNotifIdsRef.current.clear();
        setLoginError(
          t(
            'ለ20 ደቂቃ እንቅስቃሴ ስላልነበረ ለደህንነት ሲባል ሲስተሙ በራሱ ዘግቷል። እባክዎ እንደገና ይግቡ።',
            'Session locked after 20 minutes of inactivity for security. Please sign in again.'
          )
        );
      }, IDLE_AUTO_LOGOUT_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
    };
  }, [currentUser?.id]);

  const recordFailedLoginAttempt = () => {
    const nextAttempts = failedAttempts + 1;
    if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      const until = Date.now() + LOGIN_LOCKOUT_MS;
      setFailedAttempts(0);
      setLockoutUntilMs(until);
      localStorage.setItem(
        LOGIN_GUARD_STORAGE_KEY,
        JSON.stringify({ attempts: 0, lockoutUntil: until })
      );
      setLoginError(
        t(
          '5 ጊዜ የተሳሳተ መግቢያ ስለተሞከረ ለ60 ሰከንድ ተቆልፏል።',
          'Too many failed login attempts. Locked for 60 seconds.'
        )
      );
    } else {
      setFailedAttempts(nextAttempts);
      localStorage.setItem(
        LOGIN_GUARD_STORAGE_KEY,
        JSON.stringify({ attempts: nextAttempts, lockoutUntil: 0 })
      );
      setLoginError(
        t(
          `የተጠቃሚ ስም ወይም የይለፍ ቃል ትክክል አይደለም (${nextAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS})።`,
          `Invalid username or password (attempt ${nextAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}).`
        )
      );
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (lockoutUntilMs > Date.now()) {
      const secs = Math.max(1, Math.ceil((lockoutUntilMs - Date.now()) / 1000));
      setLoginError(
        t(`እባክዎ ${secs} ሰከንድ ይጠብቁ።`, `Login temporarily locked. Try again in ${secs}s.`)
      );
      return;
    }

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
        recordFailedLoginAttempt();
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
        recordFailedLoginAttempt();
        return;
      }

      // Reset brute-force counter on successful authentication
      setFailedAttempts(0);
      setLockoutUntilMs(0);
      localStorage.removeItem(LOGIN_GUARD_STORAGE_KEY);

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

      setViewHistory([]);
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
    setNotifications([]);
    setNotifOpen(false);
    setToastNotif(null);
    setViewHistory([]);
    setActiveView('hub');
    initialNotifLoadedRef.current = false;
    seenNotifIdsRef.current.clear();
  };

  // --- Standalone QR Routes (strictly isolated — zero links into main staff workspace) ---
  if (pathname === '/checkin' || pathname.startsWith('/checkin/')) {
    return (
      <ClinicErrorBoundary>
        <div className="min-h-screen bg-slate-100 p-4 sm:p-6">
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="bg-[#0B1B3A] text-white rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {(assets.health_logo || assets.police_logo) && (
                  <div className="w-11 h-11 rounded-full border-2 border-[#C89B2B] bg-white/10 overflow-hidden flex items-center justify-center shrink-0">
                    <img
                      src={assets.health_logo || assets.police_logo}
                      alt="Logo"
                      className="w-full h-full object-cover rounded-full"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-extrabold truncate">
                    {t(
                      'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም — የታካሚ ራስ አገዝ ምዝገባ',
                      'BG Police Health Dept. Digital System — Self Patient Registration'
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
            <Suspense fallback={<LazyPanelFallback />}>
              <PatientRegistrationWizard assets={assets} lang={lang} mode="self_qr" />
            </Suspense>
          </div>
        </div>
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/attendance' || pathname.startsWith('/attendance/')) {
    return (
      <ClinicErrorBoundary>
        <Suspense fallback={<LazyPanelFallback />}>
          <AttendanceDutyView
            mode="standalone_qr"
            assets={assets}
            lang={lang}
            onChangeLang={changeLang}
          />
        </Suspense>
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/card' || pathname.startsWith('/card/')) {
    const cardNum = pathname.replace(/^\/card\/?/, '').split('/')[0] || '';
    return (
      <ClinicErrorBoundary>
        <Suspense fallback={<LazyPanelFallback />}>
          <PatientHistoryPortal
            initialCardNumber={decodeURIComponent(cardNum)}
            standalone
            lockedToInitialCard
            assets={assets}
            lang={lang}
            onChangeLang={changeLang}
          />
        </Suspense>
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/my-card' || pathname.startsWith('/my-card/')) {
    const cardNum = pathname.replace(/^\/my-card\/?/, '').split('/')[0] || '';
    return (
      <ClinicErrorBoundary>
        <Suspense fallback={<LazyPanelFallback />}>
          <PatientHistoryPortal
            initialCardNumber={decodeURIComponent(cardNum)}
            standalone
            requireVerification
            assets={assets}
            lang={lang}
            onChangeLang={changeLang}
            onBackToLogin={() => {
              window.location.href = '/';
            }}
          />
        </Suspense>
      </ClinicErrorBoundary>
    );
  }

  if (pathname === '/live' || pathname.startsWith('/live/')) {
    return (
      <ClinicErrorBoundary>
        <div className="min-h-screen bg-slate-100 p-4 sm:p-6">
          <Suspense fallback={<LazyPanelFallback />}>
            <LiveQueueScreen assets={assets} lang={lang} />
          </Suspense>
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
    const emblemSrc = assets.police_logo || assets.health_logo;
    return (
      <ClinicErrorBoundary>
        <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#06182c] via-[#09322b] to-[#081d38] flex flex-col items-center justify-between px-4 py-6 sm:py-8">
          {/* Scenic Green Plain & Sea Watermark Background */}
          <img
            src={loginLandscapeBg}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#06182c]/70 via-[#083029]/45 to-[#06182c]/85"
          />

          {/* Top Bar */}
          <div className="relative z-10 w-full max-w-5xl flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-emerald-400/30 text-[11px] font-bold text-emerald-200">
              <ShieldCheck size={13} className="text-[#fbbf24]" />
              <span>
                {t(
                  'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም • የውስጥ የተጠበቀ',
                  'BG Police Health Dept. Digital System • Internal Protected'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => changeLang(lang === 'am' ? 'en' : 'am')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Languages size={14} className="text-[#fbbf24]" />
              <span>{lang === 'am' ? 'English' : 'አማርኛ'}</span>
            </button>
          </div>

          {/* Center Login Stack */}
          <div className="relative z-10 w-full max-w-lg my-4 flex flex-col items-center">
            {/* Scenic Emblem: Left Waving Flag | Center Rotating Circular Logo | Right Waving Flag */}
            <div className="flex items-end justify-center gap-4 sm:gap-7 mb-4">
              {/* Left Flagpole + Ethiopian Flag */}
              <div className="flex items-start pb-1">
                <div className="w-1.5 h-16 sm:h-20 rounded-full bg-gradient-to-b from-amber-300 via-slate-200 to-slate-500 shadow" />
                <div className="-ml-0.5 mt-0.5 w-16 h-10 sm:w-20 sm:h-12 rounded-r-md overflow-hidden shadow-lg border border-white/30 animate-flag-wave">
                  {assets.eth_flag ? (
                    <img
                      src={assets.eth_flag}
                      alt="Ethiopian Flag"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col">
                      <div className="flex-1 bg-[#009a44]" />
                      <div className="flex-1 bg-[#fedd00]" />
                      <div className="flex-1 bg-[#ef3340]" />
                    </div>
                  )}
                </div>
              </div>

              {/* Center Floating & Slowly Rotating Circular Police Logo (NO square box) */}
              <div className="relative flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute -inset-2 rounded-full bg-gradient-to-tr from-[#fbbf24]/50 via-emerald-400/40 to-sky-400/50 blur-md"
                />
                <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-gradient-to-br from-[#fbbf24] via-emerald-400 to-[#fbbf24] shadow-2xl animate-logo-spin-float">
                  <div className="w-full h-full rounded-full bg-white/95 overflow-hidden flex items-center justify-center">
                    {emblemSrc ? (
                      <img
                        src={emblemSrc}
                        alt="Police Health Circular Logo"
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <Shield size={46} className="text-[#0B1B3A]" />
                    )}
                  </div>
                </div>
              </div>

              {/* Right Flagpole + Benishangul-Gumuz Regional Flag */}
              <div className="flex items-start pb-1">
                <div className="-mr-0.5 mt-0.5 w-16 h-10 sm:w-20 sm:h-12 rounded-l-md overflow-hidden shadow-lg border border-white/30 animate-flag-wave-reverse">
                  {assets.bgr_flag ? (
                    <img
                      src={assets.bgr_flag}
                      alt="Benishangul-Gumuz Flag"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col">
                      <div className="flex-1 bg-[#0f172a]" />
                      <div className="flex-1 bg-[#009a44]" />
                      <div className="flex-1 bg-[#fbbf24]" />
                    </div>
                  )}
                </div>
                <div className="w-1.5 h-16 sm:h-20 rounded-full bg-gradient-to-b from-amber-300 via-slate-200 to-slate-500 shadow" />
              </div>
            </div>

            {/* Colorful Institutional Headings */}
            <div className="text-center mb-4 px-2">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-[#fef08a] via-[#ffffff] to-[#6ee7b7] bg-clip-text text-transparent drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] leading-snug">
                {t(
                  'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም',
                  'Benishangul-Gumuz Police Health Dept. Digital System'
                )}
              </h1>
              <p className="text-xs sm:text-sm font-bold text-[#fde68a] mt-1 drop-shadow">
                {t(
                  'የታካሚ ካርድ፣ ህክምና፣ ላቦራቶሪ፣ ፋርማሲ፣ ብልህ አጋዥ፣ ሪፖርት እና የባለሙያ አቴንዳንስ',
                  'Digital Medical Cards, Clinical Flow, Lab, Pharmacy, AI Clinical Helper & Attendance'
                )}
              </p>
            </div>

            {/* Login Card */}
            <div className="w-full bg-white/95 backdrop-blur-md border border-emerald-200/70 rounded-2xl shadow-2xl overflow-hidden">
              <div className="h-1.5 w-full flex">
                <div className="flex-1 bg-[#047857]" />
                <div className="flex-1 bg-[#f59e0b]" />
                <div className="flex-1 bg-[#dc2626]" />
                <div className="flex-1 bg-[#0B1B3A]" />
              </div>

              <form onSubmit={handleLogin} className="p-5 sm:p-6 space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#0B1B3A] mb-1">
                    {t('የተጠቃሚ ስም (Username)', 'Username')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#0B1B3A] mb-1">
                    {t('የይለፍ ቃል (Password)', 'Password')}
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {loginError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                    {loginError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginLoading || lockSecondsLeft > 0}
                  className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#0B1B3A] via-[#0f3460] to-[#047857] hover:brightness-110 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-60"
                >
                  {loginLoading ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Lock size={17} className="text-[#fbbf24]" />
                  )}
                  <span>
                    {lockSecondsLeft > 0
                      ? t(`ተቆልፏል (${lockSecondsLeft} ሰከንድ ይጠብቁ)`, `Locked (${lockSecondsLeft}s)`)
                      : loginLoading
                      ? t('በመግባት ላይ...', 'Signing in...')
                      : t('ወደ ሲስተም ግባ (Login)', 'Sign In')}
                  </span>
                </button>

                {/* Isolated Public / Self-Service Links */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>
                      {t('መጀመሪያ መግቢያ፡', 'Default setup:')}{' '}
                      <strong className="font-mono text-[#0B1B3A]">admin / admin</strong>
                    </span>
                    <div className="flex flex-wrap gap-3">
                      <a href="/live" className="font-extrabold text-[#047857] hover:underline">
                        {t('ቀጥታ ወረፋ', 'Live Screen')}
                      </a>
                      <a href="/attendance" className="font-extrabold text-[#1d4ed8] hover:underline">
                        {t('QR አቴንዳንስ', 'QR Attendance')}
                      </a>
                    </div>
                  </div>
                  <a
                    href="/my-card"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-extrabold flex items-center justify-center gap-2 transition-colors"
                  >
                    <CreditCard size={15} className="text-emerald-700 shrink-0" />
                    <span>
                      {t(
                        'ታካሚ ነዎት? የራስዎን ካርድ እና የህክምና ታሪክ ይመልከቱ',
                        'Patient Portal: View Your Own Card & Medical History'
                      )}
                    </span>
                  </a>
                </div>
              </form>
            </div>

            {/* Motto Between Login Card & Bottom Credit */}
            <div className="mt-5 text-center px-3">
              <div className="inline-block px-5 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-[#fbbf24]/50 shadow-lg">
                <p className="text-base sm:text-xl font-black tracking-wide bg-gradient-to-r from-[#fef08a] via-[#6ee7b7] to-[#fde047] bg-clip-text text-transparent drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
                  በጀግንነት መጠበቅ በሰብዓዊነት ማገልገል
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Colorful Developer / Institution Credit */}
          <footer className="relative z-10 w-full max-w-4xl text-center pb-1">
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#061529]/80 backdrop-blur-md border border-emerald-400/35 shadow-md">
              <span className="text-xs sm:text-sm font-extrabold bg-gradient-to-r from-[#a7f3d0] via-[#fef9c3] to-[#7dd3fc] bg-clip-text text-transparent">
                ይህ ሲስተም የበለፀገዉ በቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ኮሚሽን ቴክኖሎጂ ማስፋፊያ እና መረጃ ማዕከል
              </span>
              <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-[#0B1B3A] text-xs font-black tracking-wide shadow-xs">
                (by D.I BY )
              </span>
            </div>
          </footer>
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

  const openConsultCount = consultations.filter((c) => c.status === 'open').length;

  const mapRoleToAssistantDept = (role?: string): AssistantDepartment => {
    if (role === 'Doctor') return 'doctor';
    if (role === 'Lab') return 'lab';
    if (role === 'Pharmacy') return 'pharmacy';
    if (role === 'Injection') return 'injection';
    if (role === 'CardRoom') return 'card_room';
    return 'general';
  };

  const openAssistantWithContext = (opts?: {
    department?: AssistantDepartment;
    contextSummary?: string;
    cardNumber?: string;
    visitId?: string;
  }) => {
    setAssistantDept(opts?.department || mapRoleToAssistantDept(currentUser.role));
    setAssistantContext(opts?.contextSummary || '');
    setAssistantCardNumber(opts?.cardNumber || '');
    setAssistantVisitId(opts?.visitId || '');
    setAssistantModalOpen(true);
  };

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
      id: 'assistant',
      labelAm: 'ብልህ አጋዥ እና ምክክር',
      labelEn: 'AI Helper & Consult',
      icon: Sparkles,
      badge: openConsultCount
    },
    {
      id: 'appointments',
      labelAm: 'ቀጠሮዎች',
      labelEn: 'Appointments',
      icon: Calendar,
      badge: upcomingAppointments.length
    },
    { id: 'reports', labelAm: 'አጠቃላይ ሪፖርት', labelEn: 'Reports & Export', icon: BarChart3 },
    {
      id: 'system_doc',
      labelAm: 'የሲስተም ሙሉ ሰነድ (PPT/PDF)',
      labelEn: 'Full System Doc (PPT/PDF)',
      icon: BookOpen
    },
    { id: 'live_screen', labelAm: 'ቀጥታ ወረፋ ስክሪን', labelEn: 'Live Queue Screen', icon: Monitor },
    { id: 'attendance', labelAm: 'አቴንዳንስ እና ዲዉቲ', labelEn: 'Attendance & Duty', icon: UserCheck },
    { id: 'history', labelAm: 'የታካሚ ታሪክ', labelEn: 'Patient History', icon: History },
    {
      id: 'admin',
      labelAm: 'አስተዳደር እና ደህንነት',
      labelEn: 'Admin & Security',
      icon: Settings,
      adminOnly: true
    }
  ];

  const visibleNav = navItems.filter(
    (item) => !item.adminOnly || currentUser.role === 'Administrator'
  );
  const currentNavMeta = navItems.find((n) => n.id === activeView);

  const relevantNotifications = notifications.filter(
    (n) =>
      !n.target_role ||
      n.target_role === 'all' ||
      n.target_role === currentUser.role ||
      currentUser.role === 'Administrator'
  );
  const unreadNotifications = relevantNotifications.filter(
    (n) => !n.read_by?.includes(currentUser.id)
  );

  const handleOpenNotification = async (n: ClinicNotification) => {
    if (!n.read_by?.includes(currentUser.id)) {
      await markNotificationRead(n.id, currentUser.id);
    }
    setNotifOpen(false);
    setToastNotif(null);
    if (n.type === 'consult') {
      navigateTo('assistant');
    } else if (n.type === 'report') {
      navigateTo('reports');
    } else if (n.type === 'lab') {
      navigateTo('doctor');
    } else if (n.type === 'injection') {
      navigateTo('pharmacy');
    } else if (n.type === 'pharmacy' || n.type === 'alert') {
      navigateTo('pharmacy');
    } else if (n.type === 'dispatch') {
      const target = (n.to_department || '').toLowerCase();
      if (target.includes('injection') || target.includes('መርፌ')) navigateTo('injection');
      else if (target.includes('lab') || target.includes('ላብ')) navigateTo('lab');
      else if (target.includes('pharmacy') || target.includes('ፋርማሲ')) navigateTo('pharmacy');
      else navigateTo('doctor');
    }
  };

  const handleMarkAllRead = async () => {
    await Promise.all(
      unreadNotifications.slice(0, 30).map((n) => markNotificationRead(n.id, currentUser.id))
    );
  };

  return (
    <ClinicErrorBoundary>
      <div className="min-h-screen bg-slate-100 flex flex-col">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 bg-[#0B1B3A] text-white border-b border-white/10 px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden min-w-[44px] min-h-[44px] rounded-xl bg-white/10 flex items-center justify-center"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <div className="w-10 h-10 rounded-full bg-white/10 border-2 border-[#C89B2B] flex items-center justify-center overflow-hidden shrink-0">
              {assets.health_logo || assets.police_logo ? (
                <img
                  src={assets.health_logo || assets.police_logo}
                  alt="Health Logo"
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <Shield size={20} className="text-[#C89B2B]" />
              )}
            </div>

            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold truncate">
                {t(
                  'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም',
                  'BG Police Health Dept. Digital System'
                )}
              </div>
              <div className="text-[11px] text-slate-300 truncate flex items-center gap-1.5">
                <span>{currentUser.full_name}</span>
                <span>•</span>
                <span className="text-[#C89B2B] font-bold">{currentUser.role}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => openAssistantWithContext()}
              className="min-h-[40px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title={t('ብልህ የህክምና አጋዥ እና ምክክር', 'Clinical AI Helper & Consult')}
            >
              <Sparkles size={15} className="text-amber-300" />
              <span className="hidden md:inline">{t('ብልህ አጋዥ', 'AI Helper')}</span>
              {openConsultCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-300 text-[#0B1B3A] text-[10px] font-black">
                  {openConsultCount}
                </span>
              )}
            </button>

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

            {/* Real-time Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
                aria-label={t('ማሳወቂያዎች', 'Notifications')}
              >
                <Bell size={17} />
                {unreadNotifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums border border-[#0B1B3A]">
                    {unreadNotifications.length > 99 ? '99+' : unreadNotifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-24px)] bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 bg-[#0B1B3A] text-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell size={15} className="text-[#C89B2B]" />
                      <span className="text-xs font-extrabold">
                        {t('የክፍሎች እና ሪፖርት ማሳወቂያዎች', 'Department & Report Alerts')}
                      </span>
                    </div>
                    {unreadNotifications.length > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                      >
                        <CheckCheck size={13} />
                        <span>{t('ሁሉንም አንብብ', 'Mark all read')}</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {relevantNotifications.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        {t('ምንም ማሳወቂያ የለም።', 'No notifications yet.')}
                      </div>
                    ) : (
                      relevantNotifications.slice(0, 30).map((n) => {
                        const isUnread = !n.read_by?.includes(currentUser.id);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleOpenNotification(n)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col gap-1 ${
                              isUnread ? 'bg-amber-50/60' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#0B1B3A] truncate">
                                {lang === 'am' ? n.title_am : n.title_en || n.title_am}
                              </span>
                              {isUnread && (
                                <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 line-clamp-2">
                              {lang === 'am' ? n.message_am : n.message_en || n.message_am}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                              {n.from_department && (
                                <span className="font-bold text-slate-600">{n.from_department}</span>
                              )}
                              {n.to_department && (
                                <span>→ {n.to_department}</span>
                              )}
                              <span className="ml-auto font-mono">
                                {(n.created_at || '').slice(11, 16)}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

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
          <aside className="no-print hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 p-3 gap-1 shrink-0">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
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
              className="no-print fixed inset-0 z-40 bg-black/50 lg:hidden"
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
                        navigateTo(item.id);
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
            {/* Universal Back Navigation Bar (visible on every station/subpage) */}
            {activeView !== 'hub' && (
              <div className="no-print mb-4 bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={goBack}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1B3A] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <ArrowLeft size={15} />
                    <span>{t('ተመለስ', 'Back')}</span>
                  </button>
                  {currentNavMeta && (
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3A] truncate">
                      {t(currentNavMeta.labelAm, currentNavMeta.labelEn)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('hub')}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  <LayoutGrid size={14} />
                  <span>{t('ዋና ማዕከል', 'Command Hub')}</span>
                </button>
              </div>
            )}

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
                      onClick={() => navigateTo('pharmacy')}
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
                            onClick={() => navigateTo(item.id)}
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

            <Suspense fallback={<LazyPanelFallback />}>
              {activeView === 'register' && (
                <PatientRegistrationWizard
                  assets={assets}
                  lang={lang}
                  mode="card_room"
                  initialPoliceId={preselectedPoliceIdForReg}
                  onCompleteAndDispatch={(patient) => {
                    setPreselectedPoliceIdForReg('');
                    setPreselectedPatient(patient);
                    navigateTo('card_room');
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
                  currentUserName={currentUser.full_name}
                  preselectedPatient={preselectedPatient}
                  onGoRegister={() => navigateTo('register')}
                  onViewHistory={(cardNumber) => {
                    setHistoryCardTarget(cardNumber);
                    navigateTo('history');
                  }}
                  onOpenAssistant={openAssistantWithContext}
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
                    navigateTo('history');
                  }}
                  onOpenAssistant={openAssistantWithContext}
                />
              )}

              {activeView === 'lab' && (
                <LabView
                  visits={visits}
                  currentUserName={currentUser.full_name}
                  lang={lang}
                  onOpenAssistant={openAssistantWithContext}
                />
              )}

              {activeView === 'injection' && (
                <InjectionView
                  visits={visits}
                  currentUserName={currentUser.full_name}
                  lang={lang}
                  onOpenAssistant={openAssistantWithContext}
                />
              )}

              {activeView === 'pharmacy' && (
                <PharmacyInventoryView
                  visits={visits}
                  inventory={inventory}
                  currentUserName={currentUser.full_name}
                  lang={lang}
                  onOpenAssistant={openAssistantWithContext}
                />
              )}

              {activeView === 'assistant' && (
                <ClinicalAssistantPanel
                  currentUser={currentUser}
                  consultations={consultations}
                  lang={lang}
                  defaultDepartment={mapRoleToAssistantDept(currentUser.role)}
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
                                navigateTo('history');
                              }}
                              className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              {t('ታሪክ እይ', 'Patient History')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const pat = patients.find((p) => p.card_number === v.card_number) || null;
                                setPreselectedPatient(pat);
                                navigateTo('card_room');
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

              {activeView === 'reports' && (
                <ReportsView
                  patients={patients}
                  visits={visits}
                  inventory={inventory}
                  staffList={staffList}
                  attendanceLogs={attendanceLogs}
                  assets={assets}
                  currentUser={currentUser}
                  lang={lang}
                  onOpenSystemDoc={() => navigateTo('system_doc')}
                />
              )}

              {activeView === 'system_doc' && (
                <SystemDocumentationView
                  assets={assets}
                  patients={patients}
                  visits={visits}
                  inventory={inventory}
                  staffList={staffList}
                  currentUser={currentUser}
                  lang={lang}
                />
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
                  currentUserName={currentUser.full_name}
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
            </Suspense>
          </main>
        </div>

        {/* Live Toast Banner for Incoming Notifications */}
        {toastNotif && (
          <div className="no-print fixed bottom-4 right-4 z-50 w-80 sm:w-96 max-w-[calc(100vw-32px)] bg-[#0B1B3A] text-white border border-[#C89B2B] rounded-2xl p-4 shadow-2xl flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#C89B2B]/20 text-[#C89B2B] flex items-center justify-center shrink-0">
              <Bell size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-extrabold text-[#fef08a] truncate">
                {lang === 'am' ? toastNotif.title_am : toastNotif.title_en || toastNotif.title_am}
              </div>
              <p className="text-[11px] text-slate-200 mt-0.5 line-clamp-2">
                {lang === 'am' ? toastNotif.message_am : toastNotif.message_en || toastNotif.message_am}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenNotification(toastNotif)}
                  className="px-2.5 py-1 rounded-lg bg-[#C89B2B] text-[#0B1B3A] text-[11px] font-extrabold"
                >
                  {t('ክፈት', 'Open')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markNotificationRead(toastNotif.id, currentUser.id);
                    setToastNotif(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 text-[11px] font-bold"
                >
                  {t('ዝጋ', 'Dismiss')}
                </button>
              </div>
            </div>
          </div>
        )}

        {quickScannerOpen && (
          <Suspense fallback={null}>
            <QuickQRScannerOverlay
              open={quickScannerOpen}
              onClose={() => setQuickScannerOpen(false)}
              lang={lang}
              patients={patients}
              staffList={staffList}
              onCheckInPatient={(patient) => {
                setPreselectedPatient(patient);
                navigateTo('card_room');
              }}
              onViewPatientHistory={(cardNumber) => {
                setHistoryCardTarget(cardNumber);
                navigateTo('history');
              }}
              onRegisterPoliceMember={(policeIdNumber) => {
                setPreselectedPoliceIdForReg(policeIdNumber);
                navigateTo('register');
              }}
              onOpenAttendancePage={() => navigateTo('attendance')}
            />
          </Suspense>
        )}

        {assistantModalOpen && (
          <Suspense fallback={null}>
            <ClinicalAssistantPanel
              asModal
              open={assistantModalOpen}
              onClose={() => setAssistantModalOpen(false)}
              currentUser={currentUser}
              consultations={consultations}
              lang={lang}
              defaultDepartment={assistantDept}
              prefillContext={assistantContext}
              prefillCardNumber={assistantCardNumber}
              prefillVisitId={assistantVisitId}
            />
          </Suspense>
        )}
      </div>
    </ClinicErrorBoundary>
  );
}
