import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { formatPersonName, formatVillageName, formatDigits } from '@/lib/spatialI18n'

// Convert Devanagari numerals (०-९) to ASCII (0-9) for CDSS parsing
function normalizeDigits(str = '') {
  const devDigits = '०१२३४५६७८९'
  return str.replace(/[०-९]/g, (d) => String(devDigits.indexOf(d)))
}

// Instant rule-based CDSS vitals analyzer for queries containing numbers
function analyzeClinicalVitals(normalizedQuery) {
  const findingsMr = []
  const findingsEn = []
  let hasHighRisk = false

  // 1. Blood Pressure (e.g., 140/90, 150/95)
  const bpMatch = normalizedQuery.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})\b/)
  if (bpMatch) {
    const sys = parseInt(bpMatch[1], 10)
    const dia = parseInt(bpMatch[2], 10)
    if (sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160) {
      if (sys >= 140 || dia >= 90) {
        hasHighRisk = true
        findingsMr.push(`🔴 **उच्च रक्तदाब (High BP): ${sys}/${dia} mmHg** — सामान्य मर्यादा (<140/90) पेक्षा जास्त. गरोदर माता असल्यास प्री-एक्लाम्पसिया (Pre-eclampsia) धोका तपासा आणि त्वरित **PHC / डॉक्टरांकडे पाठवा**.`)
        findingsEn.push(`🔴 **High Blood Pressure: ${sys}/${dia} mmHg** — Above threshold (≥140/90). Check for pre-eclampsia in pregnant women and **refer to PHC immediately**.`)
      } else if (sys < 90 || dia < 60) {
        hasHighRisk = true
        findingsMr.push(`🟠 **कमी रक्तदाब (Low BP): ${sys}/${dia} mmHg** — चक्कर किंवा अशक्तपणा असल्यास ORS/द्रव द्या व डॉक्टरांचा सल्ला घ्या.`)
        findingsEn.push(`🟠 **Low Blood Pressure: ${sys}/${dia} mmHg** — Monitor for dizziness/shock, hydrate, and consult PHC MO.`)
      } else {
        findingsMr.push(`🟢 **सामान्य रक्तदाब: ${sys}/${dia} mmHg** — नियंत्रित श्रेणीत आहे.`)
        findingsEn.push(`🟢 **Normal Blood Pressure: ${sys}/${dia} mmHg** — Within normal range.`)
      }
    }
  }

  // 2. Hemoglobin (Hb)
  const hbMatch = normalizedQuery.match(/(?:hb|hemoglobin|हिमोग्लोबिन|एचबी)\s*[:=\-]?\s*(\d{1,2}(?:\.\d)?)/i)
  if (hbMatch) {
    const hb = parseFloat(hbMatch[1])
    if (hb < 7) {
      hasHighRisk = true
      findingsMr.push(`🔴 **तीव्र रक्तक्षय (Severe Anemia): Hb ${hb} g/dL** — (<7 g/dL). त्वरित **PHC / उपजिल्हा रुग्णालयात** रक्त तपासणी व उपचारासाठी पाठवा.`)
      findingsEn.push(`🔴 **Severe Anemia: Hb ${hb} g/dL** — (<7 g/dL). Immediate **PHC/FRU referral** required.`)
    } else if (hb < 11) {
      findingsMr.push(`🟠 **मध्यम रक्तक्षय (Anemia): Hb ${hb} g/dL** — IFA (लोह-फॉलिक ॲसिड) गोळ्या व पोषक आहार वाढवा.`)
      findingsEn.push(`🟠 **Anemia: Hb ${hb} g/dL** — Start/continue IFA supplementation and iron-rich diet.`)
    } else {
      findingsMr.push(`🟢 **सामान्य हिमोग्लोबिन: Hb ${hb} g/dL**`)
      findingsEn.push(`🟢 **Normal Hemoglobin: Hb ${hb} g/dL**`)
    }
  }

  // 3. Temperature (Fever)
  const tempMatch = normalizedQuery.match(/(?:temp|fever|ताप|तापमान)\s*[:=\-]?\s*(\d{2,3}(?:\.\d)?)/i)
  if (tempMatch) {
    const temp = parseFloat(tempMatch[1])
    if (temp >= 100) {
      hasHighRisk = true
      findingsMr.push(`🔴 **तीव्र ताप (Fever): ${temp}°F** — (≥100°F). मलेरिया/डेंग्यू रॅपिड टेस्ट (RDT) करा, पॅरासिटामॉल द्या व डॉक्टरांना कळवा.`)
      findingsEn.push(`🔴 **High Fever: ${temp}°F** — (≥100°F). Perform Malaria/Dengue screening, tepid sponging, and refer if persistent.`)
    } else if (temp >= 95) {
      findingsMr.push(`🟢 **सामान्य तापमान: ${temp}°F**`)
      findingsEn.push(`🟢 **Normal Temperature: ${temp}°F**`)
    }
  }

  // 4. Weight (Maternal)
  const wtMatch = normalizedQuery.match(/(?:weight|wt|वजन|किलो|kg)\s*[:=\-]?\s*(\d{2,3}(?:\.\d)?)/i)
  if (wtMatch) {
    const wt = parseFloat(wtMatch[1])
    if (wt > 20 && wt < 45) {
      hasHighRisk = true
      findingsMr.push(`🟠 **कमी वजन (Underweight): ${wt} kg** — गरोदर मातेचे वजन <45 kg असल्यास उच्च जोखीम गटात नोंद करा व पूरक पोषण आहार द्या.`)
      findingsEn.push(`🟠 **Underweight: ${wt} kg** — (<45 kg). Flag as high-risk maternal case and provide supplementary nutrition.`)
    } else if (wt >= 45 && wt <= 150) {
      findingsMr.push(`🟢 **वजन नोंद: ${wt} kg**`)
      findingsEn.push(`🟢 **Recorded Weight: ${wt} kg**`)
    }
  }

  // 5. SpO2
  const spo2Match = normalizedQuery.match(/(?:spo2|oxygen|ऑक्सिजन)\s*[:=\-]?\s*(\d{2,3})/i)
  if (spo2Match) {
    const spo2 = parseInt(spo2Match[1], 10)
    if (spo2 < 94) {
      hasHighRisk = true
      findingsMr.push(`🔴 **कमी ऑक्सिजन (Hypoxia): SpO₂ ${spo2}%** — (<94%). तातडीने **१०८ रुग्णवाहिका** बोलवून रुग्णालयात हलवा.`)
      findingsEn.push(`🔴 **Low Oxygen: SpO₂ ${spo2}%** — (<94%). Urgent hospital referral; call **108**.`)
    } else if (spo2 <= 100) {
      findingsMr.push(`🟢 **सामान्य ऑक्सिजन: SpO₂ ${spo2}%**`)
      findingsEn.push(`🟢 **Normal Oxygen: SpO₂ ${spo2}%**`)
    }
  }

  if (findingsMr.length === 0) return null

  return {
    mr: `**CDSS क्लिनिकल तपासणी निकाल:**\n${findingsMr.join('\n')}${hasHighRisk ? '\n\n**तातडीची मदत: १०२ (जननी एक्सप्रेस) / १०८ (रुग्णवाहिका)**' : ''}`,
    en: `**CDSS Clinical Assessment:**\n${findingsEn.join('\n')}${hasHighRisk ? '\n\n**Emergency: 102 (Janani Express) / 108 (Ambulance)**' : ''}`,
  }
}

