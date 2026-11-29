import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  FlaskConical,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  Pill,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Syringe,
  Trash2,
  Users,
  X
} from 'lucide-react';
import {
  ClinicConsultation,
  ClinicConsultationCategory,
  ClinicUser,
  ClinicalAssistResponse,
  LangMode,
  compressImageFile,
  sanitizeImageDataUrl
} from '../types';
import {
  createClinicConsultation,
  replyToClinicConsultation,
  requestClinicalAssistance
} from '../firestoreService';

export type AssistantDepartment =
  | 'doctor'
  | 'lab'
  | 'pharmacy'
  | 'injection'
  | 'card_room'
  | 'general';

interface ClinicalAssistantPanelProps {
  currentUser: ClinicUser;
  consultations: ClinicConsultation[];
  lang: LangMode;
  defaultDepartment?: AssistantDepartment;
  prefillContext?: string;
  prefillCardNumber?: string;
  prefillVisitId?: string;
  asModal?: boolean;
  open?: boolean;
  onClose?: () => void;
}

interface QuickReferenceItem {
  id: string;
  dept: AssistantDepartment;
  titleAm: string;
  titleEn: string;
  summaryAm: string;
  summaryEn: string;
  stepsAm: string[];
  stepsEn: string[];
}

const OFFLINE_REFERENCES: QuickReferenceItem[] = [
  {
    id: 'ref-referral',
    dept: 'doctor',
    titleAm: 'የድንገተኛ ሪፈራል መስፈርቶች እና ቅድመ-ዝግጅት (Hospital Referral)',
    titleEn: 'Emergency Referral Criteria & Pre-Transfer Stabilization',
    summaryAm: 'ታካሚው ወደ አሶሳ ሪፈራል ሆስፒታል ወይም ከፍተኛ ሆስፒታል መላክ የሚገባው መቼ ነው?',
    summaryEn: 'When and how to stabilize and refer critically ill patients to Regional Referral Hospital.',
    stepsAm: [
      'ABCDE (Airway, Breathing, Circulation, Disability, Exposure) በመጀመሪያ ያረጋግጡ።',
      'BP < 90/60 mmHg፣ SpO2 < 90%፣ የንቃት መቀነስ፣ ከባድ የደም መፍሰስ ወይም የደረት ህመም ካለ IV መስመር እና ኦክሲጅን ይጀምሩ።',
      'የምርመራ ውጤቶችን፣ የተሰጡ መድሀኒቶችን፣ ሰዓቱን እና ቫይታል ሳይን በግልጽ በሪፈራል ወረቀት ላይ ይጻፉ።'
    ],
    stepsEn: [
      'Assess and stabilize ABCDE (Airway, Breathing, Circulation, Disability) before transfer.',
      'For BP < 90/60, SpO2 < 90%, altered mental status, active hemorrhage, or acute chest pain: establish IV access & O2.',
      'Document vitals, lab findings, administered medications with exact times on the referral slip.'
    ]
  },
  {
    id: 'ref-malaria',
    dept: 'lab',
    titleAm: 'የወባ (Malaria RDT / Blood Film) እና CBC ጥራት ማረጋገጫ',
    titleEn: 'Malaria Microscopy / RDT & CBC Quality Verification',
    summaryAm: 'የውጤት ልዩነት ወይም ጥርጣሬ ሲፈጠር መከተል ያለበት የላብራቶሪ ደንብ።',
    summaryEn: 'Laboratory verification steps when RDT/microscopy or CBC counts appear discrepant.',
    stepsAm: [
      'RDT ኔጋቲቭ ሆኖ ክሊኒካዊ ጥርጣሬ ከፍተኛ ከሆነ Thick & Thin Giemsa blood film በ100x oil immersion ያረጋግጡ።',
      'የEDTA ናሙና መርጋት (Clotting) ካለበት Platelet በሐሰት ዝቅ ስለሚል አዲስ ናሙና ይውሰዱ።',
      'ውጤቱ አሳሳቢ (Critical value: Hb < 7 g/dL, WBC > 30k, Severe parasitemia) ከሆነ ወዲያውኑ ለሀኪሙ ያሳውቁ።'
    ],
    stepsEn: [
      'If RDT is negative but clinical suspicion remains high, verify with Thick & Thin Giemsa smear.',
      'Check EDTA tube for micro-clots before reporting falsely low platelets or abnormal CBC flags.',
      'Immediately alert the Doctor via Consult/Notification for critical values (Hb < 7, severe parasitemia).'
    ]
  },
  {
    id: 'ref-pharma',
    dept: 'pharmacy',
    titleAm: 'መድሀኒት ሲያልቅ ወይም መስተጋብር ሲኖር መወሰድ ያለበት እርምጃ',
    titleEn: 'Stock-Out Alternatives, Expiry Block & Drug Interactions',
    summaryAm: 'የታዘዘ መድሀኒት በመጋዘን ካልተገኘ ወይም የመጠቀሚያ ጊዜው ከደረሰ።',
    summaryEn: 'Protocol when prescribed medicine is out of stock, near expiry, or shows interaction risk.',
    stepsAm: [
      'የታዘዘው መድሀኒት በመጋዘን ከሌለ ወይም ቀኑ ካለፈ በፍጹም አይስጡ — ከሀኪሙ ጋር በጋራ ምክክር አማራጭ መድሀኒት ይምረጡ።',
      'የኩላሊት/ጉበት ችግር፣ እርግዝና እና የመድሀኒት አለርጂ (Penicillin/Sulfa) መኖሩን ከመስጠት በፊት ያረጋግጡ።',
      'ለታካሚው የአወሳሰድ ሰዓት፣ ከምግብ በፊት/በኋላ እና የሙሉ ኮርስ ማጠናቀቅን በግልጽ ያስረዱ።'
    ],
    stepsEn: [
      'Never dispense expired medication; use Peer Consult to confirm therapeutic alternatives with the Doctor.',
      'Screen for pregnancy, renal/hepatic impairment, and beta-lactam or sulfa allergies prior to dispensing.',
      'Counsel patient clearly on dose interval, food timing, and completing full antimicrobial course.'
    ]
  },
  {
    id: 'ref-inj',
    dept: 'injection',
    titleAm: 'የመርፌ (IM / IV) ደህንነት እና አናፊላክሲስ ድንገተኛ እርምጃ',
    titleEn: 'Safe Injection Protocol & Anaphylaxis Readiness',
    summaryAm: 'መርፌ ከመስጠት በፊት እና አለርጂ ምላሽ ከታየ የሚደረግ ፈጣን እርምጃ።',
    summaryEn: 'Pre-injection verification and immediate anaphylaxis stabilization checklist.',
    stepsAm: [
      '5 Rights (ትክክለኛ ታካሚ፣ መድሀኒት፣ መጠን፣ መንገድ IM/IV፣ እና ሰዓት) ያረጋግጡ።',
      'Ceftriaxone/Penicillin ከሰጡ በኋላ ታካሚውን ቢያንስ ለ15–20 ደቂቃ ይከታተሉ።',
      'የመተንፈስ ችግር፣ እብጠት ወይም BP መውደቅ ከታየ ወዲያውኑ Adrenaline (Epinephrine) IM ይዘጋጁና ሀኪሙን ይጥሩ።'
    ],
    stepsEn: [
      'Verify the 5 Rights: Patient, Drug, Dose, Route (IM/IV/SC), and Time before every administration.',
      'Observe patient 15–20 minutes after parenteral antibiotics for urticaria, wheezing, or hypotension.',
      'If anaphylaxis occurs: call Doctor immediately, prepare IM Epinephrine 1:1000, elevate legs, give O2.'
    ]
  }
];

