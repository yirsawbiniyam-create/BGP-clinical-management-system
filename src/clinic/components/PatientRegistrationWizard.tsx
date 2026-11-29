import React, { useState } from 'react';
import {
  QrCode,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Users,
  Plus,
  Trash2,
  Camera,
  FileText,
  CreditCard,
  Loader2,
  Send,
  Printer,
  X
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ClinicAssets,
  ClinicPatient,
  FamilyMember,
  LangMode,
  PoliceIDRecord,
  compressImageFile,
  extractIdFromScannedText,
  sanitizeText
} from '../types';
import {
  findRegisteredPatientByPoliceId,
  lookupApprovedPoliceId,
  registerClinicPatient
} from '../firestoreService';
import { QRScannerModal } from './QRScannerModal';
import { PoliceIdBackPreview, PoliceIdFrontPreview } from './PoliceIdPreviewCard';
import { MedicalCardPrintPanel } from './MedicalCardPrint';

interface PatientRegistrationWizardProps {
  assets: ClinicAssets;
  lang: LangMode;
  mode: 'card_room' | 'self_qr';
  initialPoliceId?: string;
  onCompleteAndDispatch?: (patient: ClinicPatient) => void;
}

export function PatientRegistrationWizard({
  assets,
  lang,
  mode,
  initialPoliceId = '',
  onCompleteAndDispatch
}: PatientRegistrationWizardProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [idInput, setIdInput] = useState(initialPoliceId);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showWallQrModal, setShowWallQrModal] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [existingPatient, setExistingPatient] = useState<ClinicPatient | null>(null);
  const [policeRecord, setPoliceRecord] = useState<PoliceIDRecord | null>(null);

  React.useEffect(() => {
    if (initialPoliceId) {
      setStep(1);
      handleLookup(initialPoliceId);
    }
  }, [initialPoliceId]);

  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [familyDraft, setFamilyDraft] = useState<{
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
  const [familyError, setFamilyError] = useState('');

  const [saving, setSaving] = useState(false);
  const [registeredPatient, setRegisteredPatient] = useState<ClinicPatient | null>(null);

  const handleLookup = async (rawValue?: string) => {
    const queryId = extractIdFromScannedText(rawValue ?? idInput);
    if (!queryId) {
      setLookupError(t('እባክዎ የፖሊስ መታወቂያ ቁጥር ያስገቡ ወይም QR ስካን ያድርጉ።', 'Enter a Police ID number or scan its QR code.'));
      return;
    }
    setIdInput(queryId);
    setLookingUp(true);
    setLookupError('');
    setExistingPatient(null);
    setPoliceRecord(null);

    try {
      // 1. Check if already registered in clinic_patients (duplicate prevention)
      const already = await findRegisteredPatientByPoliceId(queryId);
      if (already) {
        setExistingPatient(already);
        setLookingUp(false);
        return;
      }

      // 2. Lookup on-demand from hidden Police IDs registry (`ids`)
      const res = await lookupApprovedPoliceId(queryId);
      if (!res.found || !res.record) {
        setLookupError(
          t(
            'ይህ የፖሊስ መታወቂያ ቁጥር በዲጂታል መታወቂያ ሲስተም ውስጥ አልተገኘም።',
            'Police Digital ID number was not found in the Police ID system.'
          )
        );
      } else if (res.deleted || !res.approved) {
        setLookupError(
          t(
            'ይህ መታወቂያ ገና በሀላፊው አልጸደቀም ወይም ተሰርዟል። የጸደቁ አክቲቭ አባላት ብቻ መመዝገብ ይችላሉ።',
            'This Police ID is not approved or is inactive. Only approved active members can register.'
          )
        );
      } else if (res.expired) {
        setLookupError(
          t(
            'የዚህ መታወቂያ የአገልግሎት ጊዜ አልቋል። እባክዎ መታወቂያውን ያሳድሱ።',
            'This Police ID has expired. Please renew the ID first.'
          )
        );
      } else {
        // Double-check duplicate with canonical id_number from record
        const dupCanonical = await findRegisteredPatientByPoliceId(res.record.id_number);
        if (dupCanonical) {
          setExistingPatient(dupCanonical);
        } else {
          setPoliceRecord(res.record);
        }
      }
    } catch (err: any) {
      setLookupError(
        t('መረጃውን ማረጋገጥ አልተቻለም። እባክዎ እንደገና ይሞክሩ።', 'Failed to verify Police ID. Please try again.')
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleUploadFamilyImage = async (
    field: 'photo_url' | 'approval_letter_url',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 640, 640);
      setFamilyDraft((prev) => ({ ...prev, [field]: compressed }));
      setFamilyError('');
    } catch {
      setFamilyError(t('ምስሉን ማንበብ አልተቻለም።', 'Failed to process selected image.'));
    }
  };

  const handleAddFamilyMember = () => {
    if (!sanitizeText(familyDraft.full_name_am, 120)) {
      setFamilyError(t('የቤተሰብ ታካሚውን ሙሉ ስም ያስገቡ።', 'Enter the family member full name.'));
      return;
    }
    if (!familyDraft.photo_url) {
      setFamilyError(t('የቤተሰብ ታካሚውን ፎቶ ያስገቡ።', 'Please upload or capture the family member photo.'));
      return;
    }
    if (!familyDraft.approval_letter_url) {
      setFamilyError(
        t(
          'ቤተሰብ ስለመሆናቸው እና በኮሚሽኑ የተፈቀደላቸው መሆኑን የሚያረጋግጥ ደብዳቤ ፎቶ ያስገቡ።',
          'Please attach the photo of the Commission approval letter.'
        )
      );
      return;
    }

    const nextMember: FamilyMember = {
      id: `fam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      full_name_am: sanitizeText(familyDraft.full_name_am, 160),
      full_name_en: sanitizeText(familyDraft.full_name_en || familyDraft.full_name_am, 160),
      relation: familyDraft.relation,
      gender: familyDraft.gender,
      age: sanitizeText(familyDraft.age, 12),
      photo_url: familyDraft.photo_url,
      approval_letter_url: familyDraft.approval_letter_url,
      added_at: new Date().toISOString()
    };

    setFamilyMembers((prev) => [...prev, nextMember]);
    setFamilyDraft({
      full_name_am: '',
      full_name_en: '',
      relation: 'spouse',
      gender: 'F',
      age: '',
      photo_url: '',
      approval_letter_url: ''
    });
    setFamilyError('');
  };

  const handleFinalizeRegistration = async (skipFamily = false) => {
    if (!policeRecord) return;
    setSaving(true);
    setLookupError('');
    try {
      const list = skipFamily ? [] : familyMembers;
      const { patient, alreadyExisted } = await registerClinicPatient(policeRecord, list, mode);
      if (alreadyExisted) {
        setExistingPatient(patient);
      } else {
        setRegisteredPatient(patient);
        setStep(4);
      }
    } catch (err: any) {
      setLookupError(
        t('ምዝገባውን ማስቀመጥ አልተቻለም። እባክዎ እንደገና ይሞክሩ።', 'Failed to complete registration.')
      );
    } finally {
      setSaving(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setIdInput('');
    setPoliceRecord(null);
    setExistingPatient(null);
    setFamilyMembers([]);
    setRegisteredPatient(null);
    setLookupError('');
    setFamilyError('');
  };

  const selfCheckinUrl = `${window.location.origin}/checkin`;

  return (
    <div className="space-y-6">
      {/* Header + Step Progress */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-[#0B1B3A]">
            {mode === 'self_qr'
              ? t('የታካሚ ራስ-አገዝ QR መመዝገቢያ', 'Self-Service Patient QR Registration')
              : t('አዲስ ታካሚ ምዝገባ እና የህክምና ካርድ ማውጫ', 'New Patient Registration & Medical Card')}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {t(
              'ከፖሊስ ዲጂታል መታወቂያ ሲስተም ጋር በቀጥታ የተገናኘ — ለጸደቁ አክቲቭ አባላት እና ለተፈቀደላቸው ቤተሰቦች',
              'Connected live to Police Digital ID Registry for active approved members & approved dependents'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'card_room' && (
            <button
              type="button"
              onClick={() => setShowWallQrModal(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1B3A] flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode size={15} className="text-emerald-700" />
              {t('የግድግዳ QR ኮድ አሳይ', 'Wall Self-Check-in QR')}
            </button>
          )}
          <div className="flex items-center gap-1 text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl font-mono">
            <span>{t('ደረጃ', 'Step')}</span>
            <span className="text-[#0B1B3A]">{step}/4</span>
          </div>
        </div>
      </div>

      {/* Stepper Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { num: 1, am: '1. መታወቂያ ስካን', en: '1. Scan Police ID' },
          { num: 2, am: '2. ሙሉ መረጃ ማረጋገጫ', en: '2. Verify Full ID' },
          { num: 3, am: '3. የቤተሰብ ታካሚ', en: '3. Family / Skip' },
          { num: 4, am: '4. የህክምና ካርድ', en: '4. Medical Card' }
        ].map((s) => (
          <div
            key={s.num}
            className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
              step === s.num
                ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                : step > s.num
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-500 border-slate-200'
            }`}
          >
            {t(s.am, s.en)}
          </div>
        ))}
      </div>

      {/* STEP 1: Scan Police ID QR or Enter ID Number */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
                placeholder={t('የፖሊስ መታወቂያ ቁጥር ያስገቡ (ምሳሌ: BGR-POL-1600001)', 'Enter Police ID Number (e.g. BGR-POL-1600001)')}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm font-mono focus:border-[#0B1B3A] outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <QrCode size={17} />
              {t('በካሜራ QR ስካን', 'Scan QR Camera')}
            </button>
            <button
              type="button"
              onClick={() => handleLookup()}
              disabled={lookingUp}
              className="px-5 py-3 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {lookingUp ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
              {t('መታወቂያ ፈልግ', 'Verify ID')}
            </button>
          </div>

          {lookupError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-start gap-2.5">
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-red-600" />
              <span>{lookupError}</span>
            </div>
          )}

          {/* Duplicate Prevention Alert */}
          {existingPatient && (
            <div className="p-5 rounded-2xl bg-amber-50 border border-amber-300 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle size={22} className="text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-black text-amber-950">
                    {t(
                      'ከዚህ በፊት በሲስተሙ ውስጥ ተመዝግቦ አለ — ድጋሚ ካርድ ማውጣት አይቻልም',
                      'Already Registered — Duplicate Medical Card Blocked'
                    )}
                  </h3>
                  <p className="text-xs text-amber-900 mt-1">
                    {t(
                      `አባሉ (${existingPatient.full_name_am}) ቀድሞውኑ የህክምና ካርድ ቁጥር ${existingPatient.card_number} ተሰጥቶታል። ሌላ የካርድ ቁጥር ማውጣት አይቻልም።`,
                      `Member (${existingPatient.full_name_en || existingPatient.full_name_am}) already holds Medical Card #${existingPatient.card_number}.`
                    )}
                  </p>
                </div>
              </div>

              <MedicalCardPrintPanel patient={existingPatient} assets={assets} lang={lang} />

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {onCompleteAndDispatch && (
                  <button
                    type="button"
                    onClick={() => onCompleteAndDispatch(existingPatient)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Send size={15} />
                    {t('ወደ ካርድ ክፍል ወረፋ ላክ', 'Open in Card Room')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetWizard}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {t('ሌላ አባል ፈልግ', 'Check Another Member')}
                </button>
              </div>
            </div>
          )}

          {/* Found Active Police ID: Show Front Side for Member Confirmation */}
          {policeRecord && !existingPatient && (
            <div className="p-5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-black">
                  <CheckCircle2 size={18} />
                  {t(
                    'አክቲቭ የጸደቀ የፖሊስ መታወቂያ ተገኝቷል — የእርስዎ መሆኑን ያረጋግጡ',
                    'Active Approved Police ID Found — Confirm Front Card Identity'
                  )}
                </div>
                <span className="text-xs font-mono font-bold text-slate-700">
                  {policeRecord.id_number}
                </span>
              </div>

              <PoliceIdFrontPreview record={policeRecord} assets={assets} />

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetWizard}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {t('የኔ አይደለም / ተመለስ', 'Not Mine / Reset')}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  {t('አዎ የኔ ነው — ቀጣይ (Next)', 'Yes, It Is Mine — Next')}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: Full Front & Back Pulled Data Verification */}
      {step === 2 && policeRecord && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-black text-[#0B1B3A]">
              {t(
                'ከፖሊስ መታወቂያ የተወሰደ ሙሉ መረጃ (የፊት እና የኋላ ገፅ)',
                'Full Member Details Imported from Police Digital ID (Front & Back)'
              )}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {t(
                'መረጃው ትክክል መሆኑን አረጋግጠው ቀጣይ የሚለውን ይጫኑ።',
                'Review the imported details below and press Next if accurate.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PoliceIdFrontPreview record={policeRecord} assets={assets} />
            <PoliceIdBackPreview record={policeRecord} assets={assets} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">{t('ሙሉ ስም', 'Full Name')}</span>
              <span className="font-bold text-slate-900">{policeRecord.full_name_am}</span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('ስልክ ቁጥር', 'Phone')}</span>
              <span className="font-bold font-mono text-slate-900">{policeRecord.phone || '-'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('የደም ዓይነት', 'Blood Type')}</span>
              <span className="font-bold text-red-700">{policeRecord.blood_type || '-'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('የአደጋ ጊዜ ተጠሪ', 'Emergency Contact')}</span>
              <span className="font-bold text-slate-900">
                {policeRecord.emergency_contact_name || '-'} ({policeRecord.emergency_contact_phone || '-'})
              </span>
            </div>
          </div>

          <div className="flex justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={15} />
              {t('ተመለስ', 'Back')}
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              {t('መረጃው ትክክል ነው — ቀጣይ', 'Details Correct — Next')}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Commission-Approved Family Patients (or Skip) */}
      {step === 3 && policeRecord && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-black text-[#0B1B3A] flex items-center gap-2">
                <Users size={18} className="text-emerald-700" />
                {t('በኮሚሽኑ የተፈቀደላቸው የቤተሰብ ታካሚዎች (ካሉ)', 'Commission-Approved Family Patients (Optional)')}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {t(
                  'የቤተሰብ ታካሚ ካለዎት ስም፣ ፎቶ እና የኮሚሽን የማረጋገጫ ደብዳቤ ያስገቡ፤ ከሌለዎት "እለፍ (Skip)" ይጫኑ።',
                  'Add approved family dependents with their photo & approval letter, or press Skip to continue.'
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleFinalizeRegistration(true)}
              className="px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {t('ለጊዜው እለፍ (Skip)', 'Skip for Now')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('የቤተሰብ ሙሉ ስም (አማርኛ)', 'Full Name (Amharic)')}
              </label>
              <input
                type="text"
                value={familyDraft.full_name_am}
                onChange={(e) => setFamilyDraft({ ...familyDraft, full_name_am: e.target.value })}
                placeholder={t('ሙሉ ስም', 'Full name')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#0B1B3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('ዝምድና', 'Relationship')}
              </label>
              <select
                value={familyDraft.relation}
                onChange={(e) =>
                  setFamilyDraft({ ...familyDraft, relation: e.target.value as FamilyMember['relation'] })
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none focus:border-[#0B1B3A]"
              >
                <option value="spouse">{t('ባለቤት (Spouse)', 'Spouse')}</option>
                <option value="child">{t('ልጅ (Child)', 'Child')}</option>
                <option value="parent">{t('ወላጅ (Parent)', 'Parent')}</option>
                <option value="other">{t('ሌላ የተፈቀደ (Other)', 'Other Approved')}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">{t('ፆታ', 'Gender')}</label>
                <select
                  value={familyDraft.gender}
                  onChange={(e) => setFamilyDraft({ ...familyDraft, gender: e.target.value as 'M' | 'F' })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
                >
                  <option value="F">{t('ሴት', 'Female')}</option>
                  <option value="M">{t('ወንድ', 'Male')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">{t('ዕድሜ', 'Age')}</label>
                <input
                  type="text"
                  value={familyDraft.age}
                  onChange={(e) => setFamilyDraft({ ...familyDraft, age: e.target.value })}
                  placeholder="25"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center gap-3 cursor-pointer">
              {familyDraft.photo_url ? (
                <img
                  src={familyDraft.photo_url}
                  alt="Family"
                  className="w-14 h-14 rounded-lg object-cover border border-slate-300"
                />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                  <Camera size={22} />
                </div>
              )}
              <div className="text-xs">
                <div className="font-bold text-slate-900">
                  {t('የቤተሰብ ታካሚ ፎቶ (ጋለሪ / ካሜራ)', 'Family Member Photo (Gallery / Camera)')}
                </div>
                <div className="text-slate-500">
                  {familyDraft.photo_url ? t('ፎቶ ተመርጧል ✓', 'Photo attached ✓') : t('ለመምረጥ ይጫኑ', 'Tap to attach')}
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleUploadFamilyImage('photo_url', e)}
                className="hidden"
              />
            </label>

            <label className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center gap-3 cursor-pointer">
              {familyDraft.approval_letter_url ? (
                <img
                  src={familyDraft.approval_letter_url}
                  alt="Letter"
                  className="w-14 h-14 rounded-lg object-cover border border-slate-300"
                />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                  <FileText size={22} />
                </div>
              )}
              <div className="text-xs">
                <div className="font-bold text-slate-900">
                  {t('የኮሚሽን የቤተሰብ ማረጋገጫ ደብዳቤ ፎቶ', 'Commission Family Approval Letter Photo')}
                </div>
                <div className="text-slate-500">
                  {familyDraft.approval_letter_url
                    ? t('ደብዳቤ ተያይዟል ✓', 'Approval letter attached ✓')
                    : t('ከጋለሪ ወይም ካሜራ ያስገቡ', 'Attach from gallery or camera')}
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleUploadFamilyImage('approval_letter_url', e)}
                className="hidden"
              />
            </label>
          </div>

          {familyError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {familyError}
            </div>
          )}

          <button
            type="button"
            onClick={handleAddFamilyMember}
            className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus size={15} />
            {t('የቤተሰብ ታካሚ ዝርዝር ላይ ጨምር', 'Add Family Patient to List')}
          </button>

          {familyMembers.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-700">
                {t(`የተጨመሩ የቤተሰብ ታካሚዎች (${familyMembers.length})`, `Added Family Patients (${familyMembers.length})`)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {familyMembers.map((fm) => (
                  <div
                    key={fm.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={fm.photo_url} alt={fm.full_name_am} className="w-11 h-11 rounded-lg object-cover" />
                      <div className="min-w-0 text-xs">
                        <div className="font-bold text-slate-900 truncate">{fm.full_name_am}</div>
                        <div className="text-slate-600">
                          {fm.relation} · {fm.age ? `${fm.age} yrs` : ''} · {t('ደብዳቤ ✓', 'Letter ✓')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFamilyMembers((prev) => prev.filter((x) => x.id !== fm.id))}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-between gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={15} />
              {t('ተመለስ', 'Back')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleFinalizeRegistration(false)}
              className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
              {t('አረጋግጥ እና የህክምና ካርድ ፍጠር', 'Confirm & Issue Digital Medical Card')}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Generated Digital Medical Card + 2-Copy Print + Dispatch */}
      {step === 4 && registeredPatient && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2.5 text-emerald-900">
              <CheckCircle2 size={20} className="text-emerald-700 shrink-0" />
              <div className="text-xs font-bold">
                {t(
                  `ምዝገባው በተሳካ ሁኔታ ተጠናቋል! አውቶማቲክ የካርድ ቁጥር፡ ${registeredPatient.card_number}`,
                  `Registration complete! Assigned unique Medical Card #${registeredPatient.card_number}`
                )}
              </div>
            </div>
            <span className="font-mono text-sm font-black text-emerald-800">
              #{registeredPatient.card_number}
            </span>
          </div>

          <MedicalCardPrintPanel patient={registeredPatient} assets={assets} lang={lang} />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={resetWizard}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
            >
              {t('አዲስ ታካሚ መዝግብ', 'Register Another Patient')}
            </button>
            {onCompleteAndDispatch && (
              <button
                type="button"
                onClick={() => onCompleteAndDispatch(registeredPatient)}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Send size={15} />
                {t('ወደ ካርድ ክፍል ወረፋ ላክ', 'Send to Card Room Queue')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Camera QR Scanner Modal */}
      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(val) => handleLookup(val)}
        titleAm="የፖሊስ ዲጂታል መታወቂያ QR ስካን"
        titleEn="Scan Police Digital ID QR"
        lang={lang}
      />

      {/* Printable Wall QR Poster for Patient Self-Check-in */}
      {showWallQrModal && (
        <div className="fixed inset-0 z-[180] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0B1B3A] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {t('ግድግዳ ላይ የሚለጠፍ የታካሚ መመዝገቢያ QR', 'Wall Self-Registration QR Poster')}
              </h3>
              <button type="button" onClick={() => setShowWallQrModal(false)} className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <div className="text-sm font-black text-[#0B1B3A]">
                የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ
              </div>
              <div className="text-xs font-bold text-emerald-800">
                አዲስ ታካሚ ሆነው ካርድ ለማውጣት ይህን QR በስልክዎ ስካን ያድርጉ
              </div>
              <div className="inline-block p-4 rounded-2xl border-2 border-[#0B1B3A] bg-white">
                <QRCodeSVG value={selfCheckinUrl} size={200} level="H" />
              </div>
              <div className="text-[11px] font-mono text-slate-500 break-all">{selfCheckinUrl}</div>
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Printer size={15} />
                  {t('ፖስተር ፕሪንት አድርግ', 'Print Poster')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