// Comprehensive NHM / ASHA / CDSS Knowledge Base (Marathi + English + Romanized Marathi)
const KNOWLEDGE_BASE = [
  {
    id: 'bp',
    keywords: [
      'bp', 'blood pressure', 'hypertension', 'systolic', 'diastolic', 'preeclampsia', 'eclampsia',
      'रक्तदाब', 'बीपी', 'उच्च रक्तदाब', 'रक्तदाबा', 'चक्कर', 'डोकेदुखी', 'raktadab', 'high bp'
    ],
    answerMr: `**उच्च रक्तदाब (High BP) व प्री-एक्लाम्पसिया मार्गदर्शक:**
• **धोक्याची पातळी:** सिस्टोलिक ≥ **१४० mmHg** किंवा डायस्टोलिक ≥ **९० mmHg**.
• **गरोदर मातांमध्ये धोका:** BP ≥ १४०/९० सोबत पायांवर सूज, तीव्र डोकेदुखी किंवा अंधारी येत असल्यास **Pre-eclampsia** असू शकते.
• **तातडीची कार्यवाही:** रुग्णाला डाव्या कुशीवर झोपवा, मीठ कमी करण्याचा सल्ला द्या आणि त्वरित **PHC / १०८** द्वारे डॉक्टरांकडे पाठवा.`,
    answerEn: `**Blood Pressure (Hypertension) & Pre-eclampsia Protocol:**
• **Alert Threshold:** Systolic ≥ **140 mmHg** or Diastolic ≥ **90 mmHg**.
• **Maternal Risk:** High BP with leg edema, severe headache, or blurred vision indicates possible **Pre-eclampsia**.
• **Action:** Advise left-lateral rest, low-salt diet, and immediate referral to **PHC / 108**.`
  },
  {
    id: 'anemia',
    keywords: [
      'anemia', 'anaemia', 'hemoglobin', 'hb', 'iron', 'ifa', 'folic', 'calcium', 'pale', 'fatigue',
      'रक्तक्षय', 'अॅनिमिया', 'अनिमिया', 'हिमोग्लोबिन', 'एचबी', 'लोह', 'आयर्न', 'फॉलिक', 'गोळ्या', 'कॅल्शियम', 'रक्त'
    ],
    answerMr: `**रक्तक्षय (Anemia) व लोह-फॉलिक ॲसिड (IFA) उपचार:**
• **सामान्य Hb:** ≥ ११ g/dL | **मध्यम रक्तक्षय:** ७ ते १०.९ g/dL | **तीव्र रक्तक्षय:** < ७ g/dL (तातडीने PHC रेफरल).
• **गोळ्या:** गरोदर मातेला दररोज **१ IFA गोळी** (किमान १८० गोळ्या) व **२ कॅल्शियम गोळ्या** (लिंबूपाणी/व्हिटॅमिन-सी सोबत; दूध/चहासोबत नको).
• **आहार:** पालक, मेथी, गूळ-शेंगदाणे, खजूर, डाळिंब व हिरव्या पालेभाज्या.`,
    answerEn: `**Anemia & IFA Supplementation Guidelines:**
• **Thresholds:** Normal ≥ 11 g/dL | Moderate: 7–10.9 g/dL | Severe: < 7 g/dL (Urgent FRU referral).
• **Dosage:** 1 IFA tablet daily (min 180) + Calcium (min 360). Take IFA with Vitamin C/lemon water, never with milk/tea.
• **Diet:** Spinach, fenugreek, jaggery-peanuts, dates, and pulses.`
  },
  {
    id: 'anc',
    keywords: [
      'anc', 'pregnancy', 'pregnant', 'trimester', 'maternal', 'delivery', 'antenatal', 'pcts', 'rch',
      'गरोदर', 'गर्भवती', 'प्रसूती', 'माता', 'तपासणी', 'garodar', 'prasuti', 'mata', 'sonography', 'usg'
    ],
    answerMr: `**गरोदर मातांची काळजी व तपासणी (ANC मार्गदर्शक):**
1. **नोंदणी:** पहिल्या १२ आठवड्यांत (३ महिन्यांत) PCTS / RCH पोर्टलवर नोंदणी बंधनकारक.
2. **किमान ४ ANC तपासण्या:** १२ आठवड्यांत (वजन, BP, रक्त/लघवी), १४–२६ आठवडे (USG, Td-1), २८–३४ आठवडे (Td-2, Hb), ३६+ आठवडे.
3. **धोक्याची लक्षणे:** रक्तस्त्राव, तीव्र डोकेदुखी, पायांवर सूज, बाळाची हालचाल कमी होणे — त्वरित **१०२ जननी एक्सप्रेस** ने PHC ला पाठवा.`,
    answerEn: `**Antenatal Care (ANC) Guidelines:**
1. **Registration:** Mandatory within first 12 weeks on PCTS/RCH.
2. **Minimum 4 ANC Visits:** <12 wks (Weight, BP, Hb), 14–26 wks (USG, Td-1), 28–34 wks (Td-2, Hb), 36+ wks.
3. **Danger Signs:** Bleeding, severe headache, edema, reduced fetal movement — call **102 Janani Express** immediately.`
  },
  {
    id: 'pnc',
    keywords: [
      'pnc', 'postnatal', 'newborn', 'infant', 'breastfeeding', 'kmc', 'kangaroo', 'hbnc', 'नवजात', 'बाळ', 'स्तनपान', 'प्रसूतीनंतर', 'बाळंतपण'
    ],
    answerMr: `**प्रसूतीनंतरची काळजी (PNC / HBNC गृहभेटी):**
• **७ गृहभेटी (HBNC):** दिवस १, ३, ७, १४, २१, २८ आणि ४२ (संस्थात्मक प्रसूतीनंतर ३ऱ्या दिवसापासून).
• **नवजात काळजी:** जन्मानंतर १ तासाच्या आत **स्तनपान** सुरू करा (पहिल्या ६ महिन्यांत फक्त आईचे दूध).
• **कमी वजनाचे बाळ (<२.५ kg):** **कांगारू मदर केअर (KMC)** द्या व तापमान ३६.५–३७.५°C राखा.`,
    answerEn: `**Postnatal & Newborn Care (HBNC Schedule):**
• **7 Home Visits:** Days 1, 3, 7, 14, 21, 28, and 42.
• **Breastfeeding:** Initiate within 1 hour of birth; exclusive breastfeeding for 6 months.
• **Low Birth Weight (<2.5 kg):** Provide Kangaroo Mother Care (KMC) and watch for hypothermia or poor feeding.`
  },
  {
    id: 'immunization',
    keywords: [
      'vaccine', 'vaccination', 'immunization', 'bcg', 'polio', 'opv', 'pentavalent', 'measles', 'mr', 'dpt', 'rotavirus', 'pcv', 'mcp',
      'लसीकरण', 'लस', 'गोवर', 'पोलिओ', 'टिका', 'lasikaran', 'las'
    ],
    answerMr: `**बाल लसीकरण वेळापत्रक (National Immunization Schedule):**
• **जन्माच्या वेळी:** BCG, OPV-0, Hepatitis-B (२४ तासांत).
• **६, १०, १४ आठवडे:** Pentavalent (1,2,3), OPV (1,2,3), Rotavirus (1,2,3), fIPV (6 व 14), PCV (6 व 14).
• **९ ते १२ महिने:** MR-1, PCV बूस्टर, JE-1, व्हिटॅमिन 'ए'.
• **१६–२४ महिने:** DPT बूस्टर-1, MR-2, OPV बूस्टर. | **५–६ वर्षे:** DPT बूस्टर-2.`,
    answerEn: `**Child Immunization Schedule:**
• **At Birth:** BCG, OPV-0, Hepatitis-B.
• **6, 10, 14 Weeks:** Pentavalent 1-3, OPV 1-3, Rotavirus 1-3, fIPV (6 & 14 wks), PCV (6 & 14 wks).
• **9–12 Months:** MR-1, PCV Booster, JE-1, Vitamin A.
• **16–24 Months:** DPT Booster-1, MR-2, OPV Booster. | **5–6 Years:** DPT Booster-2.`
  },
  {
    id: 'malnutrition',
    keywords: [
      'sam', 'mam', 'muac', 'malnutrition', 'nutrition', 'underweight', 'stunting', 'wasting', 'nrc', 'vcdc', 'thr', 'anganwadi',
      'कुपोषण', 'कुपोषित', 'वजन', 'सॅम', 'मॅम', 'मुआक', 'पोषण', 'अंगणवाडी', 'kuposhan'
    ],
    answerMr: `**बाल कुपोषण तपासणी व वर्गवारी (SAM / MAM):**
• **MAM (पिवळा पट्टा):** MUAC **११.५ ते १२.५ सेमी** (-2SD ते -3SD) → अंगणवाडीतून अतिरिक्त पोषण आहार (THR) व दर १५ दिवसांनी वजन.
• **SAM (लाल पट्टा):** MUAC **< ११.५ सेमी** किंवा दोन्ही पायांवर सूज → त्वरित **VCDC / पोषण पुनर्वसन केंद्र (NRC)** येथे दाखल करा.`,
    answerEn: `**Child Malnutrition (SAM / MAM):**
• **MAM (Yellow):** MUAC **11.5–12.5 cm** → Provide Take-Home Ration (THR) & fortnightly weight check.
• **SAM (Red):** MUAC **< 11.5 cm** or bilateral edema → Immediate referral to **NRC / VCDC**.`
  },
  {
    id: 'fever',
    keywords: [
      'fever', 'malaria', 'dengue', 'typhoid', 'chills', 'paracetamol', 'rdt', 'temperature', 'infection',
      'ताप', 'थंडी', 'मलेरिया', 'डेंग्यू', 'टायफॉइड', 'औषध', 'tap'
    ],
    answerMr: `**ताप व मलेरिया / डेंग्यू तपासणी (Fever Protocol):**
• **लक्षणे:** तापमान ≥ **१००°F**, थंडी वाजून ताप येणे, अंगदुखी.
• **कार्यवाही:** मलेरियासाठी **RDT किट** ने रक्त तपासणी करा, थंड पाण्याच्या पट्ट्या ठेवा, भरपूर पाणी प्यायला सांगा.
• **धोक्याची लक्षणे:** तीव्र पोटदुखी, उलट्या, अंगावर पुरळ किंवा गुंगी — त्वरित PHC ला पाठवा.`,
    answerEn: `**Fever, Malaria & Dengue Protocol:**
• **Threshold:** Temperature ≥ **100°F** with chills or body ache.
• **Action:** Perform **Malaria RDT**, advise hydration and tepid sponging.
• **Danger Signs:** Persistent vomiting, rash, severe abdominal pain, or drowsiness — refer to PHC.`
  },
  {
    id: 'diarrhea',
    keywords: [
      'diarrhea', 'diarrhoea', 'loose motion', 'ors', 'zinc', 'dehydration', 'vomiting',
      'जुलाब', 'अतिसार', 'उलटी', 'उलट्या', 'ओआरएस', 'झिंक', 'पाणी', 'julab'
    ],
    answerMr: `**जुलाब व निर्जलीकरण उपचार (ORS + Zinc):**
• **ORS द्रावण:** १ लिटर स्वच्छ पाण्यात १ पूर्ण ORS पॅकेट मिसळा आणि प्रत्येक जुलाबानंतर पाजा (२४ तासांत वापरा).
• **झिंक (Zinc) गोळ्या:** सलग **१४ दिवस** (२–६ महिने: अर्धी गोळी १० mg; ६ महिने–५ वर्षे: १ पूर्ण गोळी २० mg).
• **धोका:** डोळे खोल जाणे, लघवी बंद होणे, सुस्ती — त्वरित रुग्णालयात न्या.`,
    answerEn: `**Diarrhea Management (ORS + Zinc):**
• **ORS:** Mix 1 packet in 1L clean water; give after every loose stool (use within 24 hrs).
• **Zinc:** Give for **14 days** (2–6 mos: 10 mg/day; 6 mos–5 yrs: 20 mg/day).
• **Danger Signs:** Sunken eyes, lethargy, inability to drink — refer urgently.`
  },
  {
    id: 'tb',
    keywords: [
      'tb', 'tuberculosis', 'cough', 'sputum', 'dots', 'nikshay',
      'क्षयरोग', 'टीबी', 'खोकला', 'थुंकी', 'कफ', 'निक्षय'
    ],
    answerMr: `**क्षयरोग (TB) तपासणी व डॉट्स (DOTS):**
• **संशयित लक्षणे:** २ आठवड्यांपेक्षा जास्त खोकला, संध्याकाळी हलका ताप, वजन कमी होणे, रात्री घाम येणे.
• **तपासणी:** जवळच्या **DMC / PHC** मध्ये थुंकी तपासणी व Nikshay पोर्टल नोंदणी.
• **उपचार:** डॉट्स (DOTS) औषधे मोफत व नियमित (न चुकता) पूर्ण करणे आवश्यक.`,
    answerEn: `**Tuberculosis (TB) Screening & DOTS:**
• **Symptoms:** Cough >2 weeks, evening fever, weight loss, night sweats.
• **Action:** Refer for sputum microscopy/CBNAAT at PHC and register on **Nikshay**.`
  },
  {
    id: 'diabetes',
    keywords: [
      'diabetes', 'sugar', 'glucose', 'insulin', 'ncd', 'bp sugar',
      'मधुमेह', 'शुगर', 'साखर', 'डायबिटीज'
    ],
    answerMr: `**मधुमेह व असंसर्गजन्य रोग (NCD Screening):**
• **लक्षणे:** वारंवार लघवी होणे, जास्त तहान लागणे, वजन घटणे, जखम लवकर न भरणे.
• **तपासणी:** ३० वर्षांवरील सर्व नागरिकांची CBAC फॉर्मद्वारे उपकेंद्रात रक्तातील साखर (RBS) तपासणी करा. (RBS ≥ १४० mg/dL असल्यास PHC सल्ला).`,
    answerEn: `**Diabetes & NCD Screening (30+ Years):**
• **Symptoms:** Frequent urination, excess thirst, slow-healing wounds.
• **Action:** Fill CBAC form and test Random Blood Sugar (RBS ≥ 140 mg/dL → refer to PHC).`
  },
  {
    id: 'emergency',
    keywords: [
      'emergency', 'ambulance', 'helpline', 'number', 'phone', 'call', '108', '102', '104', 'hospital',
      'आणीबाणी', 'तातडी', 'रुग्णवाहिका', 'हेल्पलाइन', 'नंबर', 'फोन', 'मदत', 'अँब्युलन्स'
    ],
    answerMr: `**महत्त्वाचे आपत्कालीन दूरध्वनी क्रमांक (Maharashtra Helplines):**
• **१०८** — मोफत शासकीय रुग्णवाहिका (Emergency Ambulance)
• **१०२** — जननी एक्सप्रेस (गरोदर माता व नवजात बाळांसाठी)
• **१०४** — आरोग्य सल्ला व समुपदेशन (Health Helpline)
• **१०९८** — चाईल्ड लाईन | **११२** — पोलीस/आपत्कालीन | **१८१** — महिला मदत`,
    answerEn: `**Maharashtra Emergency Helplines:**
• **108** — Free Emergency Ambulance
• **102** — Janani Express (Maternal & Newborn Transport)
• **104** — Health Advice Helpline
• **1098** — Childline | **112** — Emergency | **181** — Women Helpline`
  },
  {
    id: 'offline_sync',
    keywords: [
      'offline', 'sync', 'internet', 'network', 'pwa', 'queue', 'visit', 'form', 'report', 'survey', 'dashboard',
      'ऑफलाइन', 'सिंक', 'इंटरनेट', 'नेटवर्क', 'भेट', 'अहवाल', 'नोंद', 'डॅशबोर्ड', 'सर्व्हे'
    ],
    answerMr: `**ऑफलाइन भेट नोंदणी व डेटा सिंक (Offline-First PWA):**
1. इंटरनेट नसतानाही **"भेट नोंद करा"** फॉर्मद्वारे मराठीत किंवा आवाजाने (Voice) माहिती भरता येते.
2. सर्व नोंदी फोनमध्ये सुरक्षित साठवल्या जातात व इंटरनेट सुरू होताच आपोआप PHC सर्व्हरवर सिंक होतात.
3. मुख्य डॅशबोर्डवरील **Offline Sync** कार्डमधूनही तुम्ही थेट सिंक सुरू करू शकता.`,
    answerEn: `**Offline Visits & Auto-Sync (PWA):**
1. Record patient visits even without internet using voice or Marathi text.
2. Data is queued securely on-device and auto-syncs when connectivity returns, or use the **Offline Sync** card on the dashboard.`
  },
  {
    id: 'login_otp',
    keywords: [
      'otp', 'login', 'password', 'signin', 'sms', 'textbee', 'code', 'account', 'asha', 'supervisor',
      'ओटीपी', 'लॉगिन', 'पासवर्ड', 'प्रवेश', 'खाते', 'आशा', 'पर्यवेक्षक'
    ],
    answerMr: `**लॉगिन व OTP मदत:**
• **आशा सेविका (सुनिता पवार):** \`9876543210\`
• **पर्यवेक्षक (देसाई):** \`9432109876\`
• **चाचणी OTP:** लोकल डेव्ह मोडमध्ये **123456** वापरू शकता किंवा **"१-टॅप डेमो लॉगिन"** दाबा.`,
    answerEn: `**Login & OTP Help:**
• **ASHA Worker (Sunita Pawar):** \`9876543210\`
• **Supervisor (Desai):** \`9432109876\`
• **Dev OTP:** Use **123456** in local mode or click **One-Tap Demo Login**.`
  }
]

