import React, { useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Upload,
  UserPlus,
  Users
} from 'lucide-react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { OperationType, clearClinicAssetsCache, handleFirestoreError } from '../firestoreService';
import {
  ClinicAssets,
  ClinicRole,
  ClinicStaff,
  ClinicUser,
  LangMode,
  compressImageFile,
  hashPassword,
  sanitizeText
} from '../types';

interface AdminSettingsViewProps {
  currentUser: ClinicUser;
  clinicUsers: ClinicUser[];
  staffList: ClinicStaff[];
  assets: ClinicAssets;
  onAssetsUpdated: (next: ClinicAssets) => void;
  onCurrentUserUpdated: (next: ClinicUser) => void;
  lang: LangMode;
}

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  currentUser,
  clinicUsers,
  staffList,
  assets,
  onAssetsUpdated,
  onCurrentUserUpdated,
  lang
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  // My Account Update
  const [myUsername, setMyUsername] = useState(currentUser.username);
  const [myPassword, setMyPassword] = useState('');
  const [mySaveMsg, setMySaveMsg] = useState<string | null>(null);
  const [savingMe, setSavingMe] = useState(false);

  // Create Clinic User
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<ClinicRole>('Doctor');
  const [newDept, setNewDept] = useState('');
  const [newStaffId, setNewStaffId] = useState('');
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Asset Upload
  const [assetStatus, setAssetStatus] = useState<string | null>(null);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);

  const handleUpdateMyCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = sanitizeText(myUsername, 120);
    if (!cleanUser) return;
    setSavingMe(true);
    setMySaveMsg(null);
    try {
      const updates: Record<string, any> = {
        username: cleanUser,
        username_lower: cleanUser.toLowerCase(),
        updated_at: new Date().toISOString()
      };
      if (myPassword.trim()) {
        updates.password = await hashPassword(myPassword.trim());
      }
      await updateDoc(doc(db, 'clinic_users', currentUser.id), updates);
      onCurrentUserUpdated({
        ...currentUser,
        username: cleanUser,
        username_lower: cleanUser.toLowerCase()
      });
      setMyPassword('');
      setMySaveMsg(
        t('የአድሚን የተጠቃሚ ስም እና የይለፍ ቃል ተቀይሯል።', 'Credentials updated successfully.')
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clinic_users/${currentUser.id}`);
    } finally {
      setSavingMe(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = sanitizeText(newUsername, 120);
    if (!u || !newPassword.trim()) return;
    const dup = clinicUsers.find((c) => c.username_lower === u.toLowerCase());
    if (dup) {
      setUserMsg(t('ይህ የተጠቃሚ ስም አስቀድሞ አለ።', 'Username already exists.'));
      return;
    }

    setSavingUser(true);
    setUserMsg(null);
    try {
      const docId = `cu_${Date.now()}`;
      const hashed = await hashPassword(newPassword.trim());
      const nowIso = new Date().toISOString();
      await setDoc(doc(db, 'clinic_users', docId), {
        username: u,
        username_lower: u.toLowerCase(),
        password: hashed,
        role: newRole,
        full_name: sanitizeText(newFullName, 160) || u,
        department: sanitizeText(newDept, 120) || newRole,
        ...(newStaffId ? { staff_id: newStaffId } : {}),
        active: true,
        created_at: nowIso,
        updated_at: nowIso
      });
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      setNewDept('');
      setNewStaffId('');
      setUserMsg(t('አዲስ የክሊኒክ ተጠቃሚ ተፈጥሯል።', 'Clinic user created.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'clinic_users');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (user: ClinicUser) => {
    if (user.id === currentUser.id) return;
    try {
      await updateDoc(doc(db, 'clinic_users', user.id), {
        active: user.active === false,
        updated_at: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clinic_users/${user.id}`);
    }
  };

  const handleUploadAsset = async (
    assetKey: 'health_logo' | 'police_logo' | 'bgr_flag' | 'eth_flag',
    file: File
  ) => {
    setUploadingAsset(assetKey);
    setAssetStatus(null);
    try {
      const compressed = await compressImageFile(file, 512, 512, true);
      await setDoc(doc(db, 'assets', assetKey), {
        value: compressed,
        updated_at: new Date().toISOString()
      });
      clearClinicAssetsCache();
      onAssetsUpdated({
        ...assets,
        [assetKey]: compressed
      });
      setAssetStatus(t('ሎጎ/ባንዲራ በተሳካ ሁኔታ ተቀምጧል።', 'Logo / Asset saved to Firestore.'));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `assets/${assetKey}`);
    } finally {
      setUploadingAsset(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Change Admin Username & Password */}
        <form
          onSubmit={handleUpdateMyCredentials}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2 text-[#0B1B3A]">
            <KeyRound size={18} />
            <h3 className="text-sm font-extrabold">
              {t('የአድሚን መለያ እና የይለፍ ቃል መቀየሪያ', 'Change My Username & Password')}
            </h3>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {t('የተጠቃሚ ስም (Username)', 'Username')}
            </label>
            <input
              type="text"
              required
              value={myUsername}
              onChange={(e) => setMyUsername(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {t('አዲስ የይለፍ ቃል (ባዶ ከተዉት አይቀየርም)', 'New Password (leave blank to keep current)')}
            </label>
            <input
              type="password"
              value={myPassword}
              onChange={(e) => setMyPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {mySaveMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 size={15} />
              <span>{mySaveMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingMe}
            className="w-full min-h-[44px] rounded-xl bg-[#0B1B3A] text-white text-xs font-bold"
          >
            {savingMe ? t('በማስቀመጥ ላይ...', 'Saving...') : t('መለያ አዘምን', 'Save Credentials')}
          </button>
        </form>

        {/* Logos & Flags Upload */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#0B1B3A]">
              <ImageIcon size={18} />
              <h3 className="text-sm font-extrabold">
                {t('የኮሚሽኑ እና የጤና መምሪያ ሎጎዎች እና ባንዲራዎች', 'Logos & Flags Management')}
              </h3>
            </div>
            {assetStatus && (
              <span className="text-xs font-bold text-emerald-700">{assetStatus}</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                ['health_logo', t('የጤና መምሪያ ሎጎ', 'Health Dept Logo')],
                ['police_logo', t('የፖሊስ ኮሚሽን ሎጎ', 'Police Commission Logo')],
                ['bgr_flag', t('የቤ/ጉ/ክልል ባንዲራ', 'BGR Flag')],
                ['eth_flag', t('የኢትዮጵያ ባንዲራ', 'Ethiopia Flag')]
              ] as const
            ).map(([key, label]) => (
              <div
                key={key}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-white border-2 border-[#C89B2B] flex items-center justify-center overflow-hidden shrink-0">
                    {assets[key] ? (
                      <img
                        src={assets[key]}
                        alt={label}
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <Shield size={18} className="text-slate-300" />
                    )}
                  </div>
                  <div className="text-xs font-bold text-slate-800 truncate">{label}</div>
                </div>

                <label className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer flex items-center gap-1.5 shrink-0">
                  <Upload size={14} />
                  <span>{uploadingAsset === key ? '...' : t('ስቀል', 'Upload')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadAsset(key, f);
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Clinic User Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <form
          onSubmit={handleCreateUser}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-[#0B1B3A]">
            <UserPlus size={18} />
            <h3 className="text-sm font-extrabold">
              {t('አዲስ የሲስተም ተጠቃሚ ፍጠር', 'Create Clinic System Account')}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder={t('የተጠቃሚ ስም*', 'Username*')}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <input
              required
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('የይለፍ ቃል*', 'Password*')}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <input
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder={t('ሙሉ ስም', 'Full Name')}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as ClinicRole)}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              <option value="CardRoom">{t('ካርድ ክፍል (CardRoom)', 'Card Room')}</option>
              <option value="Doctor">{t('ሀኪም (Doctor)', 'Doctor')}</option>
              <option value="Lab">{t('ላቦራቶሪ (Lab)', 'Laboratory')}</option>
              <option value="Injection">{t('መርፌ ክፍል (Injection)', 'Injection')}</option>
              <option value="Pharmacy">{t('ፋርማሲ (Pharmacy)', 'Pharmacy')}</option>
              <option value="Administrator">{t('አስተዳዳሪ (Administrator)', 'Administrator')}</option>
            </select>
            <input
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              placeholder={t('ክፍል / ቢሮ', 'Department')}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
            />
            <select
              value={newStaffId}
              onChange={(e) => setNewStaffId(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
            >
              <option value="">{t('ከባለሙያ ጋር አያይዝ (አማራጭ)', 'Link Staff Profile (optional)')}</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name_am} ({s.role})
                </option>
              ))}
            </select>
          </div>
          {userMsg && (
            <div className="text-xs font-bold text-emerald-700">{userMsg}</div>
          )}
          <button
            type="submit"
            disabled={savingUser}
            className="w-full min-h-[44px] rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Plus size={16} />
            <span>{savingUser ? t('በመፍጠር ላይ...', 'Creating...') : t('ተጠቃሚ ፍጠር', 'Create User')}</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#0B1B3A]">
              <Users size={16} />
              <h3 className="text-sm font-extrabold">
                {t('የክሊኒኩ ተጠቃሚ አካውንቶች', 'Clinic User Accounts')}
              </h3>
            </div>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              {clinicUsers.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
            {clinicUsers.map((u) => (
              <div key={u.id} className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {u.full_name || u.username}{' '}
                    <span className="text-xs font-mono text-slate-500">(@{u.username})</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {u.role} • {u.department || '-'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      u.active !== false
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {u.active !== false ? t('ንቁ', 'Active') : t('የተዘጋ', 'Disabled')}
                  </span>
                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleUserActive(u)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-100"
                    >
                      {u.active !== false ? t('ዝጋ', 'Disable') : t('ክፈት', 'Enable')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* System Security & Anti-Indexing Status */}
      <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#0B1B3A]">
            <ShieldCheck size={20} className="text-emerald-700" />
            <div>
              <h3 className="text-sm font-extrabold">
                {t(
                  'የሲስተም ደህንነት እና የጎግል መከላከያ ሁኔታ (Internal Security Shield)',
                  'System Security & Anti-Indexing Protection Status'
                )}
              </h3>
              <p className="text-[11px] text-slate-600">
                {t(
                  'ይህ ሲስተም የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ የውስጥ ሲስተም ስለሆነ በጎግል እና በውጭ ሰዎች እንዳይገኝ ተጠብቋል።',
                  'This internal health department system is hardened against unauthorized access and blocked from search engine indexing.'
                )}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-[11px] font-black inline-flex items-center gap-1.5">
            <Lock size={13} />
            {t('ጥበቃ ንቁ ነው', 'All Guards Active')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-black text-[#0B1B3A]">
              {t('1. ጎግል እና ቦት መከላከያ (No-Index)', '1. Search Engine Block')}
            </div>
            <p className="text-[11px] text-slate-600">
              {t(
                'Google, Bing, AI bots እና Link crawlers በ robots.txt, noindex meta, X-Robots-Tag እና Server 403 block ተከልክለዋል።',
                'Google, Bing, AI crawlers, and scrapers are blocked via robots.txt, noindex headers, and server crawler rules.'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-black text-[#0B1B3A]">
              {t('2. የመግቢያ እና ሴሽን ጥበቃ', '2. Login & Session Lock')}
            </div>
            <p className="text-[11px] text-slate-600">
              {t(
                'የይለፍ ቃል በ PBKDF2-SHA-256 ተመስጥሯል፤ 5 ጊዜ ስህተት ካለ 60 ሰከንድ ይቆልፋል፤ 20 ደቂቃ እንቅስቃሴ ከሌለ በራሱ ይወጣል።',
                'PBKDF2-SHA-256 password hashing, 5-attempt brute-force lockout, and 20-minute idle auto-logout.'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-black text-[#0B1B3A]">
              {t('3. የአገልጋይ እና API ጥበቃ', '3. Server & AI Gateway')}
            </div>
            <p className="text-[11px] text-slate-600">
              {t(
                'ሚስጥራዊ ቁልፎች በአገልጋይ ብቻ ይቀመጣሉ፤ የAI አጋዥ የተረጋገጠ ክፍለ-ጊዜ እና የጥያቄ ገደብ (Rate limit) ይጠቀማል።',
                'API keys remain strictly server-side; AI assistant verifies authenticated user sessions and rate limits requests.'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-black text-[#0B1B3A]">
              {t('4. የውሂብ ጎታ እና የወረራ መከላከያ', '4. Database & Probe Shield')}
            </div>
            <p className="text-[11px] text-slate-600">
              {t(
                'Firestore Rules በየሚናው ተገድቧል፤ የተለመዱ የሃከር መፈተሻ መንገዶች (.env, .git, wp-admin) በሰርቨር ይዘጋሉ።',
                'Role-enforced Firestore rules, sanitized image/text validation, and automated exploit probe path blocking.'
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
