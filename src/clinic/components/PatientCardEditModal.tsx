import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Edit3,
  FileText,
  Loader2,
  Plus,
  Save,
  Trash2,
  User,
  Users,
  X
} from 'lucide-react';
import {
  ClinicPatient,
  FamilyMember,
  LangMode,
  compressImageFile,
  sanitizeText
} from '../types';
import { sendClinicNotification, updateClinicPatientCard } from '../firestoreService';

interface PatientCardEditModalProps {
  open: boolean;
  patient: ClinicPatient;
  currentUserName: string;
  lang: LangMode;
  onClose: () => void;
  onSaved: (updated: ClinicPatient) => void;
}

export const PatientCardEditModal: React.FC<PatientCardEditModalProps> = ({
  open,
  patient,
  currentUserName,
  lang,
  onClose,
  onSaved
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [fullNameAm, setFullNameAm] = useState(patient.full_name_am || '');
  const [fullNameEn, setFullNameEn] = useState(patient.full_name_en || '');
  const [rankAm, setRankAm] = useState(patient.rank_am || '');
  const [rankEn, setRankEn] = useState(patient.rank_en || '');
  const [phone, setPhone] = useState(patient.phone || '');
  const [bloodType, setBloodType] = useState(patient.blood_type || '');
  const [gender, setGender] = useState(patient.gender || '');
  const [photoUrl, setPhotoUrl] = useState(patient.photo_url || '');
  const [emergName, setEmergName] = useState(patient.emergency_contact_name || '');
  const [emergPhone, setEmergPhone] = useState(patient.emergency_contact_phone || '');
  const [active, setActive] = useState(patient.active !== false);

  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>(
    patient.family_members || []
  );
  const [editingFamId, setEditingFamId] = useState<string | null>(null);
  const [famDraft, setFamDraft] = useState<{
    full_name_am: string;
    full_name_en: string;
    relation: FamilyMember['relation'];
    gender: 'M' | 'F';
    age: string;
    photo_url: string;
    approval_letter_url: string;
  }>({
    full_name_am: '',
    full_name_en: '',
    relation: 'spouse',
    gender: 'F',
    age: '',
    photo_url: '',
    approval_letter_url: ''
  });

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handlePatientPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 480);
      setPhotoUrl(compressed);
      setErrorMsg(null);
    } catch {
      setErrorMsg(t('ፎቶውን ማዘጋጀት አልተቻለም።', 'Failed to process photo.'));
    }
  };

  const handleFamImage = async (
    field: 'photo_url' | 'approval_letter_url',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 480);
      setFamDraft((prev) => ({ ...prev, [field]: compressed }));
      setErrorMsg(null);
    } catch {
      setErrorMsg(t('ምስሉን ማዘጋጀት አልተቻለም።', 'Failed to process image.'));
    }
  };

  const resetFamDraft = () => {
    setEditingFamId(null);
    setFamDraft({
      full_name_am: '',
      full_name_en: '',
      relation: 'spouse',
      gender: 'F',
      age: '',
      photo_url: '',
      approval_letter_url: ''
    });
  };

  const handleAddOrUpdateFamily = () => {
    const nameAm = sanitizeText(famDraft.full_name_am, 160);
    if (!nameAm) {
      setErrorMsg(t('የቤተሰብ ታካሚውን ሙሉ ስም ያስገቡ።', 'Enter family member full name.'));
      return;
    }
    if (!famDraft.photo_url) {
      setErrorMsg(t('የቤተሰብ ታካሚ ፎቶ ያስገቡ።', 'Attach family member photo.'));
      return;
    }
    if (!famDraft.approval_letter_url) {
      setErrorMsg(
        t(
          'በኮሚሽኑ የተፈቀደ የቤተሰብ ደብዳቤ ፎቶ ያስገቡ።',
          'Attach Commission family approval letter photo.'
        )
      );
      return;
    }

    if (editingFamId) {
      setFamilyMembers((prev) =>
        prev.map((f) =>
          f.id === editingFamId
            ? {
                ...f,
                full_name_am: nameAm,
                full_name_en: sanitizeText(famDraft.full_name_en || nameAm, 160),
                relation: famDraft.relation,
                gender: famDraft.gender,
                age: sanitizeText(famDraft.age, 12),
                photo_url: famDraft.photo_url,
                approval_letter_url: famDraft.approval_letter_url
              }
            : f
        )
      );
    } else {
      if (familyMembers.length >= 15) {
        setErrorMsg(t('ከ15 በላይ የቤተሰብ ታካሚ ማስገባት አይቻልም።', 'Maximum 15 family members allowed.'));
        return;
      }
      const next: FamilyMember = {
        id: `fam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        full_name_am: nameAm,
        full_name_en: sanitizeText(famDraft.full_name_en || nameAm, 160),
        relation: famDraft.relation,
        gender: famDraft.gender,
        age: sanitizeText(famDraft.age, 12),
        photo_url: famDraft.photo_url,
        approval_letter_url: famDraft.approval_letter_url,
        added_at: new Date().toISOString()
      };
      setFamilyMembers((prev) => [...prev, next]);
    }
    resetFamDraft();
    setErrorMsg(null);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNameAm = sanitizeText(fullNameAm, 200);
    if (!cleanNameAm) {
      setErrorMsg(t('ሙሉ ስም (አማርኛ) አስፈላጊ ነው።', 'Full Name (Amharic) is required.'));
      return;
    }

    const updates = {
      full_name_am: cleanNameAm,
      full_name_en: sanitizeText(fullNameEn, 200) || cleanNameAm,
      rank_am: sanitizeText(rankAm, 140),
      rank_en: sanitizeText(rankEn, 140),
      phone: sanitizeText(phone, 40),
      blood_type: sanitizeText(bloodType, 20),
      gender: sanitizeText(gender, 20),
      photo_url: String(photoUrl || '').slice(0, 880000),
      emergency_contact_name: sanitizeText(emergName, 200),
      emergency_contact_phone: sanitizeText(emergPhone, 40),
      family_members: familyMembers.slice(0, 15),
      active
    };

    const estimatedBytes = new Blob([JSON.stringify(updates)]).size;
    if (estimatedBytes > 940000) {
      setErrorMsg(
        t(
          'የፎቶዎቹ መጠን ከተፈቀደው ገደብ በልጧል። እባክዎ አነስ ያለ ፎቶ ይጠቀሙ።',
          'Combined photo size exceeds Firestore document limit. Please use smaller images.'
        )
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await updateClinicPatientCard(patient.id, updates);
      await sendClinicNotification({
        title_am: `የታካሚ ካርድ #${patient.card_number} ተስተካክሏል`,
        title_en: `Medical Card #${patient.card_number} Updated`,
        message_am: `${cleanNameAm} (የቤተሰብ ታካሚ፡ ${updates.family_members.length}) በ ${currentUserName} ተዘምኗል።`,
        message_en: `${cleanNameAm} (Family dependents: ${updates.family_members.length}) updated by ${currentUserName}.`,
        type: 'dispatch',
        target_role: 'CardRoom',
        from_department: 'Card Room',
        to_department: 'All Stations',
        card_number: patient.card_number,
        created_by: currentUserName
      });

      onSaved({
        ...patient,
        ...updates,
        updated_at: new Date().toISOString()
      });
    } catch (err: any) {
      setErrorMsg(err?.message || t('ማስቀመጥ አልተቻለም።', 'Failed to update card.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[200] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-[#0B1B3A] text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <Edit3 size={17} className="text-[#C89B2B]" />
              <span>
                {t(
                  `የህክምና ካርድ ማስተካከያ እና የቤተሰብ መጨመሪያ (#${patient.card_number})`,
                  `Edit Medical Card & Family Members (#${patient.card_number})`
                )}
              </span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {t('የፖሊስ መታወቂያ ቁጥር፡', 'Police ID:')} {patient.police_id_number}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSaveCard} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Member Card Fields */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-20 h-24 rounded-xl border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img src={photoUrl} alt={fullNameAm} className="w-full h-full object-cover" />
                ) : (
                  <User size={28} className="text-slate-400" />
                )}
              </div>
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer">
                  <Camera size={15} />
                  <span>{t('የአባሉን ፎቶ ቀይር', 'Change Member Photo')}</span>
                  <input type="file" accept="image/*" onChange={handlePatientPhoto} className="hidden" />
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  <span>{t('ካርዱ አክቲቭ (ንቁ) ነው', 'Card Active')}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ሙሉ ስም (አማርኛ)*', 'Full Name (Amharic)*')}
                </label>
                <input
                  required
                  value={fullNameAm}
                  onChange={(e) => setFullNameAm(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ሙሉ ስም (English)', 'Full Name (English)')}
                </label>
                <input
                  value={fullNameEn}
                  onChange={(e) => setFullNameEn(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ማዕረግ (አማርኛ)', 'Rank (AM)')}
                </label>
                <input
                  value={rankAm}
                  onChange={(e) => setRankAm(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ስልክ ቁጥር', 'Phone')}
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('የደም ዓይነት', 'Blood Type')}
                  </label>
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                  >
                    <option value="">--</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('ፆታ', 'Gender')}
                  </label>
                  <input
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('የአደጋ ጊዜ ተጠሪ', 'Emergency Contact')}
                  </label>
                  <input
                    value={emergName}
                    onChange={(e) => setEmergName(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('የተጠሪ ስልክ', 'Contact Phone')}
                  </label>
                  <input
                    value={emergPhone}
                    onChange={(e) => setEmergPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Post-Registration Family Member Manager */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-[#0B1B3A] flex items-center gap-2">
                <Users size={16} className="text-emerald-700" />
                <span>
                  {t(
                    `በኮሚሽኑ የተፈቀዱ የቤተሰብ ታካሚዎች (${familyMembers.length}/15)`,
                    `Commission-Approved Family Dependents (${familyMembers.length}/15)`
                  )}
                </span>
              </h4>
              {editingFamId && (
                <button
                  type="button"
                  onClick={resetFamDraft}
                  className="text-xs font-bold text-slate-600 underline"
                >
                  {t('አዲስ መጨመር', 'Cancel Edit')}
                </button>
              )}
            </div>

            {familyMembers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {familyMembers.map((fm) => (
                  <div
                    key={fm.id}
                    className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {fm.photo_url ? (
                        <img
                          src={fm.photo_url}
                          alt={fm.full_name_am}
                          className="w-11 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-12 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                          <User size={18} className="text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0 text-xs">
                        <div className="font-bold text-slate-900 truncate">{fm.full_name_am}</div>
                        <div className="text-[11px] text-slate-500">
                          {fm.relation} • {fm.age || '-'} {t('ዓመት', 'yrs')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFamId(fm.id);
                          setFamDraft({
                            full_name_am: fm.full_name_am,
                            full_name_en: fm.full_name_en,
                            relation: fm.relation,
                            gender: fm.gender,
                            age: fm.age,
                            photo_url: fm.photo_url,
                            approval_letter_url: fm.approval_letter_url
                          });
                        }}
                        className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-50"
                        title={t('አስተካክል', 'Edit')}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFamilyMembers((prev) => prev.filter((x) => x.id !== fm.id))
                        }
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        title={t('አስወግድ', 'Remove')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Add / Edit Family Member Subform */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="text-xs font-extrabold text-slate-800">
                {editingFamId
                  ? t('የተመረጠውን የቤተሰብ ታካሚ አስተካክል', 'Update Selected Family Member')
                  : t('+ አዲስ የቤተሰብ ታካሚ በኋላ ላይ ጨምር', '+ Add Approved Family Member After Issue')}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  value={famDraft.full_name_am}
                  onChange={(e) => setFamDraft({ ...famDraft, full_name_am: e.target.value })}
                  placeholder={t('ሙሉ ስም (አማርኛ)*', 'Full Name (AM)*')}
                  className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
                <select
                  value={famDraft.relation}
                  onChange={(e) =>
                    setFamDraft({
                      ...famDraft,
                      relation: e.target.value as FamilyMember['relation']
                    })
                  }
                  className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                >
                  <option value="spouse">{t('ባለቤት (Spouse)', 'Spouse')}</option>
                  <option value="child">{t('ልጅ (Child)', 'Child')}</option>
                  <option value="parent">{t('ወላጅ (Parent)', 'Parent')}</option>
                  <option value="other">{t('ሌላ የተፈቀደ', 'Other')}</option>
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={famDraft.gender}
                    onChange={(e) =>
                      setFamDraft({ ...famDraft, gender: e.target.value as 'M' | 'F' })
                    }
                    className="min-h-[40px] px-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="F">{t('ሴት', 'F')}</option>
                    <option value="M">{t('ወንድ', 'M')}</option>
                  </select>
                  <input
                    value={famDraft.age}
                    onChange={(e) => setFamDraft({ ...famDraft, age: e.target.value })}
                    placeholder={t('ዕድሜ', 'Age')}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="p-3 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer text-xs">
                  {famDraft.photo_url ? (
                    <img
                      src={famDraft.photo_url}
                      alt="Family"
                      className="w-10 h-10 rounded-lg object-cover"
                    />
                  ) : (
                    <Camera size={18} className="text-slate-500 shrink-0" />
                  )}
                  <span className="font-bold text-slate-700">
                    {famDraft.photo_url
                      ? t('ፎቶ ተያይዟል ✓', 'Photo attached ✓')
                      : t('የቤተሰብ ፎቶ ስቀል*', 'Upload Family Photo*')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFamImage('photo_url', e)}
                    className="hidden"
                  />
                </label>

                <label className="p-3 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer text-xs">
                  {famDraft.approval_letter_url ? (
                    <img
                      src={famDraft.approval_letter_url}
                      alt="Letter"
                      className="w-10 h-10 rounded-lg object-cover"
                    />
                  ) : (
                    <FileText size={18} className="text-slate-500 shrink-0" />
                  )}
                  <span className="font-bold text-slate-700">
                    {famDraft.approval_letter_url
                      ? t('የፈቃድ ደብዳቤ ✓', 'Approval Letter ✓')
                      : t('የኮሚሽን ደብዳቤ ፎቶ ስቀል*', 'Upload Approval Letter*')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFamImage('approval_letter_url', e)}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleAddOrUpdateFamily}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                {editingFamId ? <CheckCircle2 size={15} /> : <Plus size={15} />}
                <span>
                  {editingFamId
                    ? t('የቤተሰብ መረጃ አዘምን', 'Apply Family Edit')
                    : t('ወደ ቤተሰብ ዝርዝር ጨምር', 'Add Family Member')}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold"
            >
              {t('ተመለስ / ሰርዝ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-extrabold inline-flex items-center gap-2 disabled:opacity-60"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              <span>{saving ? t('በማስቀመጥ ላይ...', 'Saving...') : t('ለውጦችን አስቀምጥ', 'Save Card Changes')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