function detectLanguage(text, requestedLang) {
  const hasDevanagari = /[\u0900-\u097F]/.test(text)
  if (hasDevanagari) {
    if (requestedLang === 'hi' || /(?:मेरा|शेड्यूल|रिपोर्ट|रक्तचाप|बुखार|बताएं|बताओ|है|हैं|क्या|मेरी)/.test(text)) {
      return 'hi'
    }
    return 'mr'
  }
  const romanMarathiHints = ['garodar', 'raktadab', 'lasikaran', 'kuposhan', 'julab', 'prasuti', 'kasa', 'kay', 'sanga', 'madat']
  if (romanMarathiHints.some((h) => text.includes(h))) return 'mr'
  if (requestedLang === 'en') return 'en'
  if (/^(what|how|when|why|who|where|is|can|tell|give|list|check|show|my)\b/i.test(text.trim())) return 'en'
  return requestedLang || 'mr'
}

function buildLiveScheduleReply(db, workerId, lang) {
  const today = new Date().toISOString().split('T')[0]
  const pending = db.prepare(`
    SELECT f.*, p.name as patient_name, p.village
    FROM followups f
    LEFT JOIN patients p ON f.patient_id = p.id
    WHERE f.worker_id = ? AND f.status = 'pending'
    ORDER BY f.due_date ASC
  `).all(workerId)

  const rejected = db.prepare(`
    SELECT f.*, p.name as patient_name
    FROM followups f
    LEFT JOIN patients p ON f.patient_id = p.id
    WHERE f.worker_id = ? AND f.status = 'completed' AND f.report_status = 'rejected'
  `).all(workerId)

  const overdue = pending.filter((f) => f.due_date < today)
  const dueToday = pending.filter((f) => f.due_date === today)
  const upcoming = pending.filter((f) => f.due_date > today)

  const fmtList = (list) =>
    list.slice(0, 4).map((f) => `  • ${formatPersonName(f.patient_name, lang)} (${formatVillageName(f.village, lang)}) — ${formatDigits(f.due_date, lang)}`).join('\n')

  if (lang === 'en') {
    return [
      `📅 **Your Live Schedule & Pending Work:**`,
      `• **Overdue Follow-ups (${overdue.length}):**${overdue.length ? '\n' + fmtList(overdue) : ' None ✓'}`,
      `• **Due Today (${dueToday.length}):**${dueToday.length ? '\n' + fmtList(dueToday) : ' None'}`,
      `• **Upcoming (${upcoming.length}):**${upcoming.length ? '\n' + fmtList(upcoming) : ' None'}`,
      rejected.length ? `• **Returned by Admin (${rejected.length}):** ${rejected.map((r) => formatPersonName(r.patient_name, 'en')).join(', ')} (needs edit & resubmit)` : '',
    ].filter(Boolean).join('\n')
  }

  if (lang === 'hi') {
    return [
      `📅 **आपका लाइव शेड्यूल व लंबित कार्य:**`,
      `• **पिछले बकाया फ़ॉलो-अप (${formatDigits(overdue.length, 'hi')}):**${overdue.length ? '\n' + fmtList(overdue) : ' कोई नहीं ✓'}`,
      `• **आज के फ़ॉलो-अप (${formatDigits(dueToday.length, 'hi')}):**${dueToday.length ? '\n' + fmtList(dueToday) : ' कोई नहीं'}`,
      `• **आगामी फ़ॉलो-अप (${formatDigits(upcoming.length, 'hi')}):**${upcoming.length ? '\n' + fmtList(upcoming) : ' कोई नहीं'}`,
      rejected.length ? `• **प्रशासक द्वारा लौटाई गई रिपोर्ट (${formatDigits(rejected.length, 'hi')}):** ${rejected.map((r) => formatPersonName(r.patient_name, 'hi')).join(', ')}` : '',
    ].filter(Boolean).join('\n')
  }

  return [
    `📅 **तुमचे थेट वेळापत्रक व प्रलंबित काम:**`,
    `• **मागील थकीत फॉलो-अप (${formatDigits(overdue.length, 'mr')}):**${overdue.length ? '\n' + fmtList(overdue) : ' काहीही नाही ✓'}`,
    `• **आजचे फॉलो-अप (${formatDigits(dueToday.length, 'mr')}):**${dueToday.length ? '\n' + fmtList(dueToday) : ' काहीही नाही'}`,
    `• **पुढील फॉलो-अप (${formatDigits(upcoming.length, 'mr')}):**${upcoming.length ? '\n' + fmtList(upcoming) : ' काहीही नाही'}`,
    rejected.length ? `• **प्रशासकाने परत पाठवलेले अहवाल (${formatDigits(rejected.length, 'mr')}):** ${rejected.map((r) => formatPersonName(r.patient_name, 'mr')).join(', ')}` : '',
  ].filter(Boolean).join('\n')
}

