/**
 * Allocates the most appropriate PHC / Block doctor based on a patient's
 * reported problem, clinical flags, and patient category.
 */
export function allocateDoctorForProblem(text = '', patientCategory = 'pregnant', parsedFlags = [], doctors = []) {
  if (!Array.isArray(doctors) || doctors.length === 0) return null

  const lower = String(text || '').toLowerCase()
  const flags = Array.isArray(parsedFlags) ? parsedFlags : []

  const findByCode = (code) => doctors.find((d) => d.specialty_code === code && d.available !== 0) || doctors.find((d) => d.specialty_code === code)

  // 1. Emergency / Critical Care (bleeding, low SpO2, unconscious, 108, severe chest/headache)
  if (
    /bleed|रक्तस्त्राव|खून|unconscious|बेशुद्ध|बेहोश|seizure|झटके|emergency|आपत्कालीन|आपातकालीन|108|१०८|spo2\s*[:=]?\s*(?:8\d|9[0-3])|oxygen.*(?:low|कम|कमी)/i.test(lower)
  ) {
    return findByCode('emergency') || doctors[0]
  }

  // 2. Cardiology / Hypertension (High BP)
  if (
    flags.includes('HIGH_BP') ||
    /रक्तदाब|रक्तचाप|blood\s*pressure|\bbp\b|hypertension|chest\s*pain|छातीत|सीने\s*में|dizzy|चक्कर/i.test(lower)
  ) {
    return findByCode('cardio') || doctors[0]
  }

  // 3. Pediatrics & Child Nutrition
  if (
    patientCategory === 'child' ||
    flags.includes('MALNUTRITION') ||
    /child|baby|infant|बालक|बाळ|शिशु|बच्च|malnutrition|कुपोषण|muac|मुआक|vaccine|लसीकरण|टीकाकरण|growth|विकास/i.test(lower)
  ) {
    return findByCode('pediatric') || doctors[0]
  }

  // 4. Infectious Disease & Fever
  if (
    flags.includes('FEVER') ||
    /fever|ताप|बुखार|malaria|मलेरिया|dengue|डेंग्यू|डेंगू|cough|खोकला|खांसी|diarrhea|जुलाब|दस्त|vomit|उलटी|उल्टी|ors|ओआरएस|infection|संक्रमण/i.test(lower)
  ) {
    return findByCode('fever') || doctors[0]
  }

  // 5. Obstetrics & Gynecology (Maternal / ANC / Underweight / Anemia)
  if (
    patientCategory === 'pregnant' ||
    flags.includes('UNDERWEIGHT') ||
    flags.includes('ANEMIA') ||
    flags.includes('TEEN_PREGNANCY') ||
    /pregnant|गरोदर|गर्भवती|anc|प्रसूती|प्रसव|maternal|माता|anemia|रक्तक्षय|एनीमिया|weight|वजन|hb|हिमोग्लोबिन|हीमोग्लोबिन|swelling|सूज|सूजन/i.test(lower)
  ) {
    return findByCode('maternal') || doctors[0]
  }

  return findByCode('cardio') || doctors[0]
}
