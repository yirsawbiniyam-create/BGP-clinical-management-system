import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Presentation,
  Printer,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import {
  ClinicAssets,
  ClinicInventoryItem,
  ClinicPatient,
  ClinicStaff,
  ClinicUser,
  ClinicVisit,
  LangMode
} from '../types';
import coverClinicImg from '../../assets/images/system_cover_clinic_1795950093807.jpg';
import workflowImg from '../../assets/images/digital_workflow_doc_1795950094743.jpg';
import pharmacyLabImg from '../../assets/images/pharmacy_lab_tech_1795950094318.jpg';
import securityShieldImg from '../../assets/images/security_shield_net_1795950096234.jpg';

interface SystemDocumentationViewProps {
  assets: ClinicAssets;
  patients: ClinicPatient[];
  visits: ClinicVisit[];
  inventory: ClinicInventoryItem[];
  staffList: ClinicStaff[];
  currentUser: ClinicUser;
  lang: LangMode;
}

interface DocSlide {
  id: string;
  num: string;
  tagAm: string;
  tagEn: string;
  titleAm: string;
  titleEn: string;
  subtitleAm?: string;
  subtitleEn?: string;
  theme: 'navy' | 'emerald' | 'slate' | 'gold' | 'indigo';
  image?: string;
  imageCaptionAm?: string;
  imageCaptionEn?: string;
  bulletsAm: string[];
  bulletsEn: string[];
  table?: {
    headersAm: string[];
    headersEn: string[];
    rows: { am: string[]; en: string[] }[];
  };
  highlightAm?: string;
  highlightEn?: string;
}