export const ClinicalAssistantPanel: React.FC<ClinicalAssistantPanelProps> = ({
  currentUser,
  consultations,
  lang,
  defaultDepartment = 'doctor',
  prefillContext = '',
  prefillCardNumber = '',
  prefillVisitId = '',
  asModal = false,
  open = true,
  onClose
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [tab, setTab] = useState<'ai' | 'peer' | 'refs'>('ai');
  const [department, setDepartment] = useState<AssistantDepartment>(defaultDepartment);
  const [question, setQuestion] = useState('');
  const [contextText, setContextText] = useState(prefillContext);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<ClinicalAssistResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Peer Consult Composer State
  const [peerTargetDept, setPeerTargetDept] = useState<string>('Doctor');
  const [peerCategory, setPeerCategory] = useState<ClinicConsultationCategory>('clinical');
  const [peerCardNumber, setPeerCardNumber] = useState(prefillCardNumber);
  const [peerQuestion, setPeerQuestion] = useState('');
  const [peerImage, setPeerImage] = useState('');
  const [peerSubmitting, setPeerSubmitting] = useState(false);
  const [peerSuccessMsg, setPeerSuccessMsg] = useState<string | null>(null);
  const [peerFilterDept, setPeerFilterDept] = useState<string>('all');
  const [peerSearch, setPeerSearch] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const peerFileRef = useRef<HTMLInputElement | null>(null);

  // Offline Reference Search
  const [refSearch, setRefSearch] = useState('');

  useEffect(() => {
    setDepartment(defaultDepartment);
  }, [defaultDepartment]);

  useEffect(() => {
    if (prefillContext) setContextText(prefillContext);
  }, [prefillContext]);

  useEffect(() => {
    if (prefillCardNumber) setPeerCardNumber(prefillCardNumber);
  }, [prefillCardNumber]);

  const promptPresets = useMemo(() => {
    switch (department) {
      case 'doctor':
        return [
          {
            am: 'ታካሚው ሲከብደው የሪፈራል መስፈርቶች እና ከመላኩ በፊት መደረግ ያለበት እርምጃ ምንድነው?',
            en: 'What are the referral criteria and pre-transfer stabilization steps for this case?'
          },
          {
            am: 'በቀረበው የህመም ምልክት እና የላብ ውጤት መሰረት ዋና ዋና የምርመራ አማራጮችን (Differential) አሳይ',
            en: 'Suggest key differential diagnoses and next investigations based on symptoms/labs.'
          },
          {
            am: 'ትክክለኛ የመጀመሪያ ደረጃ ህክምና እና መጠን (Ethiopian STG) ምን መሆን አለበት?',
            en: 'Recommend first-line Ethiopian STG treatment protocol and monitoring checks.'
          }
        ];
      case 'lab':
        return [
          {
            am: 'ይህን የላብራቶሪ ውጤት/ስላይድ እንዴት አንብቤ እና አረጋግጬ ለሀኪሙ ልመልስ?',
            en: 'How should I verify and interpret this laboratory test/specimen finding?'
          },
          {
            am: 'የውጤት ልዩነት (False positive/negative) እንዳይኖር ምን ተጨማሪ ቼክ ላድርግ?',
            en: 'What quality-control checks prevent false positive/negative results here?'
          }
        ];
      case 'pharmacy':
        return [
          {
            am: 'የታዘዘው መድሀኒት ካለቀ ትክክለኛ የመድሀኒት አማራጭ (Therapeutic Alternative) ምንድነው?',
            en: 'What is a safe therapeutic alternative if the prescribed medicine is out of stock?'
          },
          {
            am: 'የመድሀኒቶች መስተጋብር (Drug Interaction)፣ መጠን እና የአወሳሰድ ጥንቃቄን አሳይ',
            en: 'Check drug-drug interactions, dosing precautions, and patient counseling points.'
          }
        ];
      case 'injection':
        return [
          {
            am: 'የመርፌ አሰጣጥ (IM/IV) ደህንነት፣ ማቅለጫ እና የአለርጂ ክትትል ደንብ ምንድነው?',
            en: 'What are the safe dilution, route (IM/IV), and post-injection observation rules?'
          }
        ];
      default:
        return [
          {
            am: 'ታካሚውን ወደ ትክክለኛው ክፍል ለመላክ (Triage) እና ለመተባበር ምን ይመከራል?',
            en: 'How should departments coordinate triage and patient routing for this issue?'
          }
        ];
    }
  }, [department]);

  const handleImagePick = async (
    file: File | undefined,
    setter: (val: string) => void
  ) => {
    if (!file) return;
    const compressed = await compressImageFile(file, 1024, 1024, false);
    setter(sanitizeImageDataUrl(compressed));
  };

  const handleAskAi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim() && !imageDataUrl) {
      setAiError(
        t('እባክዎ ጥያቄዎን ይጻፉ ወይም ምስል ያስገቡ።', 'Please type a question or attach an image.')
      );
      return;
    }
    setLoadingAi(true);
    setAiError(null);
    try {
      const resp = await requestClinicalAssistance({
        department,
        question: question.trim(),
        contextSummary: contextText.trim(),
        imageDataUrl,
        lang
      });
      setAiResult(resp);
    } catch (err: any) {
      setAiError(err?.message || t('አጋዡን ማግኘት አልተቻለም።', 'Failed to reach assistant.'));
    } finally {
      setLoadingAi(false);
    }
  };

  const handleShareAiToPeer = () => {
    if (!aiResult) return;
    const targetMap: Record<AssistantDepartment, string> = {
      doctor: 'Lab',
      lab: 'Doctor',
      pharmacy: 'Doctor',
      injection: 'Doctor',
      card_room: 'Doctor',
      general: 'All'
    };
    setPeerTargetDept(targetMap[department] || 'All');
    setPeerCategory(
      department === 'lab'
        ? 'lab'
        : department === 'pharmacy'
        ? 'pharmacy'
        : department === 'injection'
        ? 'injection'
        : 'clinical'
    );
    setPeerQuestion(question.trim() || t('ከዚህ ጉዳይ ጋር የተያያዘ የጋራ ምክክር', 'Joint consultation request'));
    if (imageDataUrl) setPeerImage(imageDataUrl);
    setTab('peer');
  };

  const handlePostPeerConsult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerQuestion.trim()) return;
    setPeerSubmitting(true);
    setPeerSuccessMsg(null);
    try {
      const aiFormatted = aiResult
        ? `${aiResult.summary}\n• ${(aiResult.action_steps || []).join('\n• ')}`
        : '';
      await createClinicConsultation({
        card_number: peerCardNumber.trim(),
        visit_id: prefillVisitId,
        from_department: currentUser.role,
        to_department: peerTargetDept,
        category: peerCategory,
        question: peerQuestion.trim(),
        ai_guidance: aiFormatted,
        image_data_url: peerImage,
        created_by_name: currentUser.full_name,
        created_by_role: currentUser.role
      });
      setPeerQuestion('');
      setPeerImage('');
      setPeerSuccessMsg(
        t(
          'የምክክር ጥያቄዎ ወደ ተመረጠው ክፍል ተልኳል እና ማሳወቂያ ደርሷቸዋል!',
          'Consultation sent and notification delivered to the target department!'
        )
      );
    } finally {
      setPeerSubmitting(false);
    }
  };

  const handleSendReply = async (
    c: ClinicConsultation,
    nextStatus: 'answered' | 'resolved' = 'answered'
  ) => {
    const draft = (replyDrafts[c.id] || '').trim();
    if (!draft && nextStatus !== 'resolved') return;
    setReplyBusyId(c.id);
    try {
      await replyToClinicConsultation(
        c,
        draft,
        currentUser.full_name,
        currentUser.role,
        nextStatus
      );
      setReplyDrafts((prev) => ({ ...prev, [c.id]: '' }));
    } finally {
      setReplyBusyId(null);
    }
  };

  const filteredConsults = useMemo(() => {
    const q = peerSearch.trim().toLowerCase();
    return consultations.filter((c) => {
      if (peerFilterDept !== 'all') {
        const matchDept =
          c.to_department.toLowerCase() === peerFilterDept.toLowerCase() ||
          c.from_department.toLowerCase() === peerFilterDept.toLowerCase() ||
          c.to_department === 'All';
        if (!matchDept) return false;
      }
      if (!q) return true;
      return (
        c.question.toLowerCase().includes(q) ||
        (c.card_number || '').toLowerCase().includes(q) ||
        c.created_by_name.toLowerCase().includes(q) ||
        (c.replies || []).some((r) => r.text.toLowerCase().includes(q))
      );
    });
  }, [consultations, peerFilterDept, peerSearch]);

  const filteredRefs = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return OFFLINE_REFERENCES;
    return OFFLINE_REFERENCES.filter(
      (r) =>
        r.titleAm.toLowerCase().includes(q) ||
        r.titleEn.toLowerCase().includes(q) ||
        r.summaryAm.toLowerCase().includes(q) ||
        r.summaryEn.toLowerCase().includes(q) ||
        r.stepsAm.some((s) => s.toLowerCase().includes(q)) ||
        r.stepsEn.some((s) => s.toLowerCase().includes(q))
    );
  }, [refSearch]);

  if (asModal && !open) return null;

  const content = (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#0B1B3A] via-[#102b57] to-[#047857] text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-white/15 border border-[#fbbf24] flex items-center justify-center shrink-0">
            <Sparkles size={19} className="text-[#fbbf24]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold truncate">
              {t(
                'ብልህ የክሊኒክ፣ የላብ፣ የፋርማሲ እና የሪፈራል አጋዥ',
                'Smart Clinical, Lab, Pharmacy & Referral Assistant'
              )}
            </h2>
            <p className="text-[11px] text-emerald-100 truncate">
              {t(
                'በፅሁፍ ወይም በስዕል ይጠይቁ • ከሀኪም፣ ላቦራቶሪ እና ፋርማሲ ጋር በጋራ ይማከሩ',
                'Search & analyze via text or image • Collaborate live across Doctor, Lab & Pharmacy'
              )}
            </p>
          </div>
        </div>

        {asModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Mode Switcher Tabs */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('ai')}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
            tab === 'ai'
              ? 'bg-[#0B1B3A] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Sparkles size={14} className={tab === 'ai' ? 'text-[#fbbf24]' : ''} />
          <span>{t('ብልህ አጋዥ (ፅሁፍ እና ስዕል)', 'Smart AI Advisor (Text + Image)')}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('peer')}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
            tab === 'peer'
              ? 'bg-[#047857] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users size={14} />
          <span>{t('የክፍሎች የጋራ ምክክር', 'Inter-Dept Collaboration')}</span>
          <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] font-mono tabular-nums">
            {consultations.filter((c) => c.status !== 'resolved').length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('refs')}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
            tab === 'refs'
              ? 'bg-amber-600 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <BookOpen size={14} />
          <span>{t('ፈጣን ማጣቀሻ (Offline Search)', 'Quick Protocols (Offline)')}</span>
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* TAB 1: SMART TEXT + IMAGE ASSISTANT */}
        {tab === 'ai' && (
          <div className="space-y-4">
            {/* Department Selector */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'doctor', am: 'ሀኪም / ሪፈራል', en: 'Doctor / Referral', icon: Stethoscope },
                  { id: 'lab', am: 'ላቦራቶሪ', en: 'Laboratory', icon: FlaskConical },
                  { id: 'pharmacy', am: 'ፋርማሲ', en: 'Pharmacy', icon: Pill },
                  { id: 'injection', am: 'መርፌ ክፍል', en: 'Injection', icon: Syringe },
                  { id: 'general', am: 'አጠቃላይ ክሊኒክ', en: 'General Clinic', icon: Search }
                ] as const
              ).map((d) => {
                const Icon = d.icon;
                const active = department === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDepartment(d.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                      active
                        ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon size={14} className={active ? 'text-[#fbbf24]' : ''} />
                    <span>{t(d.am, d.en)}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick Prompt Chips */}
            <div className="flex flex-wrap gap-1.5">
              {promptPresets.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setQuestion(t(p.am, p.en))}
                  className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 transition-colors"
                >
                  + {t(p.am, p.en)}
                </button>
              ))}
            </div>

            <form onSubmit={handleAskAi} className="space-y-3">
              {contextText && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-extrabold text-slate-600 uppercase">
                      {t('ተያያዥ የጉዳይ መረጃ (ስም አልባ / Privacy-Safe Context)', 'Anonymized Case Context')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setContextText('')}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      {t('አጽዳ', 'Clear')}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={contextText}
                    onChange={(e) => setContextText(e.target.value)}
                    className="w-full text-xs text-slate-700 bg-white rounded-lg border border-slate-200 p-2"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-[#0B1B3A] mb-1">
                  {t(
                    'የሚፈልጉትን ምርመራ፣ ችግር፣ መድሀኒት ወይም የሪፈራል ጥያቄ ይጻፉ (ወይም ስዕል ያያይዙ)',
                    'Search / describe clinical problem, lab result, medicine question, or referral need'
                  )}
                </label>
                <textarea
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={t(
                    'ምሳሌ፡ "BP 85/55 እና ከፍተኛ ትኩሳት ያለው ታካሚ Widal positive ነው፤ ወደ ሆስፒታል ሪፈር ማድረግ ይገባል ወይስ ምን እርምጃ ልውሰድ?"',
                    'e.g. "Patient with fever, BP 85/55, positive malaria smear — stabilization & referral criteria?"'
                  )}
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#047857]"
                />
              </div>

              {/* Image Attach Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImagePick(e.target.files?.[0], setImageDataUrl)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Camera size={15} className="text-[#0B1B3A]" />
                    <span>
                      {t('ምስል ያስገቡ (የላብ ውጤት / መድሀኒት / ቁስል)', 'Attach Image (Lab / Rx / Photo)')}
                    </span>
                  </button>

                  {imageDataUrl && (
                    <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200">
                      <img
                        src={imageDataUrl}
                        alt="Attached clinical preview"
                        className="w-9 h-9 rounded-lg object-cover border border-emerald-300"
                      />
                      <span className="text-[11px] font-bold text-emerald-900">
                        {t('ምስል ገብቷል', 'Image attached')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setImageDataUrl('')}
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title={t('አስወግድ', 'Remove')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loadingAi}
                  className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[#0B1B3A] to-[#047857] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm disabled:opacity-60"
                >
                  {loadingAi ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Sparkles size={16} className="text-[#fbbf24]" />
                  )}
                  <span>
                    {loadingAi
                      ? t('በመተንተን ላይ...', 'Analyzing...')
                      : t('ትክክለኛ መስመር እና መፍትሄ አሳይ', 'Get Clinical Guidance')}
                  </span>
                </button>
              </div>
            </form>

            {aiError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-2.5">
                <div className="font-bold flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{aiError}</span>
                </div>
                <div className="flex flex-wrap gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => setTab('peer')}
                    className="px-3 py-1.5 rounded-lg bg-[#047857] text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Users size={12} />
                    <span>{t('ከክፍሎች ጋር ተማከር (Peer Consult)', 'Ask Peer Departments')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('refs')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <BookOpen size={12} />
                    <span>{t('ፈጣን Offline ማጣቀሻ ክፈት', 'Open Offline Protocols')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Structured AI Guidance Result */}
            {aiResult && (
              <div className="border border-emerald-200 bg-emerald-50/40 rounded-2xl p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2.5">
                  <div className="text-xs font-extrabold text-[#0B1B3A] flex items-center gap-1.5">
                    <CheckCircle2 size={16} className="text-emerald-700" />
                    <span>{t('የባለሙያ የውሳኔ አጋዥ ምክረ-ሀሳብ', 'Clinical Decision Support Output')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleShareAiToPeer}
                    className="min-h-[36px] px-3 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                  >
                    <Users size={13} className="text-[#fbbf24]" />
                    <span>{t('ለሌላ ክፍል ለምክክር አጋራ', 'Share to Dept Consult')}</span>
                  </button>
                </div>

                <div>
                  <div className="text-[11px] font-extrabold text-emerald-800 uppercase mb-1">
                    {t('ዋና ማጠቃለያ (Summary)', 'Clinical Assessment')}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-900 font-semibold leading-relaxed whitespace-pre-line">
                    {aiResult.summary}
                  </p>
                </div>

                {aiResult.action_steps?.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] font-extrabold text-[#0B1B3A] uppercase mb-1.5">
                      {t('መደረግ ያለባቸው እርምጃዎች (Recommended Steps)', 'Recommended Action Steps')}
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-4">
                      {aiResult.action_steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiResult.red_flags_and_referral?.length > 0 && (
                  <div className="bg-rose-50 rounded-xl border border-rose-200 p-3">
                    <div className="text-[11px] font-extrabold text-rose-900 uppercase mb-1.5 flex items-center gap-1.5">
                      <ShieldAlert size={14} className="text-rose-700" />
                      <span>
                        {t('የአደጋ ምልክቶች እና የሪፈራል መስፈርት', 'Red Flags & Hospital Referral Criteria')}
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-rose-950 list-disc pl-4 font-semibold">
                      {aiResult.red_flags_and_referral.map((rf, i) => (
                        <li key={i}>{rf}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiResult.department_collaboration && (
                  <div className="bg-sky-50 rounded-xl border border-sky-200 p-3">
                    <div className="text-[11px] font-extrabold text-sky-900 uppercase mb-1">
                      {t('የክፍሎች ትብብር (Doctor / Lab / Pharmacy)', 'Inter-Department Coordination')}
                    </div>
                    <p className="text-xs text-sky-950">{aiResult.department_collaboration}</p>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 italic">{aiResult.disclaimer}</p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LIVE INTER-DEPARTMENT PEER CONSULTATION */}
        {tab === 'peer' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Post New Consultation */}
            <form
              onSubmit={handlePostPeerConsult}
              className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 h-fit"
            >
              <div className="text-xs font-extrabold text-[#0B1B3A] flex items-center gap-1.5">
                <MessageSquarePlus size={16} className="text-[#047857]" />
                <span>
                  {t(
                    'ለሌላ ክፍል የምክክር ወይም የእገዛ ጥያቄ ላክ',
                    'Send Peer Consultation to Another Department'
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('ተቀባይ ክፍል', 'Target Dept')}
                  </label>
                  <select
                    value={peerTargetDept}
                    onChange={(e) => setPeerTargetDept(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="Doctor">{t('ሀኪም ክፍል (Doctor)', 'Doctor')}</option>
                    <option value="Lab">{t('ላቦራቶሪ (Lab)', 'Lab')}</option>
                    <option value="Pharmacy">{t('ፋርማሲ (Pharmacy)', 'Pharmacy')}</option>
                    <option value="Injection">{t('መርፌ ክፍል (Injection)', 'Injection')}</option>
                    <option value="Administrator">{t('አስተዳደር (Admin)', 'Administrator')}</option>
                    <option value="All">{t('ሁሉም ክፍሎች (All)', 'All Departments')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {t('ጉዳዩ', 'Category')}
                  </label>
                  <select
                    value={peerCategory}
                    onChange={(e) =>
                      setPeerCategory(e.target.value as ClinicConsultationCategory)
                    }
                    className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="clinical">{t('ህክምና / ምርመራ', 'Clinical')}</option>
                    <option value="referral">{t('ሪፈራል ጉዳይ', 'Referral')}</option>
                    <option value="lab">{t('ላቦራቶሪ', 'Lab')}</option>
                    <option value="pharmacy">{t('ፋርማሲ / መድሀኒት', 'Pharmacy')}</option>
                    <option value="injection">{t('መርፌ / ነርሲንግ', 'Injection')}</option>
                    <option value="general">{t('አጠቃላይ', 'General')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('የካርድ ቁጥር (አማራጭ)', 'Card # (Optional)')}
                </label>
                <input
                  type="text"
                  value={peerCardNumber}
                  onChange={(e) => setPeerCardNumber(e.target.value)}
                  placeholder="00001"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ጥያቄዎን ወይም ያጋጠመዎትን ችግር ይጻፉ', 'Describe question / case for peers')}
                </label>
                <textarea
                  rows={3}
                  required
                  value={peerQuestion}
                  onChange={(e) => setPeerQuestion(e.target.value)}
                  placeholder={t(
                    'ምሳሌ፡ "ለካርድ #00012 የታዘዘው Amoxicillin ስለሌለ በምን እንተካ?" ወይም "የWidal ውጤቱን ከክሊኒካል ምልክት ጋር እንገምግም"',
                    'Describe the clinical, lab, or pharmacy question...'
                  )}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={peerFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImagePick(e.target.files?.[0], setPeerImage)}
                />
                <button
                  type="button"
                  onClick={() => peerFileRef.current?.click()}
                  className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
                >
                  <ImageIcon size={14} />
                  <span>{t('ምስል አያይዝ', 'Attach Image')}</span>
                </button>
                {peerImage && (
                  <button
                    type="button"
                    onClick={() => setPeerImage('')}
                    className="text-xs font-bold text-rose-600 underline"
                  >
                    {t('ምስል አጥፋ', 'Remove image')}
                  </button>
                )}
              </div>

              {peerSuccessMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
                  {peerSuccessMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={peerSubmitting}
                className="w-full min-h-[42px] rounded-xl bg-[#047857] hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {peerSubmitting ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                <span>{t('ለምክክር ላክ', 'Send Consultation')}</span>
              </button>
            </form>

            {/* Consultation Thread List */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={peerSearch}
                    onChange={(e) => setPeerSearch(e.target.value)}
                    placeholder={t('በምክክሮች ውስጥ ፈልግ...', 'Search consultations...')}
                    className="w-full min-h-[40px] pl-8 pr-3 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <select
                  value={peerFilterDept}
                  onChange={(e) => setPeerFilterDept(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  <option value="all">{t('ሁሉም ክፍሎች', 'All Depts')}</option>
                  <option value="Doctor">Doctor</option>
                  <option value="Lab">Lab</option>
                  <option value="Pharmacy">Pharmacy</option>
                  <option value="Injection">Injection</option>
                </select>
              </div>

              {filteredConsults.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                  {t('ምንም የምክክር ጥያቄ የለም።', 'No consultation threads match your filter.')}
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {filteredConsults.map((c) => (
                    <div
                      key={c.id}
                      className="border border-slate-200 rounded-2xl p-3.5 bg-white space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-[#0B1B3A] text-white font-bold">
                            {c.from_department} → {c.to_department}
                          </span>
                          {c.card_number && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-bold">
                              #{c.card_number}
                            </span>
                          )}
                          <span className="text-slate-500 font-semibold">{c.created_by_name}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            c.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'answered'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-900 whitespace-pre-line">
                        {c.question}
                      </p>

                      {c.image_data_url && sanitizeImageDataUrl(c.image_data_url) && (
                        <img
                          src={sanitizeImageDataUrl(c.image_data_url)}
                          alt="Attached clinical case"
                          className="max-h-44 rounded-xl border border-slate-200 object-contain"
                        />
                      )}

                      {c.ai_guidance && (
                        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-950 whitespace-pre-line">
                          <strong>{t('AI ማጠቃለያ፡ ', 'AI Note: ')}</strong>
                          {c.ai_guidance}
                        </div>
                      )}

                      {/* Replies */}
                      {c.replies && c.replies.length > 0 && (
                        <div className="space-y-1.5 pl-3 border-l-2 border-slate-200">
                          {c.replies.map((r) => (
                            <div key={r.id} className="bg-slate-50 rounded-xl p-2 text-xs">
                              <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold mb-0.5">
                                <span>
                                  {r.by_name} ({r.by_role})
                                </span>
                                <span className="font-mono">{r.created_at.slice(11, 16)}</span>
                              </div>
                              <p className="text-slate-800">{r.text}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Reply Box */}
                      {c.status !== 'resolved' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[c.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder={t('መልስ ወይም ምክር ይጻፉ...', 'Write department reply...')}
                            className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl border border-slate-300 text-xs"
                          />
                          <button
                            type="button"
                            disabled={replyBusyId === c.id}
                            onClick={() => handleSendReply(c, 'answered')}
                            className="min-h-[38px] px-3 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold"
                          >
                            {t('መልስ', 'Reply')}
                          </button>
                          <button
                            type="button"
                            disabled={replyBusyId === c.id}
                            onClick={() => handleSendReply(c, 'resolved')}
                            className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                          >
                            {t('ተፈትቷል', 'Resolve')}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: OFFLINE SEARCHABLE CLINICAL, LAB, PHARMACY & REFERRAL PROTOCOLS */}
        {tab === 'refs' && (
          <div className="space-y-4">
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={refSearch}
                onChange={(e) => setRefSearch(e.target.value)}
                placeholder={t(
                  'ሪፈራል፣ ወባ፣ CBC፣ መድሀኒት፣ መርፌ ወይም ድንገተኛ ሁኔታ ይፈልጉ...',
                  'Search referral rules, malaria, CBC, pharmacy alternatives, injection safety...'
                )}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredRefs.map((ref) => (
                <div
                  key={ref.id}
                  className="border border-slate-200 rounded-2xl p-4 bg-slate-50/70 space-y-2"
                >
                  <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3A]">
                    {t(ref.titleAm, ref.titleEn)}
                  </div>
                  <p className="text-xs text-slate-600">{t(ref.summaryAm, ref.summaryEn)}</p>
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {(lang === 'am' ? ref.stepsAm : ref.stepsEn).map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (asModal) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs p-3 sm:p-6 flex items-center justify-center overflow-y-auto"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl"
        >
          {content}
        </div>
      </div>
    );
  }

  return content;
};