function buildLiveReportReply(db, workerId, lang) {
  const patients = db.prepare('SELECT id, name, risk_level FROM patients WHERE worker_id = ?').all(workerId)
  const visits = db.prepare('SELECT id, visit_date FROM visits WHERE worker_id = ?').all(workerId)
  const pendingFu = db.prepare("SELECT COUNT(*) as c FROM followups WHERE worker_id = ? AND status = 'pending'").get(workerId).c
  const pendingAdmin = db.prepare("SELECT COUNT(*) as c FROM followups WHERE worker_id = ? AND status = 'completed' AND report_status = 'pending_admin' AND doctor_report IS NOT NULL").get(workerId).c
  const admitted = db.prepare("SELECT COUNT(*) as c FROM followups WHERE worker_id = ? AND status = 'completed' AND report_status = 'admitted'").get(workerId).c
  const rejected = db.prepare("SELECT COUNT(*) as c FROM followups WHERE worker_id = ? AND status = 'completed' AND report_status = 'rejected'").get(workerId).c

  const highRisk = patients.filter((p) => p.risk_level === 'high')
  const highNames = highRisk.slice(0, 4).map((p) => formatPersonName(p.name, lang)).join(', ')

  if (lang === 'en') {
    return [
      `📊 **Your Live Clinical & Work Report:**`,
      `• **Total Patients:** ${patients.length} (**High Risk:** ${highRisk.length}${highNames ? ` — ${highNames}` : ''})`,
      `• **Total Visits Recorded:** ${visits.length}`,
      `• **Pending Follow-ups:** ${pendingFu}`,
      `• **Doctor Reports:** ${admitted} Admitted · ${pendingAdmin} Pending Admin · ${rejected} Returned for Changes`,
    ].join('\n')
  }

  if (lang === 'hi') {
    return [
      `📊 **आपकी लाइव क्लिनिकल व कार्य रिपोर्ट:**`,
      `• **कुल रोगी:** ${formatDigits(patients.length, 'hi')} (**उच्च जोखिम:** ${formatDigits(highRisk.length, 'hi')}${highNames ? ` — ${highNames}` : ''})`,
      `• **कुल दर्ज भेंट:** ${formatDigits(visits.length, 'hi')}`,
      `• **लंबित फ़ॉलो-अप:** ${formatDigits(pendingFu, 'hi')}`,
      `• **डॉक्टर रिपोर्ट:** ${formatDigits(admitted, 'hi')} स्वीकृत · ${formatDigits(pendingAdmin, 'hi')} प्रशासक के पास लंबित · ${formatDigits(rejected, 'hi')} सुधार हेतु वापस`,
    ].join('\n')
  }

  return [
    `📊 **तुमचा थेट क्लिनिकल व कामाचा अहवाल:**`,
    `• **एकूण रुग्ण:** ${formatDigits(patients.length, 'mr')} (**उच्च जोखीम:** ${formatDigits(highRisk.length, 'mr')}${highNames ? ` — ${highNames}` : ''})`,
    `• **एकूण नोंदवलेल्या भेटी:** ${formatDigits(visits.length, 'mr')}`,
    `• **प्रलंबित फॉलो-अप:** ${formatDigits(pendingFu, 'mr')}`,
    `• **डॉक्टर अहवाल:** ${formatDigits(admitted, 'mr')} मान्य · ${formatDigits(pendingAdmin, 'mr')} प्रशासक मान्यता बाकी · ${formatDigits(rejected, 'mr')} सुधारणेसाठी परत`,
  ].join('\n')
}