async function toBase64DataUrl(src?: string): Promise<string | undefined> {
  if (!src) return undefined;
  if (src.startsWith('data:image/')) return src;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export const SystemDocumentationView: React.FC<SystemDocumentationViewProps> = ({
  assets,
  patients,
  visits,
  inventory,
  staffList,
  currentUser,
  lang
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [activeIdx, setActiveIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exporting, setExporting] = useState<'pptx' | 'pdf' | null>(null);
  const [exportProgress, setExportProgress] = useState<string>('');
  const [animMode, setAnimMode] = useState<'slide' | 'zoom' | 'fade'>('slide');
  const pdfDeckRef = useRef<HTMLDivElement | null>(null);

  const slides: DocSlide[] = useMemo(
    () => [
      {
        id: 'title',
        num: '01',
        tagAm: 'ርዕስ / Title Page',
        tagEn: 'Title Page',
        titleAm: 'የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም',
        titleEn: 'Benishangul-Gumuz Police Health Department Digital System',
        subtitleAm:
          'ሙሉ የስራ ሰነድ፣ የሲስተም መዋቅር፣ የአጠቃቀም መመሪያ እና የቴክኒክ ፕሮፖዛል (Comprehensive System Document)',
        subtitleEn:
          'Comprehensive System Documentation, Architecture, Operations Manual & Technical Proposal',
        theme: 'navy',
        image: coverClinicImg,
        imageCaptionAm: 'ዘመናዊ የፖሊስ ጤና መምሪያ ዲጂታል አገልግሎት ማዕከል',
        imageCaptionEn: 'Modern Police Health Department Digital Command Center',
        bulletsAm: [
          'የተቀናጀ የታካሚ ካርድ (00001+)፣ ከፖሊስ ዲጂታል መታወቂያ ጋር ቀጥታ ግንኙነት ያለው።',
          'ከካርድ ክፍል እስከ ሀኪም፣ ላቦራቶሪ፣ መርፌ ክፍል፣ ፋርማሲ፣ ሪፖርት እና አቴንዳንስ ሙሉ ዲጂታል ፍሰት።',
          'አዘጋጅ፡ የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ኮሚሽን ቴክኖሎጂ ማስፋፊያ እና መረጃ ማዕከል (by D.I BY)።'
        ],
        bulletsEn: [
          'Unified sequential Patient Medical Cards (00001+) synced live with Police Digital IDs.',
          'End-to-end digital workflow across Card Room, Doctor, Lab, Injection, Pharmacy, Reports & QR Attendance.',
          'Developed by Benishangul-Gumuz Police Commission Technology Expansion & Information Center (by D.I BY).'
        ],
        highlightAm: 'በጀግንነት መጠበቅ በሰብዓዊነት ማገልገል',
        highlightEn: 'Protect with Valor, Serve with Humanity'
      },
      {
        id: 'intro',
        num: '02',
        tagAm: 'መግቢያ / Introduction',
        tagEn: 'Introduction',
        titleAm: 'መግቢያ እና የሲስተሙ አጠቃላይ ዳራ',
        titleEn: 'Introduction & Institutional Context',
        subtitleAm: 'ዘመናዊ ቴክኖሎጂን በመጠቀም የፖሊስ ሰራዊቱንና የቤተሰቦቻቸውን የጤና አገልግሎት ማዘመን',
        subtitleEn: 'Modernizing Healthcare Delivery for Police Personnel & Commission-Approved Dependents',
        theme: 'emerald',
        image: workflowImg,
        imageCaptionAm: 'የተቀናጁ የክሊኒክ ክፍሎች ዲጂታል መረጃ ትስስር',
        imageCaptionEn: 'Connected Digital Clinic Stations',
        bulletsAm: [
          'የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ጤና መምሪያ በየዕለቱ ለንቁ የፖሊስ አባላት፣ ለቤተሰቦቻቸውና ለተመላላሽ ታካሚዎች ፈጣንና አስተማማኝ የህክምና አገልግሎት ይሰጣል።',
          'ይህ ዲጂታል ሲስተም ቀድሞ ከተዘጋጀው የፖሊስ ዲጂታል መታወቂያ ሲስተም (BG-Police-Id-System) ጋር በቀጥታ እንዲገናኝ ተደርጎ የተገነባ ሲሆን፣ መታወቂያው በሀላፊ አፕሩቭ ሲደረግ ወዲያውኑ ለክሊኒኩ አገልግሎት ዝግጁ ይሆናል።',
          'ሲስተሙ የታካሚውን የግል ሚስጥር እና የውስጥ መረጃ ደህንነት ከፍተኛ ጥበቃ በሚሰጥ መልኩ ከውጭ የፍለጋ ሞተሮች (Google) ተገልሎ እንዲሰራ ተደርጓል።'
        ],
        bulletsEn: [
          'The BG Police Health Department delivers daily medical care to active police members and authorized family dependents.',
          'Directly linked to the BG Police Digital ID System: once an officer’s ID is approved, their verified identity auto-populates clinic registration without exposing the ID database.',
          'Built as a strictly internal, privacy-first platform blocked from public search engine indexing.'
        ],
        highlightAm: `የአሁኑ ሲስተም ሁኔታ፡ ${patients.length} ካርዶች · ${visits.length} ጉብኝቶች · ${inventory.length} መድሀኒቶች · ${staffList.length} ባለሙያዎች`,
        highlightEn: `Live Snapshot: ${patients.length} Cards · ${visits.length} Visits · ${inventory.length} Items · ${staffList.length} Staff`
      },
      {
        id: 'objectives',
        num: '03',
        tagAm: 'አላማ / Objectives',
        tagEn: 'Objectives',
        titleAm: 'የሲስተሙ ዋና እና ዝርዝር አላማዎች',
        titleEn: 'General & Specific System Objectives',
        theme: 'slate',
        bulletsAm: [
          'ዋና አላማ፡ የፖሊስ ጤና መምሪያውን የህክምና፣ የላቦራቶሪ፣ የመርፌ፣ የፋርማሲ እና የአስተዳደር አገልግሎት ሙሉ በሙሉ ዲጂታል፣ ፈጣን እና ከስህተት የጸዳ ማድረግ።',
          'አባል ወደ ክሊኒክ ሲመጣ የፖሊስ መታወቂያውን QR በስልኩ ወይም በካርድ ክፍል ስካን አድርጎ በራሱ መረጃ ወስዶ ትክክለኛነቱን አረጋግጦ ከ 00001 ጀምሮ ልዩ የህክምና ካርድ መስጠት።',
          'በክፍሎች መካከል (ካርድ → ሀኪም → ላብ → መርፌ → ፋርማሲ) ያለውን የወረቀት ምልልስ በቀጥታ ዲጂታል ዝውውር እና ማሳወቂያ መተካት።',
          'የመድሀኒት ስቶር ክምችትን በትክክል መቆጣጠር፣ ጊዜው ያለፈበት ወይም በ30 ቀን ውስጥ የሚያበቃ መድሀኒት ለታካሚ እንዳይሰጥ በቀይ ማስጠንቀቅና መከልከል።',
          'ለሀኪሞች፣ ለላብራቶሪ እና ለፋርማሲ ባለሙያዎች በጽሑፍና በምስል የሚረዳ ብልህ አጋዥና የእርስ በእርስ ምክክር መድረክ ማቅረብ።'
        ],
        bulletsEn: [
          'General Objective: Digitize every clinical, diagnostic, pharmacy, and administrative workflow with zero paper loss.',
          'Verify active, approved Police Digital IDs automatically and assign unique sequential Medical Cards (00001+).',
          'Replace physical paper routing with real-time digital stage transfers and instant department notifications.',
          'Prevent unsafe dispensing through live stock deduction and strict 30-day red expiry blocking.',
          'Equip clinicians with text + image AI clinical/referral assistance and live inter-department consultation.'
        ]
      },
      {
        id: 'goals',
        num: '04',
        tagAm: 'ግብ / Goals & KPIs',
        tagEn: 'Goals & Targets',
        titleAm: 'የሲስተሙ ግቦች እና የሚጠበቁ ውጤቶች (Targets)',
        titleEn: 'Measurable Operational Goals & KPIs',
        theme: 'gold',
        table: {
          headersAm: ['ቁልፍ መለኪያ (KPI)', 'የሚጠበቅ ግብ (Target)', 'የሚረጋገጥበት መንገድ'],
          headersEn: ['Key Indicator', 'Target Goal', 'Verification Mechanism'],
          rows: [
            {
              am: ['የታካሚ ምዝገባ እና ካርድ ፍጥነት', 'ከ 1 ደቂቃ በታች (100% ዲጂታል)', 'QR ስካን + ከፖሊስ ID ራስ-ሰር መረጃ መውሰድ'],
              en: ['Patient Check-In Speed', '< 60 Seconds (100% Digital)', 'QR Scan + Auto-fill from Police ID']
            },
            {
              am: ['የተበላሸ/ጊዜ ያለፈ መድሀኒት መከላከል', '0% የአደጋ ስርጭት (≤30 ቀን እገዳ)', 'በፋርማሲ ቀይ ማስጠንቀቂያ እና አውቶማቲክ እገዳ'],
              en: ['Medication Expiry Safety', '0% Expired/Near-Expiry Dispensing', 'Red <=30d highlight & transaction lock']
            },
            {
              am: ['የመጠበቂያ ክፍል ወረፋ ግልጽነት', '100% የቀጥታ ስክሪን ክትትል', 'የካርድ ቁጥር ብቻ የሚያሳይ Live Queue Screen'],
              en: ['Waiting Room Transparency', '100% Real-Time Queue Visibility', 'Privacy-safe Live Screen (/live)']
            },
            {
              am: ['የሪፖርት ዝግጅት ፍጥነት', 'በአንድ ጠቅታ (Word/Excel/PPT/PDF)', 'ቀጥታ ከFirestore በተመረጠው ቀን ገደብ'],
              en: ['Executive Reporting', '1-Click Instant Generation', 'Date-filtered Word/Excel/PPT/PDF exports']
            },
            {
              am: ['የባለሙያ አቴንዳንስ እና ዲዉቲ', '100% በQR እና በአድሚን ተረኛ ዝርዝር', 'ልዩ ኮድ ስካን + የዲዉቲ ሮስተር ማረጋገጫ'],
              en: ['Staff Shift & Duty Control', '100% QR Verified Attendance', 'Unique staff QR + Admin Duty Roster lock']
            }
          ]
        }
      },
      {
        id: 'baseline',
        num: '05',
        tagAm: 'መነሻ ሁኔታ / Baseline',
        tagEn: 'Baseline Situation',
        titleAm: 'መነሻ ሁኔታ (ከሲስተሙ በፊት የነበረው አሰራር)',
        titleEn: 'Baseline Situation Prior to Digitalization',
        theme: 'slate',
        bulletsAm: [
          'የታካሚ ካርዶች በወረቀት ፋይል ካቢኔት ውስጥ ይቀመጡ የነበረ ሲሆን፣ አንድ ታካሚ ሲመለስ ማህደሩን ለማግኘት ከ15–30 ደቂቃ ይወስድ ነበር።',
          'የፖሊስ አባልነትን እና መታወቂያው አክቲቭ መሆኑን ወይም የቤተሰብ ተጠቃሚ መብትን በቃል ወይም በወረቀት ማረጋገጥ አስቸጋሪ ነበር።',
          'የላቦራቶሪ ውጤቶችና የመድሀኒት ማዘዣዎች በእጅ ጽሑፍ ስለሚተላለፉ የጽሑፍ አለመነበብ እና የመረጃ መጥፋት ያጋጥም ነበር።',
          'የፋርማሲ ክምችት እና የአገልግሎት ጊዜ (Expiry Date) በየዕለቱ በራሱ ስለማይቀነስ መድሀኒቶች ሳይታወቁ ማለቅ ወይም መበላሸት ይከሰት ነበር።',
          'የባለሙያዎች የስራ መግቢያ/መውጫ እና የዲዉቲ ተረኛ ቁጥጥር በወረቀት ፊርማ ብቻ ይከናወን ነበር።'
        ],
        bulletsEn: [
          'Paper filing cabinets caused 15–30 minute delays retrieving returning patient medical histories.',
          'No automated link existed to verify active vs. expired/retired Police Digital IDs at triage.',
          'Handwritten lab requests and prescriptions risked legibility errors and lost clinical slips.',
          'Manual pharmacy ledgers lacked automatic deduction and 30-day expiry blocking.',
          'Attendance and night/weekend duty shifts relied solely on manual paper sign-in sheets.'
        ]
      },
      {
        id: 'problems',
        num: '06',
        tagAm: 'የነበሩ ችግሮች / Problems',
        tagEn: 'Existing Problems',
        titleAm: 'በነባሩ አሰራር ላይ የነበሩ ዋና ዋና ችግሮች',
        titleEn: 'Key Operational Challenges Identified',
        theme: 'indigo',
        bulletsAm: [
          '1. የመረጃ መጥፋት እና መደጋገም፡ የወረቀት ካርድ ሲጠፋ የታካሚው ቀድሞ የነበረው የህክምና ታሪክ፣ አለርጂ እና ተመላላሽ መርፌ መረጃ ይጠፋል።',
          '2. ያልተፈቀደ ተጠቃሚ እና የመታወቂያ ክፍተት፡ ጡረታ የወጣ ወይም የተሰረዘ መታወቂያ ያለው ሰው ከአክቲቭ አባላት ለመለየት አስቸጋሪ ነበር።',
          '3. የፋርማሲ ስቶር መቆራረጥ፡ ሀኪሙ የታዘዘው መድሀኒት ስቶር ውስጥ መኖር አለመኖሩን ሳያውቅ ያዛል፤ ጊዜው ያለፈበት መድሀኒት በስህተት የመሰጠት ስጋት ነበር።',
          '4. የክፍሎች ትብብር መዘግየት፡ ላቦራቶሪ፣ ሀኪም እና ፋርማሲ ውስብስብ ጉዳይ ሲገጥማቸው በፍጥነት የሚማከሩበትና ሪፈራል የሚወስኑበት ዲጂታል አጋዥ አልነበረም።',
          '5. የሪፖርት ድካም፡ ወርሃዊ/ሳምንታዊ ሪፖርት በWord፣ Excel፣ PPT እና PDF ለማዘጋጀት ብዙ ቀናት ይወስድ ነበር።'
        ],
        bulletsEn: [
          '1. Lost & Fragmented Records: Damaged or missing paper cards erased vital allergy and follow-up histories.',
          '2. ID Verification Gaps: Inability to instantly distinguish active approved Police IDs from expired/revoked IDs.',
          '3. Blind Prescribing & Expiry Risk: Doctors lacked live store stock checks; near-expiry items risked dispensing.',
          '4. Siloed Departments: No rapid digital consult tool or AI diagnostic/referral support between stations.',
          '5. Slow Reporting & Network Bottlenecks: Compiling multi-format leadership reports took days of manual counting.'
        ]
      },
      {
        id: 'solutions',
        num: '07',
        tagAm: 'መፍትሄዎች / Solutions',
        tagEn: 'Problems Solved',
        titleAm: 'አዲሱ ሲስተም የሚፈታቸው ችግሮች (Before → After)',
        titleEn: 'How the Digital System Solves Every Challenge',
        theme: 'emerald',
        table: {
          headersAm: ['የነበረ ችግር', 'የዲጂታል ሲስተሙ መፍትሄ', 'ተጨባጭ ውጤት'],
          headersEn: ['Legacy Problem', 'Digital System Solution', 'Measurable Impact'],
          rows: [
            {
              am: ['የመታወቂያ እና ካርድ መደጋገም', 'ከፖሊስ ID ጋር ቀጥታ ፍተሻ + ልዩ ካርድ 00001+', '100% ትክክለኛ መለያ እና ዜሮ ድግግሞሽ'],
              en: ['Duplicate/Unverified IDs', 'Live Police ID check + Unique Card 00001+', '100% verified identity']
            },
            {
              am: ['የካርድ መጥፋት እና መቆራረጥ', 'QR ኮድ ያለው ካርድ + ሙሉ የስልክ እና ፕሪንት እይታ', 'በማንኛውም ጊዜ ሙሉ የህክምና ታሪክ'],
              en: ['Lost Paper History', 'QR Medical Card + Full Mobile & Print View', 'Permanent audit history']
            },
            {
              am: ['የመድሀኒት ማለቅና ጊዜ ማለፍ', 'ሲታዘዝ የስቶር እይታ + ≤30 ቀን ቀይ ማስጠንቀቂያና እገዳ', 'ዜሮ የተበላሸ መድሀኒት ስርጭት'],
              en: ['Stock-Out & Expired Drugs', 'Live stock check + <=30d red dispense block', 'Zero unsafe dispensing']
            },
            {
              am: ['የክፍሎች መቆራረጥና እገዛ እጦት', 'ብልህ AI (ጽሑፍ+ምስል) አጋዥ እና የክፍል ምክክር', 'ፈጣን ትክክለኛ ውሳኔና ሪፈራል'],
              en: ['Delayed Consults/Referrals', 'Multimodal AI Helper + Live Peer Consults', 'Rapid clinical consensus']
            },
            {
              am: ['የግል ሚስጥር እና የጎግል መጋለጥ', 'የተገለለ Live ስክሪን + ጠንካራ No-Index/Firewall', '100% የውስጥ ደህንነት'],
              en: ['Privacy & External Exposure', 'Zero-PII Live Screen + Strict No-Index Guard', 'Protected internal domain']
            }
          ]
        }
      },
      {
        id: 'benefits',
        num: '08',
        tagAm: 'ጥቅሙ / Benefits',
        tagEn: 'System Benefits',
        titleAm: 'የሲስተሙ ዘርፈ-ብዙ ጥቅሞች',
        titleEn: 'Strategic, Clinical & Patient Benefits',
        theme: 'navy',
        bulletsAm: [
          'ለታካሚዎች እና ቤተሰቦች፡ በQR ስካን ፈጣን አገልግሎት፣ ቀጠሮ እና ተመላላሽ መርፌ አለመዘንጋት፣ እንዲሁም የራሳቸውን ካርድና ታሪክ በ/my-card ማየት መቻል።',
          'ለሀኪሞች፣ ላቦራቶሪ እና ፋርማሲ፡ የተሟላ የታካሚ ታሪክ (Back History) በአንድ ጠቅታ፣ በአንድ ጊዜ ብዙ የላብ ታካሚዎችን ማስተናገድ፣ እና በጽሑፍ/ምስል የሚረዳ ብልህ አጋዥ።',
          'ለአስተዳደር እና ፋይናንስ/ስቶር ቁጥጥር፡ እያንዳንዱ መድሀኒት ወጪ ሲሆን በራሱ መቀነሱ፣ የቀጠሮ እና የዲዉቲ ሰዓት ሪፖርት በWord/Excel/PPT/PDF መውጣቱ።',
          'ለኮሚሽኑ አመራር፡ በየቀኑ የተገለገሉ አባላት፣ የበሽታ አዝማሚያ፣ የስቶር ፍላጎት እና የሰው ሃይል አፈጻጸም በቀጥታ መከታተል መቻል።',
          'ለኔትዎርክ ፍጥነት፡ የአካባቢ Cache (Local Persistence) እና ቀላል Code-Splitting ስላለው በዝቅተኛ ኢንተርኔትም ሳይንቀራፈፍ በፍጥነት ይሰራል።'
        ],
        bulletsEn: [
          'For Patients & Families: Fast QR triage, tracked injection follow-ups, and verified access to /my-card history.',
          'For Clinical Staff: Instant Back History, concurrent multi-patient Lab board, and text/image AI & peer consults.',
          'For Store & Admin: Atomic stock deduction, strict 30-day expiry lock, and 1-click Word/Excel/PPT/PDF exports.',
          'For Leadership: Real-time oversight of patient volume, inventory needs, and QR-verified staff attendance.',
          'For Low-Bandwidth Speed: Local Firestore persistence, asset caching, and lazy loading keep navigation instant.'
        ]
      },
      {
        id: 'workflow1',
        num: '09',
        tagAm: 'አጠቃቀም 1 / Workflow',
        tagEn: 'Usage & Workflow 1',
        titleAm: 'የሲስተሙ አሰራር እና አጠቃቀም (ከካርድ እስከ ፋርማሲ)',
        titleEn: 'End-to-End Clinical Workflow (Card Room to Pharmacy)',
        theme: 'emerald',
        image: pharmacyLabImg,
        imageCaptionAm: 'የፋርማሲ 30 ቀን ማስጠንቀቂያ፣ የላቦራቶሪ ውጤት እና ዲጂታል ክምችት ቁጥጥር',
        imageCaptionEn: 'Smart Pharmacy 30-Day Expiry Guard & Laboratory Processing',
        bulletsAm: [
          'ደረጃ 1 (ካርድ ምዝገባ)፡ አዲስ አባል በ/checkin ወይም በካርድ ክፍል የፖሊስ መታወቂያውን ስካን ያደርጋል → ሲስተሙ አክቲቭ መሆኑን አረጋግጦ ካርድ (00001+) ይሰጣል (ቤተሰብ መጨመር/ማስተካከል ይቻላል)።',
          'ደረጃ 2 (ካርድ ክፍል)፡ የታካሚውን ካርድ ፈልጎ ወይም QR ስካን አድርጎ ወደ ተመረጠው ሀኪም ወይም መርፌ ክፍል በወረፋ ይልካል (በመጠባበቅ ላይ)።',
          'ደረጃ 3 (ሀኪም ክፍል)፡ ሀኪሙ ታካሚውን ሲቀበል ሁኔታው «በምርመራ ላይ» ይሆናል፤ ቫይታል ሳይን፣ ላብ፣ መርፌ፣ መድሀኒት ወይም ቀጠሮ ሞልቶ ይልካል።',
          'ደረጃ 4 (ላቦራቶሪ)፡ ከ1 በላይ ታካሚ በአንድ ጊዜ ተቀብሎ ውጤት በመሙላት ለላከው ሀኪም ይመልሳል (ሀኪሙ ዘንድ ቅድሚያ ያገኛል)።',
          'ደረጃ 5 (መርፌ እና ፋርማሲ)፡ የመርፌ ክፍል ዶዝ መዝግቦ ያጠናቅቃል፤ ፋርማሲው የ30 ቀን ማብቂያ እና የስቶር ቀሪ አረጋግጦ ይሰጣል ወይም «በስቶር የለም» ብሎ ያሳውቃል።'
        ],
        bulletsEn: [
          'Step 1 (Card Registration): Scan Police ID via /checkin or Card Room -> auto-verify active status & issue Card 00001+.',
          'Step 2 (Card Dispatch): Scan card QR, select member/dependent, record complaint & queue to Doctor/Injection.',
          'Step 3 (Doctor Room): Accept patient, review Back History, record vitals/diagnosis, order Lab/Rx/Injection/Appointment.',
          'Step 4 (Laboratory): Process multiple concurrent patients and return digital results with Doctor priority boost.',
          'Step 5 (Injection & Pharmacy): Track multi-dose injections; enforce stock check & 30-day red expiry block before discharge.'
        ]
      },
      {
        id: 'workflow2',
        num: '10',
        tagAm: 'አጠቃቀም 2 / Smart Features',
        tagEn: 'Smart Modules & Portals',
        titleAm: 'ብልህ አጋዥ፣ የቀጥታ ስክሪን፣ የታካሚ ፖርታል እና QR አቴንዳንስ',
        titleEn: 'AI Clinical Helper, Live Queue Screen, Patient Portal & QR Attendance',
        theme: 'indigo',
        bulletsAm: [
          'ብልህ የህክምና አጋዥ (AI Helper & Peer Consult)፡ ሀኪሙ ሲከብደው ወይም ሪፈራል ሲያስፈልገው፣ ላቦራቶሪ/ፋርማሲ ጥርጣሬ ሲገጥማቸው በጽሑፍ ወይም ፎቶ (Slide/Prescription) አስገብተው መመሪያ ያገኛሉ፤ በክፍሎች መካከልም የቀጥታ ምክክር ይላላካሉ።',
          'ቀጥታ የወረፋ ስክሪን (/live)፡ በመጠበቂያ ክፍል TV ላይ የታካሚ ስም ሳይታይ የካርድ ቁጥር፣ የክፍል ዝውውር (ከስላሳ አኒሜሽን ጋር) እና በስራ ላይ ያሉ ሀኪሞችን ያሳያል።',
          'የታካሚ ራስ አገዝ ፖርታል (/my-card)፡ ታካሚው ካርዱ ላይ ያለውን QR ስካን አድርጎ በስልኩ ሙሉ ካርዱን እና የራሱን ማህደር ብቻ ማየት፣ ማውረድና ፕሪንት ማድረግ ይችላል (ወደ ዋናው ሲስተም መግባት አይችልም)።',
          'QR አቴንዳንስ እና ዲዉቲ (/attendance)፡ አድሚኑ ለሰራተኞች ልዩ ቁጥር እና የQR ካርድ ያዘጋጃል፤ መደበኛ ስራ እና በአድሚን የተመዘገበ የዲዉቲ ተረኛ ሰዓትን በስካን ይመዘግባል።'
        ],
        bulletsEn: [
          'AI Helper & Peer Consult: Text + image clinical/lab/pharmacy/referral decision support plus cross-department consultation threads.',
          'Live Waiting Screen (/live): Zero-PII TV display with smooth CSS stage-transfer animations and live on-duty doctors.',
          'Patient Self-Portal (/my-card): Isolated QR portal allowing patients to view/print their own card & history without staff access.',
          'QR Attendance & Duty (/attendance): Unique staff QR cards with Admin-enforced Duty Roster clock-in validation.'
        ]
      },
      {
        id: 'hr',
        num: '11',
        tagAm: 'የሰው ሃይል / Human Resources',
        tagEn: 'Required Workforce',
        titleAm: 'ሲስተሙን ለማስኬድ የሚያስፈልገው የሰው ሃይል (HR)',
        titleEn: 'Required Human Resources & Operational Roles',
        theme: 'slate',
        table: {
          headersAm: ['የስራ ድርሻ (Role)', 'ብዛት', 'በሲስተሙ ውስጥ ያለው ኃላፊነት'],
          headersEn: ['Role / Position', 'Staff Count', 'System Responsibilities'],
          rows: [
            {
              am: ['የሲስተም አስተዳዳሪ (Administrator / IT & Health Head)', '1–2', 'የተጠቃሚ መለያ መፍጠር፣ የዲዉቲ ሮስተር ማጽደቅ፣ ሎጎ/ባንዲራ መጫን፣ ሪፖርትና ደህንነት መቆጣጠር'],
              en: ['System Administrator', '1–2', 'Manage accounts, Duty Roster, branding assets, security oversight & exports']
            },
            {
              am: ['የካርድ ክፍል ባለሙያ (Card Room Officer)', '2', 'የፖሊስ ID ማረጋገጥ፣ አዲስ ካርድ (00001+) እና ቤተሰብ መመዝገብ፣ ካርድ ፕሪንት እና ወረፋ መላክ'],
              en: ['Card Room Officer', '2', 'Verify Police IDs, issue cards (00001+), register dependents, dispatch queues']
            },
            {
              am: ['ሀኪሞች / ጤና መኮንኖች (Doctors / Health Officers)', '2–4', 'ምርመራ፣ ቫይታል ሳይን፣ ላብ/መርፌ/መድሀኒት ማዘዝ፣ ቀጠሮ መሙላት እና AI/ሪፈራል ምክክር'],
              en: ['Physicians / Health Officers', '2–4', 'Clinical exam, vitals, diagnosis, orders, appointments, AI & referral consults']
            },
            {
              am: ['የላቦራቶሪ ባለሙያዎች (Lab Technicians)', '2', 'ብዙ ታካሚዎችን በአንዴ ተቀብሎ ምርመራ መስራት እና ውጤት በቀጥታ ለሀኪም መላክ'],
              en: ['Lab Technicians', '2', 'Concurrent sample intake, test entry, QC verification & instant doctor return']
            },
            {
              am: ['የመርፌ እና ነርሲንግ ባለሙያ (Injection / Nurse)', '1–2', 'የመርፌ ትዕዛዝ እና ተመላላሽ ቀጠሮ ዶዝ መዝግቦ ማከናወን'],
              en: ['Injection / Nursing Staff', '1–2', 'Administer multi-dose injections and log repeat follow-up visits']
            },
            {
              am: ['ፋርማሲስት / የስቶር ባለሙያ (Pharmacist & Storekeeper)', '2', 'መድሀኒት መመዝገብ፣ ≤30 ቀን ማብቂያ መቆጣጠር፣ ማደል እና የአክሲዮን እጥረት ሪፖርት መስጠት'],
              en: ['Pharmacist & Storekeeper', '2', 'Manage stock batches, enforce 30-day expiry safety block & dispense prescriptions']
            }
          ]
        }
      },
      {
        id: 'materials',
        num: '12',
        tagAm: 'ማተሪያል / Materials',
        tagEn: 'Required Materials',
        titleAm: 'የሚያስፈልጉ ማተሪያሎች እና የቴክኖሎጂ መሳሪያዎች',
        titleEn: 'Required Hardware, Network & Consumable Materials',
        theme: 'gold',
        table: {
          headersAm: ['መሳሪያ / ማተሪያል', 'የሚመከር ብዛት', 'አገልግሎት / መግለጫ'],
          headersEn: ['Hardware / Material', 'Qty', 'Purpose & Specification'],
          rows: [
            {
              am: ['ዴስክቶፕ ኮምፒውተር ወይም ታብሌት (PC/Laptop)', '6–8', 'ለካርድ ክፍል (1-2)፣ ሀኪም (2)፣ ላብ (1)፣ መርፌ (1)፣ ፋርማሲ (1)፣ አድሚን (1)'],
              en: ['Workstation PCs / Tablets', '6–8', '1–2 Card Room, 2 Doctor, 1 Lab, 1 Injection, 1 Pharmacy, 1 Admin']
            },
            {
              am: ['የQR / ባርኮድ ስካነር ወይም ካሜራ (Scanner/Webcam)', '3–4', 'ለካርድ ክፍል፣ ለፋርማሲ እና ለአቴንዳንስ መግቢያ (ወይም በስልክ ካሜራ)'],
              en: ['2D QR Scanners / Mobile Cams', '3–4', 'Fast patient card, Police ID & staff attendance scanning']
            },
            {
              am: ['የPVC መታወቂያ ካርድ ፕሪንተር + ባዶ ካርዶች', '1 + 1000 ካርድ', 'CR80 / 100×64mm የህክምና ካርድ እና የባለሙያ QR ካርድ ለማተም'],
              en: ['ID Card Printer + Blank Cards', '1 + 1,000', 'Print durable QR Medical Cards & Staff Attendance badges']
            },
            {
              am: ['A4 ሌዘር ፕሪንተር + ወረቀት + ቶነር', '1', 'ሙሉ የታካሚ ማህደር፣ ሪፈራል እና ወርሃዊ ሪፖርቶችን ለማተም'],
              en: ['A4 Laser Printer & Supplies', '1', 'Print full patient histories, referral sheets & PDF/Word reports']
            },
            {
              am: ['ትልቅ ስማርት ቲቪ (43"+ Smart TV / Monitor)', '1–2', 'በመጠበቂያ አዳራሽ ውስጥ ቀጥታ ወረፋ (/live) እና በስራ ላይ ያሉ ሀኪሞችን ለማሳየት'],
              en: ['43"+ Waiting Room Smart TV', '1–2', 'Display /live privacy-safe queue & on-duty doctor screen']
            },
            {
              am: ['UPS ባትሪ እና ባለሁለት ኔትዎርክ (Wi-Fi + 4G Router)', '4 UPS + 1 Router', 'መብራት/ኢንተርኔት ቢቆራረጥም በአካባቢ Cache አገልግሎቱ እንዳይቋረጥ'],
              en: ['UPS Backup & Dual-WAN Wi-Fi', '4 UPS + Router', 'Uninterrupted operation paired with local Firestore cache']
            }
          ]
        }
      },
      {
        id: 'security_proactive',
        num: '13',
        tagAm: 'ደህንነት እና ተጨማሪ / Security & Recommendations',
        tagEn: 'Security & Recommended Standards',
        titleAm: 'መሆን ያለበት፣ የደህንነት ጥበቃ እና ተጨማሪ ማሻሻያዎች',
        titleEn: 'Security Hardening, Standards & Proactive Enhancements',
        theme: 'navy',
        image: securityShieldImg,
        imageCaptionAm: 'የውስጥ ሲስተም ጠንካራ የደህንነት ጋሻ እና የጎግል መከላከያ (Zero Public Indexing)',
        imageCaptionEn: 'Internal Security Shield & Complete Search Engine Blocking',
        bulletsAm: [
          'የጎግል እና የውጭ ጠለፋ መከላከያ፡ robots.txt፣ X-Robots-Tag፣ noindex meta፣ Crawler/Scanner 403 block እና የተለመዱ የሃከር መንገዶች (.env, .git, wp-admin) ሙሉ እገዳ ተገጥሟል።',
          'የመግቢያ እና ሴሽን ጥበቃ፡ PBKDF2-SHA-256 የይለፍ ቃል ምስጠራ፣ 5 ጊዜ ስህተት ሲኖር 60 ሰከንድ መቆለፍ እና 20 ደቂቃ እንቅስቃሴ ከሌለ በራሱ መውጣት (Auto-Logout)።',
          'በራሳችን የጨመርናቸው ጠቃሚ መመዘኛዎች፡ (ሀ) የ30 ቀን መድሀኒት ማብቂያ ቀይ ማስጠንቀቂያና እገዳ፣ (ለ) ዝቅተኛ ኔትዎርክ ላይ የማይንቀራፈፍ Local Cache እና Code-Splitting፣ (ሐ) የቅርብ የሪፈራል እና የላብ የAI ምክክር መድረክ።',
          'መሆን ያለበት የአሰራር ደንብ (SOP)፡ የነባሪው «admin» የይለፍ ቃል በመጀመሪያው ቀን መቀየር፣ በየሳምንቱ የፋርማሲ ፊዚካል ቆጠራ ከስቶሩ ጋር ማመሳከር እና በየሩብ ዓመቱ የሰራተኞች የይለፍ ቃል ማደስ።'
        ],
        bulletsEn: [
          'Anti-Indexing & Edge Shield: robots.txt, X-Robots-Tag, noindex meta, automated crawler 403 blocking & probe-path denial.',
          'Auth & Session Guards: PBKDF2-SHA-256 hashing, 5-attempt brute-force lockout, and 20-minute idle auto-logout.',
          'Proactively Added Capabilities: 30-day red expiry dispense block, local offline-resilient cache + lazy loading, and AI/peer consults.',
          'Recommended Governance SOP: Change default admin password immediately, perform weekly physical stock audits, and rotate passwords quarterly.'
        ]
      },
      {
        id: 'conclusion',
        num: '14',
        tagAm: 'ማጠቃለያ / Conclusion',
        tagEn: 'Conclusion',
        titleAm: 'ማጠቃለያ እና የቀጣይ ትግበራ እርምጃዎች',
        titleEn: 'Conclusion & Deployment Roadmap',
        subtitleAm: 'ለቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዘመናዊ፣ ፈጣን እና አስተማማኝ የዲጂታል ጤና አገልግሎት ዝግጁ ነው',
        subtitleEn: 'Ready for Full Operational Rollout Across All Health Department Stations',
        theme: 'emerald',
        image: coverClinicImg,
        bulletsAm: [
          'ይህ ሲስተም የታካሚውን ጉዞ ከካርድ ምዝገባ ጀምሮ እስከ ህክምና ማጠናቀቂያ እና ሪፖርት ድረስ በአንድ የተጠበቀ መድረክ በማዋሃድ ጊዜን፣ ወጪን እና የሰው ጉልበትን ይቆጥባል።',
          'በመድሀኒት ቁጥጥር፣ በላብራቶሪ ትስስር፣ በAI ክሊኒካዊ አጋዥ፣ በቀጥታ ስክሪን እና በአቴንዳንስ የአሰራር ግልጽነት እና የታካሚ ደህንነትን በከፍተኛ ደረጃ ያሳድጋል።',
          'የቀጣይ እርምጃዎች፡ (1) ለባለሙያዎች የ1 ቀን ተግባራዊ ስልጠና መስጠት፣ (2) የመጀመሪያ የፋርማሲ መጋዘን ክምችት ማስገባት፣ (3) በ/live ስክሪን እና በ/checkin QR ስራ መጀመር።'
        ],
        bulletsEn: [
          'Unifying every clinical & administrative station into one protected platform drastically reduces wait times and paperwork.',
          'Built-in 30-day expiry prevention, AI + peer consultation, and QR accountability ensure the highest safety standard.',
          'Next Steps: (1) Conduct 1-day hands-on staff orientation, (2) Import baseline pharmacy inventory, (3) Activate /live TV display & /checkin QR.'
        ],
        highlightAm:
          'የበለፀገው በቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ኮሚሽን ቴክኖሎጂ ማስፋፊያ እና መረጃ ማዕከል (by D.I BY )',
        highlightEn:
          'Developed by Benishangul-Gumuz Police Commission Technology Expansion & Info Center (by D.I BY )'
      }
    ],
    [patients.length, visits.length, inventory.length, staffList.length]
  );

  const currentSlide = slides[activeIdx] || slides[0];

  useEffect(() => {
    if (!autoPlay) return;
    const id = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(id);
  }, [autoPlay, slides.length]);

  const themeClasses = (theme: DocSlide['theme']) => {
    switch (theme) {
      case 'emerald':
        return 'from-[#042f2e] via-[#064e3b] to-[#0B1B3A] border-emerald-400/35';
      case 'gold':
        return 'from-[#1e1b0d] via-[#0B1B3A] to-[#0f2942] border-amber-400/40';
      case 'indigo':
        return 'from-[#1e1b4b] via-[#0B1B3A] to-[#082f49] border-indigo-400/35';
      case 'slate':
        return 'from-[#0f172a] via-[#1e293b] to-[#0B1B3A] border-slate-400/30';
      default:
        return 'from-[#061529] via-[#0B1B3A] to-[#064e3b] border-[#C89B2B]/40';
    }
  };

  const animClass =
    animMode === 'zoom'
      ? 'animate-doc-zoom'
      : animMode === 'fade'
      ? 'animate-doc-fade'
      : 'animate-doc-slide';

  // --- Export Rich Animated-Style Native PowerPoint (.pptx) ---
  const handleExportPptx = async () => {
    setExporting('pptx');
    setExportProgress(t('ምስሎች እና ሰንዶች በመዘጋጀት ላይ...', 'Preparing slides & images...'));
    try {
      const { default: PptxGenJS } = await import('pptxgenjs');
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_16x9';
      pptx.title = 'Benishangul-Gumuz Police Health Department Digital System Document';
      pptx.author = currentUser.full_name || 'BG Police Technology Center (by D.I BY)';

      const [
        policeLogoB64,
        healthLogoB64,
        ethFlagB64,
        bgrFlagB64,
        coverB64,
        workflowB64,
        pharmB64,
        shieldB64
      ] = await Promise.all([
        toBase64DataUrl(assets.police_logo),
        toBase64DataUrl(assets.health_logo),
        toBase64DataUrl(assets.eth_flag),
        toBase64DataUrl(assets.bgr_flag),
        toBase64DataUrl(coverClinicImg),
        toBase64DataUrl(workflowImg),
        toBase64DataUrl(pharmacyLabImg),
        toBase64DataUrl(securityShieldImg)
      ]);

      const imageMap: Record<string, string | undefined> = {
        [coverClinicImg]: coverB64,
        [workflowImg]: workflowB64,
        [pharmacyLabImg]: pharmB64,
        [securityShieldImg]: shieldB64
      };

      const bgColors: Record<DocSlide['theme'], string> = {
        navy: '071936',
        emerald: '053B34',
        slate: '0F172A',
        gold: '12203A',
        indigo: '171A42'
      };

      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        setExportProgress(`${t('ስላይድ', 'Slide')} ${i + 1} / ${slides.length}`);
        const pSlide = pptx.addSlide();
        pSlide.background = { color: bgColors[s.theme] };

        // Top modern accent bar (Ethiopian/BGR tri-accent)
        pSlide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 3.33, h: 0.08, fill: { color: '047857' } });
        pSlide.addShape(pptx.ShapeType.rect, { x: 3.33, y: 0, w: 3.34, h: 0.08, fill: { color: 'F59E0B' } });
        pSlide.addShape(pptx.ShapeType.rect, { x: 6.67, y: 0, w: 3.33, h: 0.08, fill: { color: 'DC2626' } });

        // Subtle decorative side panel
        pSlide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0.08,
          w: 0.14,
          h: 5.54,
          fill: { color: 'C89B2B' }
        });

        // Header logos & flags
        if (ethFlagB64) {
          pSlide.addImage({ data: ethFlagB64, x: 0.35, y: 0.22, w: 0.55, h: 0.34 });
        }
        if (policeLogoB64) {
          pSlide.addImage({ data: policeLogoB64, x: 1.0, y: 0.18, w: 0.42, h: 0.42, rounding: true });
        }
        if (healthLogoB64) {
          pSlide.addImage({ data: healthLogoB64, x: 1.5, y: 0.18, w: 0.42, h: 0.42, rounding: true });
        }
        if (bgrFlagB64) {
          pSlide.addImage({ data: bgrFlagB64, x: 9.1, y: 0.22, w: 0.55, h: 0.34 });
        }

        // Slide Tag & Number
        pSlide.addText(`${s.num}  |  ${lang === 'am' ? s.tagAm : s.tagEn}`, {
          x: 2.05,
          y: 0.22,
          w: 6.9,
          h: 0.34,
          fontSize: 11,
          bold: true,
          color: 'FDE68A'
        });

        // Main Title
        pSlide.addText(lang === 'am' ? s.titleAm : s.titleEn, {
          x: 0.38,
          y: 0.72,
          w: 9.25,
          h: 0.65,
          fontSize: s.id === 'title' ? 23 : 19,
          bold: true,
          color: 'FFFFFF',
          fontFace: 'Noto Sans Ethiopic'
        });

        if (s.subtitleAm || s.subtitleEn) {
          pSlide.addText(lang === 'am' ? s.subtitleAm || '' : s.subtitleEn || '', {
            x: 0.38,
            y: 1.32,
            w: 9.25,
            h: 0.38,
            fontSize: 11.5,
            color: 'A7F3D0',
            fontFace: 'Noto Sans Ethiopic'
          });
        }

        const contentTop = s.subtitleAm || s.subtitleEn ? 1.78 : 1.48;
        const slideImgB64 = s.image ? imageMap[s.image] : undefined;

        if (s.table) {
          const hdrs = (lang === 'am' ? s.table.headersAm : s.table.headersEn).map((h) => ({
            text: h,
            options: { bold: true, fill: { color: 'C89B2B' }, color: '0B1B3A', fontSize: 10.5 }
          }));
          const rows = s.table.rows.map((r, rIdx) =>
            (lang === 'am' ? r.am : r.en).map((cell) => ({
              text: cell,
              options: {
                fill: { color: rIdx % 2 === 0 ? '13294B' : '0E203D' },
                color: 'F1F5F9',
                fontSize: 9.5
              }
            }))
          );
          pSlide.addTable([hdrs, ...rows], {
            x: 0.38,
            y: contentTop,
            w: 9.25,
            border: { pt: 0.75, color: '334155' },
            fontFace: 'Noto Sans Ethiopic'
          });
        } else {
          const bullets = lang === 'am' ? s.bulletsAm : s.bulletsEn;
          const textW = slideImgB64 ? 5.35 : 9.25;

          // Glass card container for bullets
          pSlide.addShape(pptx.ShapeType.roundRect, {
            x: 0.38,
            y: contentTop,
            w: textW,
            h: 3.18,
            fill: { color: '0F2547', transparency: 15 },
            line: { color: '34D399', pt: 0.75 }
          });

          pSlide.addText(
            bullets.map((b) => ({
              text: `• ${b}\n`,
              options: { fontSize: 11, color: 'F8FAFC', breakLine: true, paraSpaceAfter: 6 }
            })),
            {
              x: 0.52,
              y: contentTop + 0.14,
              w: textW - 0.28,
              h: 2.9,
              valign: 'top',
              fontFace: 'Noto Sans Ethiopic'
            }
          );

          if (slideImgB64) {
            pSlide.addShape(pptx.ShapeType.roundRect, {
              x: 5.9,
              y: contentTop,
              w: 3.72,
              h: 2.55,
              fill: { color: '0B1B3A' },
              line: { color: 'C89B2B', pt: 1.5 }
            });
            pSlide.addImage({
              data: slideImgB64,
              x: 5.96,
              y: contentTop + 0.06,
              w: 3.6,
              h: 2.12
            });
            if (s.imageCaptionAm || s.imageCaptionEn) {
              pSlide.addText(lang === 'am' ? s.imageCaptionAm || '' : s.imageCaptionEn || '', {
                x: 5.96,
                y: contentTop + 2.22,
                w: 3.6,
                h: 0.3,
                fontSize: 8.5,
                color: 'FDE68A',
                align: 'center'
              });
            }
          }
        }

        if (s.highlightAm || s.highlightEn) {
          pSlide.addShape(pptx.ShapeType.roundRect, {
            x: 0.38,
            y: 4.96,
            w: 9.25,
            h: 0.32,
            fill: { color: '064E3B' },
            line: { color: 'F59E0B', pt: 0.75 }
          });
          pSlide.addText(lang === 'am' ? s.highlightAm || '' : s.highlightEn || '', {
            x: 0.48,
            y: 4.98,
            w: 9.05,
            h: 0.28,
            fontSize: 10,
            bold: true,
            color: 'FEF08A',
            align: 'center',
            fontFace: 'Noto Sans Ethiopic'
          });
        }

        // Slide Footer
        pSlide.addText(
          `የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ ዲጂታል ሲስተም (by D.I BY)   |   Slide ${s.num}/${slides.length}`,
          {
            x: 0.38,
            y: 5.33,
            w: 9.25,
            h: 0.24,
            fontSize: 8.5,
            color: '94A3B8',
            align: 'right'
          }
        );
      }

      await pptx.writeFile({
        fileName: `BG-Police-Health-Digital-System-Full-Doc.pptx`
      });
    } finally {
      setExporting(null);
      setExportProgress('');
    }
  };

  // --- Export Multi-Page Visual PDF (.pdf) with crisp slides, photos, logos & flags ---
  const handleExportPdf = async () => {
    if (!pdfDeckRef.current) return;
    setExporting('pdf');
    setExportProgress(t('PDF በማዘጋጀት ላይ...', 'Rendering visual PDF slides...'));
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ]);

      const slideEls = Array.from(
        pdfDeckRef.current.querySelectorAll('[data-pdf-slide]')
      ) as HTMLElement[];
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < slideEls.length; i++) {
        setExportProgress(`PDF ${i + 1} / ${slideEls.length}`);
        const canvas = await html2canvas(slideEls[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: '#071936'
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        if (i > 0) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
      }

      pdf.save('BG-Police-Health-Digital-System-Full-Document.pdf');
    } finally {
      setExporting(null);
      setExportProgress('');
    }
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#050e1d] p-3 sm:p-5 overflow-y-auto space-y-4'
          : 'space-y-5'
      }
    >
      {/* Top Action Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-black text-[#0B1B3A] flex items-center gap-2">
            <BookOpen size={20} className="text-emerald-700 shrink-0" />
            <span className="truncate">
              {t(
                'የሲስተሙ ሙሉ ሰነድ እና አኒሜሽን ፕሬዘንቴሽን (PPT & PDF)',
                'Comprehensive System Document & Animated Presentation (PPT & PDF)'
              )}
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {t(
              'ርዕስ፣ መግቢያ፣ አላማ፣ ግብ፣ መነሻ ሁኔታ፣ ችግሮች፣ መፍትሄዎች፣ ጥቅም፣ አጠቃቀም፣ የሰው ሃይል፣ ማተሪያል፣ ደህንነት እና ማጠቃለያ (ከፎቶ፣ ሎጎ እና ባንዲራ ጋር)።',
              'All 14 chapters with modern backgrounds, animations, logos, flags & visuals — exportable as PPTX and PDF.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportPptx}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-[#fef08a] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {exporting === 'pptx' ? <Loader2 size={15} className="animate-spin" /> : <Presentation size={15} />}
            <span>{exporting === 'pptx' ? exportProgress : t('PowerPoint (.pptx) አውርድ', 'Download .PPTX')}</span>
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportPdf}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {exporting === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
            <span>{exporting === 'pdf' ? exportProgress : t('PDF (.pdf) አውርድ', 'Download .PDF')}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={15} />
            <span className="hidden sm:inline">{t('ፕሪንት / Vector PDF', 'Print PDF')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            <span className="hidden sm:inline">
              {isFullscreen ? t('ዝጋ', 'Exit') : t('ሙሉ ስክሪን', 'Fullscreen')}
            </span>
          </button>
        </div>
      </div>

      {/* Presentation Controls & Chapter Navigator */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left TOC */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-[#0B1B3A] text-white text-xs font-black flex items-center justify-between">
            <span>{t('የሰነዱ ምዕራፎች (14 Slides)', 'Document Chapters')}</span>
            <span className="font-mono text-[#C89B2B]">
              {activeIdx + 1}/{slides.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start gap-2.5 cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-emerald-50 border-l-4 border-l-emerald-700 text-[#0B1B3A]'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="font-mono text-[11px] font-black text-emerald-700 mt-0.5 shrink-0">
                  {s.num}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">
                    {lang === 'am' ? s.tagAm : s.tagEn}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {lang === 'am' ? s.titleAm : s.titleEn}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Animated Presentation Stage */}
        <div className="lg:col-span-9 space-y-3">
          {/* Slide Playback Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i - 1 + slides.length) % slides.length)}
                className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0B1B3A] inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft size={15} />
                {t('ቀዳሚ', 'Prev')}
              </button>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i + 1) % slides.length)}
                className="min-h-[36px] px-3 rounded-lg bg-[#0B1B3A] hover:bg-[#132954] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
              >
                {t('ቀጣይ', 'Next')}
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  autoPlay
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                }`}
              >
                {autoPlay ? <Pause size={14} /> : <Play size={14} />}
                <span>{autoPlay ? t('አቁም', 'Pause') : t('በራሱ አጫውት', 'Auto-Play')}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <Sparkles size={14} className="text-amber-600" />
              <span className="font-bold text-slate-600">{t('አኒሜሽን:', 'Transition:')}</span>
              {(['slide', 'zoom', 'fade'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAnimMode(m)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold uppercase cursor-pointer ${
                    animMode === m ? 'bg-[#0B1B3A] text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Animated Slide Canvas */}
          <div
            key={`${currentSlide.id}_${animMode}`}
            className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${themeClasses(
              currentSlide.theme
            )} text-white shadow-2xl p-5 sm:p-8 min-h-[520px] flex flex-col justify-between ${animClass}`}
          >
            {/* Animated Background Glow & Flag Ribbon */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-400/15 blur-3xl animate-pulse"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#C89B2B]/15 blur-3xl animate-pulse"
            />
            <div className="absolute top-0 left-0 right-0 h-1.5 flex">
              <div className="flex-1 bg-[#047857]" />
              <div className="flex-1 bg-[#f59e0b]" />
              <div className="flex-1 bg-[#dc2626]" />
            </div>

            {/* Slide Header: Flags + Circular Logos + Chapter Pill */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-4">
              <div className="flex items-center gap-2.5">
                {assets.eth_flag && (
                  <img
                    src={assets.eth_flag}
                    alt="Ethiopian Flag"
                    referrerPolicy="no-referrer"
                    className="w-11 h-7 rounded object-cover border border-white/30 shadow animate-flag-wave"
                  />
                )}
                {assets.police_logo && (
                  <div className="w-10 h-10 rounded-full border-2 border-[#C89B2B] bg-white overflow-hidden shrink-0">
                    <img
                      src={assets.police_logo}
                      alt="Police Logo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-full"
                    />
                  </div>
                )}
                {assets.health_logo && (
                  <div className="w-10 h-10 rounded-full border-2 border-emerald-400 bg-white overflow-hidden shrink-0">
                    <img
                      src={assets.health_logo}
                      alt="Health Logo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-full"
                    />
                  </div>
                )}
                <span className="px-3 py-1 rounded-lg bg-white/10 border border-[#C89B2B]/40 text-[#fef08a] text-xs font-extrabold">
                  {currentSlide.num} • {lang === 'am' ? currentSlide.tagAm : currentSlide.tagEn}
                </span>
              </div>

              {assets.bgr_flag && (
                <img
                  src={assets.bgr_flag}
                  alt="Benishangul-Gumuz Flag"
                  referrerPolicy="no-referrer"
                  className="w-11 h-7 rounded object-cover border border-white/30 shadow animate-flag-wave-reverse"
                />
              )}
            </div>

            {/* Slide Body */}
            <div className="relative z-10 my-4 space-y-4 flex-1">
              <div>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-snug">
                  {lang === 'am' ? currentSlide.titleAm : currentSlide.titleEn}
                </h3>
                {(currentSlide.subtitleAm || currentSlide.subtitleEn) && (
                  <p className="text-xs sm:text-sm font-semibold text-emerald-200 mt-1">
                    {lang === 'am' ? currentSlide.subtitleAm : currentSlide.subtitleEn}
                  </p>
                )}
              </div>

              {currentSlide.table ? (
                <div className="overflow-x-auto rounded-2xl border border-white/15 bg-slate-950/45 backdrop-blur-sm">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#C89B2B] text-[#0B1B3A]">
                        {(lang === 'am' ? currentSlide.table.headersAm : currentSlide.table.headersEn).map(
                          (h, i) => (
                            <th key={i} className="px-3.5 py-2.5 font-black">
                              {h}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {currentSlide.table.rows.map((r, rIdx) => (
                        <tr key={rIdx} className="hover:bg-white/5 transition-colors">
                          {(lang === 'am' ? r.am : r.en).map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`px-3.5 py-2.5 ${
                                cIdx === 0 ? 'font-bold text-[#fef08a]' : 'text-slate-100'
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 ${
                    currentSlide.image ? 'lg:grid-cols-12' : ''
                  } gap-5 items-center`}
                >
                  <div
                    className={`${
                      currentSlide.image ? 'lg:col-span-7' : ''
                    } space-y-2.5 bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-4 sm:p-5`}
                  >
                    {(lang === 'am' ? currentSlide.bulletsAm : currentSlide.bulletsEn).map(
                      (b, bIdx) => (
                        <div
                          key={bIdx}
                          style={{ animationDelay: `${bIdx * 90}ms` }}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-100 leading-relaxed animate-queue-item-enter"
                        >
                          <span className="w-5 h-5 rounded-full bg-[#C89B2B] text-[#0B1B3A] text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                            {bIdx + 1}
                          </span>
                          <span>{b}</span>
                        </div>
                      )
                    )}
                  </div>

                  {currentSlide.image && (
                    <div className="lg:col-span-5 space-y-2">
                      <div className="rounded-2xl overflow-hidden border-2 border-[#C89B2B]/70 shadow-xl bg-slate-950">
                        <img
                          src={currentSlide.image}
                          alt={currentSlide.titleEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-52 sm:h-60 object-cover"
                        />
                      </div>
                      {(currentSlide.imageCaptionAm || currentSlide.imageCaptionEn) && (
                        <p className="text-[11px] text-center font-bold text-[#fde68a]">
                          {lang === 'am'
                            ? currentSlide.imageCaptionAm
                            : currentSlide.imageCaptionEn}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(currentSlide.highlightAm || currentSlide.highlightEn) && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-950/70 border border-[#C89B2B]/50 text-center text-xs sm:text-sm font-black text-[#fef08a] flex items-center justify-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-300 shrink-0" />
                  <span>{lang === 'am' ? currentSlide.highlightAm : currentSlide.highlightEn}</span>
                </div>
              )}
            </div>

            {/* Slide Footer */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/15 text-[11px] text-slate-300">
              <span>
                {t(
                  'የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ኮሚሽን ቴክኖሎጂ ማስፋፊያ እና መረጃ ማዕከል (by D.I BY)',
                  'BG Police Commission Technology Expansion & Information Center (by D.I BY)'
                )}
              </span>
              <span className="font-mono font-bold text-[#C89B2B]">
                {currentSlide.num} / {slides.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Off-screen + Print-Ready Full 14-Slide Deck for Crisp Visual PDF & Print */}
      <div
        ref={pdfDeckRef}
        className="fixed -left-[99999px] top-0 print:static print:left-0 print:block space-y-0"
      >
        {slides.map((s) => (
          <div
            key={`pdf_${s.id}`}
            data-pdf-slide="1"
            className="print-doc-slide"
            style={{
              width: '1122px',
              height: '793px',
              padding: '32px 38px',
              boxSizing: 'border-box',
              background:
                s.theme === 'emerald'
                  ? 'linear-gradient(135deg, #042f2e 0%, #064e3b 55%, #0B1B3A 100%)'
                  : s.theme === 'indigo'
                  ? 'linear-gradient(135deg, #1e1b4b 0%, #0B1B3A 60%, #082f49 100%)'
                  : 'linear-gradient(135deg, #061529 0%, #0B1B3A 60%, #064e3b 100%)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              fontFamily: '"Noto Sans Ethiopic", "Plus Jakarta Sans", sans-serif',
              pageBreakAfter: 'always',
              breakAfter: 'page'
            }}
          >
            {/* Top Tri-Color Accent & Header */}
            <div>
              <div style={{ display: 'flex', height: '6px', marginBottom: '18px', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ flex: 1, backgroundColor: '#047857' }} />
                <div style={{ flex: 1, backgroundColor: '#f59e0b' }} />
                <div style={{ flex: 1, backgroundColor: '#dc2626' }} />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid rgba(255,255,255,0.2)',
                  paddingBottom: '14px',
                  marginBottom: '18px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {assets.eth_flag && (
                    <img
                      src={assets.eth_flag}
                      alt="ETH"
                      style={{ width: '48px', height: '30px', objectFit: 'cover', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.4)' }}
                    />
                  )}
                  {assets.police_logo && (
                    <img
                      src={assets.police_logo}
                      alt="Police"
                      style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '50%', border: '2px solid #C89B2B', backgroundColor: '#ffffff' }}
                    />
                  )}
                  {assets.health_logo && (
                    <img
                      src={assets.health_logo}
                      alt="Health"
                      style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '50%', border: '2px solid #34d399', backgroundColor: '#ffffff' }}
                    />
                  )}
                  <span
                    style={{
                      padding: '5px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(255,255,255,0.12)',
                      border: '1px solid #C89B2B',
                      color: '#fef08a',
                      fontSize: '13px',
                      fontWeight: 800
                    }}
                  >
                    {s.num} • {lang === 'am' ? s.tagAm : s.tagEn}
                  </span>
                </div>
                {assets.bgr_flag && (
                  <img
                    src={assets.bgr_flag}
                    alt="BGR"
                    style={{ width: '48px', height: '30px', objectFit: 'cover', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.4)' }}
                  />
                )}
              </div>

              <h2 style={{ fontSize: '26px', fontWeight: 900, margin: '0 0 6px 0', color: '#ffffff' }}>
                {lang === 'am' ? s.titleAm : s.titleEn}
              </h2>
              {(s.subtitleAm || s.subtitleEn) && (
                <p style={{ fontSize: '14px', fontWeight: 600, color: '#a7f3d0', margin: '0 0 18px 0' }}>
                  {lang === 'am' ? s.subtitleAm : s.subtitleEn}
                </p>
              )}

              {s.table ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', marginTop: '10px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#C89B2B', color: '#0B1B3A' }}>
                      {(lang === 'am' ? s.table.headersAm : s.table.headersEn).map((h, i) => (
                        <th key={i} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 900, border: '1px solid #475569' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.table.rows.map((r, rIdx) => (
                      <tr key={rIdx} style={{ backgroundColor: rIdx % 2 === 0 ? '#112240' : '#0b192f' }}>
                        {(lang === 'am' ? r.am : r.en).map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            style={{
                              padding: '9px 12px',
                              border: '1px solid #334155',
                              color: cIdx === 0 ? '#fef08a' : '#f1f5f9',
                              fontWeight: cIdx === 0 ? 700 : 400
                            }}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    gap: '22px',
                    alignItems: 'flex-start',
                    marginTop: '12px'
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      backgroundColor: 'rgba(255,255,255,0.09)',
                      border: '1px solid rgba(255,255,255,0.18)',
                      borderRadius: '16px',
                      padding: '18px 20px'
                    }}
                  >
                    {(lang === 'am' ? s.bulletsAm : s.bulletsEn).map((b, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          gap: '10px',
                          marginBottom: '12px',
                          fontSize: '13.5px',
                          lineHeight: 1.55,
                          color: '#f8fafc'
                        }}
                      >
                        <span
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '50%',
                            backgroundColor: '#C89B2B',
                            color: '#0B1B3A',
                            fontSize: '11px',
                            fontWeight: 900,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span>{b}</span>
                      </div>
                    ))}
                  </div>

                  {s.image && (
                    <div style={{ width: '400px', flexShrink: 0 }}>
                      <img
                        src={s.image}
                        alt={s.titleEn}
                        style={{
                          width: '400px',
                          height: '275px',
                          objectFit: 'cover',
                          borderRadius: '14px',
                          border: '2px solid #C89B2B'
                        }}
                      />
                      {(s.imageCaptionAm || s.imageCaptionEn) && (
                        <div style={{ textAlign: 'center', fontSize: '12px', fontWeight: 700, color: '#fde68a', marginTop: '8px' }}>
                          {lang === 'am' ? s.imageCaptionAm : s.imageCaptionEn}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div>
              {(s.highlightAm || s.highlightEn) && (
                <div
                  style={{
                    backgroundColor: '#064e3b',
                    border: '1px solid #f59e0b',
                    borderRadius: '10px',
                    padding: '9px 14px',
                    textAlign: 'center',
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#fef08a',
                    marginBottom: '10px'
                  }}
                >
                  {lang === 'am' ? s.highlightAm : s.highlightEn}
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid rgba(255,255,255,0.2)',
                  paddingTop: '10px',
                  fontSize: '11px',
                  color: '#cbd5e1'
                }}
              >
                <span>
                  የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ኮሚሽን ቴክኖሎጂ ማስፋፊያ እና መረጃ ማዕከል (by D.I BY)
                </span>
                <span style={{ color: '#C89B2B', fontWeight: 800 }}>
                  {s.num} / {slides.length}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