export async function POST(request) {
  try {
    const body = await request.json()
    const rawQuery = (body.query || body.message || '').trim()
    const requestedLang = body.lang || 'mr'

    if (!rawQuery) {
      const msg = requestedLang === 'en'
        ? 'Please type your clinical or ASHA workflow question above!'
        : 'कृपया आपली शंका किंवा रुग्णाची लक्षणे (उदा. रक्तदाब १५०/९५, गरोदर माता) वर लिहा!'
      return NextResponse.json({ answer: msg, reply: msg })
    }

    const normalized = normalizeDigits(rawQuery.toLowerCase())
    const effectiveLang = detectLanguage(normalized, requestedLang)

    // 0. Instant greeting check
    if (/^(hi|hello|hey|namaste|namaskar|नमस्कार|हॅलो|हाय|मदत|help)[\s!?.]*$/i.test(normalized)) {
      const greet = effectiveLang === 'en'
        ? 'Hello! I am **Seva Health AI (Arogya Mitra)**. Ask me about **BP (e.g. 150/95)**, **ANC**, **Vaccination**, **Anemia/Hb**, **SAM/MAM**, **Fever**, **ORS/Zinc**, or **108/102**!'
        : 'नमस्कार! मी **आरोग्य मित्र (Seva AI)** आहे. तुम्ही **रक्तदाब (उदा. १५०/९५)**, **गरोदर माता (ANC)**, **लसीकरण**, **कुपोषण (SAM/MAM)**, **रक्तक्षय (Hb)**, **ताप/जुलाब**, किंवा **१०८/१०२** बद्दल विचारू शकता!'
      return NextResponse.json({ answer: greet, reply: greet, source: 'Seva AI Greeting' })
    }

    // 0.5 Smart Live Schedule & Report Intents (reads SQLite DB directly)
    const workerId = body.workerId || request.headers.get('x-worker-id') || '1'
    if (/(?:schedule|वेळापत्रक|शेड्यूल|pending|प्रलंबित|लंबित|आजचे काम|आज का काम|timetable|agenda|upcoming|due\s*follow)/i.test(normalized)) {
      const db = getDb()
      const ans = buildLiveScheduleReply(db, workerId, effectiveLang)
      return NextResponse.json({ answer: ans, reply: ans, source: 'Seva Live Schedule' })
    }
    if (/(?:\breport\b|अहवाल|रिपोर्ट|summary|सारांश|progress|प्रगती|प्रगति|stats|आकडेवारी|आंकड़े)/i.test(normalized)) {
      const db = getDb()
      const ans = buildLiveReportReply(db, workerId, effectiveLang)
      return NextResponse.json({ answer: ans, reply: ans, source: 'Seva Live Report' })
    }

    // 1. Optional Gemini API if key configured
    const geminiKey = process.env.GEMINI_API_KEY?.trim()
    if (geminiKey) {
      try {
        const sysPrompt = `You are "आरोग्य मित्र / Seva Health AI", a frontline clinical assistant for Maharashtra NHM ASHA workers and supervisors.
Reply concisely in ${effectiveLang === 'mr' ? 'Marathi' : 'English'} with bullet points and NHM thresholds (BP >= 140/90, Hb < 11 / <7, Temp >= 100F, Weight < 45kg, MUAC < 11.5cm). Mention 102/108 for emergencies.`

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: sysPrompt }, { text: `Question: ${rawQuery}` }] }]
            })
          }
        )
        const geminiData = await geminiRes.json()
        const genText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text
        if (genText) {
          return NextResponse.json({ answer: genText, reply: genText, source: 'Gemini AI' })
        }
      } catch (err) {
        console.warn('Gemini fallback to local CDSS:', err)
      }
    }

    // 2. CDSS Numeric Vitals Check (e.g. "BP 150/95", "रक्तदाब १४०/९० वजन ४२")
    const vitalsAnalysis = analyzeClinicalVitals(normalized)
    if (vitalsAnalysis) {
      let ans = effectiveLang === 'en' ? vitalsAnalysis.en : vitalsAnalysis.mr
      if (effectiveLang === 'hi') {
        ans = ans
          .replace(/उच्च रक्तदाब/g, 'उच्च रक्तचाप')
          .replace(/कमी रक्तदाब/g, 'निम्न रक्तचाप')
          .replace(/सामान्य रक्तदाब/g, 'सामान्य रक्तचाप')
          .replace(/गरोदर माता असल्यास/g, 'गर्भवती महिला होने पर')
          .replace(/तपासा आणि त्वरित/g, 'जांचें और तुरंत')
          .replace(/डॉक्टरांकडे पाठवा/g, 'डॉक्टर के पास भेजें')
          .replace(/असल्यास/g, 'होने पर')
          .replace(/सल्ला घ्या/g, 'सलाह लें')
          .replace(/आहे/g, 'है')
          .replace(/तीव्र रक्तक्षय/g, 'गंभीर एनीमिया')
          .replace(/मध्यम रक्तक्षय/g, 'मध्यम एनीमिया')
          .replace(/गोळ्या व पोषक आहार वाढवा/g, 'गोलियां व पोषक आहार बढ़ाएं')
          .replace(/तीव्र ताप/g, 'तेज बुखार')
          .replace(/करा, पॅरासिटामॉल द्या व डॉक्टरांना कळवा/g, 'करें, पैरासिटामॉल दें और डॉक्टर को सूचित करें')
      }
      return NextResponse.json({ answer: ans, reply: ans, source: 'Seva Health CDSS Engine' })
    }

    // 3. Weighted Keyword + Token + Stem Matching
    const tokens = normalized.split(/[\s,.;:!?/\\()\[\]{}"']+/).filter(Boolean)
    let bestMatch = null
    let maxScore = 0

    for (const item of KNOWLEDGE_BASE) {
      let score = 0
      for (const kw of item.keywords) {
        if (normalized.includes(kw)) {
          // Longer exact phrases and exact token matches score higher
          const isExactToken = tokens.includes(kw)
          score += isExactToken ? 5 : kw.length >= 4 ? 3 : 2
        }
      }
      if (score > maxScore) {
        maxScore = score
        bestMatch = item
      }
    }

    if (bestMatch && maxScore > 0) {
      const ans = effectiveLang === 'en' ? bestMatch.answerEn : bestMatch.answerMr
      return NextResponse.json({
        answer: ans,
        reply: ans,
        source: 'Seva Health Verified CDSS'
      })
    }

    // 4. Helpful Fallback with Examples
    const fallbackMr = `मला या प्रश्नाचे अचूक उत्तर सापडले नाही, पण मी खालील विषयांवर मदत करू शकतो:
• **रक्तदाब / लक्षणे तपासा:** उदा. \`रक्तदाब १५०/९५\` किंवा \`Hb 8.5 वजन ४२\`
• **गरोदर माता (ANC)** व **प्रसूतीनंतर (HBNC)**
• **बाल लसीकरण**, **कुपोषण (SAM/MAM)**, **जुलाब (ORS + Zinc)**
• **ताप / मलेरिया**, **क्षयरोग (TB)**, **मधुमेह (NCD)**
• **आपत्कालीन क्रमांक (१०८ / १०२)** किंवा **ऑफलाइन सिंक**`

    const fallbackEn = `I didn't recognize that exact query, but you can ask me about:
• **Instant Vitals Check:** e.g. \`BP 150/95\` or \`Hb 8.5 weight 42\`
• **Maternal Care (ANC / HBNC)** & **Anemia (IFA)**
• **Child Vaccination**, **Malnutrition (SAM/MAM)**, **Diarrhea (ORS/Zinc)**
• **Fever / Malaria**, **TB (DOTS)**, **Diabetes**, **108/102 Emergency**`

    const fallbackHi = `मुझे इस प्रश्न का सटीक उत्तर नहीं मिला, लेकिन मैं इन विषयों में मदद कर सकता हूँ:
• **रक्तचाप / लक्षण जांचें:** उदा. \`रक्तचाप १५०/९५\` या \`Hb 8.5 वजन ४२\`
• **गर्भवती माता (ANC)** व **प्रसवोत्तर देखभाल (HBNC)**
• **बाल टीकाकरण**, **कुपोषण (SAM/MAM)**, **दस्त (ORS + Zinc)**
• **बुखार / मलेरिया**, **टीबी (DOTS)**, **मधुमेह (NCD)**
• **आपातकालीन नंबर (१०८ / १०२)** या **ऑफ़लाइन सिंक**`

    const ans = effectiveLang === 'en' ? fallbackEn : effectiveLang === 'hi' ? fallbackHi : fallbackMr
    return NextResponse.json({ answer: ans, reply: ans, source: 'Seva AI Assistant' })
  } catch (error) {
    console.error('Doubt bot API error:', error)
    return NextResponse.json(
      { error: 'उत्तर मिळवण्यात त्रुटी आली. कृपया पुन्हा प्रयत्न करा.' },
      { status: 500 }
    )
  }
}
