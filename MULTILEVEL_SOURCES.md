# Multilevel Speaking — Rasmiy manbalar va joriy etilgan format

Bu hujjat ilovaning CEFR/Multilevel sahifasi qaysi rasmiy manbalarga asoslanganini qayd etadi.

## 1. Imtihon formati (rasmiy manba: UZBMB)

Manba: **uzbmb.uz/upload/file/pdf/phone/Speaking_format.pdf** — "Ko'p darajali test sinovi gapirish ko'nikmasi yangi formati" (2024-yil 2-yarim yillikdan joriy etilgan format).

| Qism | Daraja | Savollar | Fokus | Vaqt | Tayyorgarlik |
|---|---|---|---|---|---|
| 1.1 | A1-A2 | 3 | Shaxsiy ma'lumotlar almashish (uy, oila, do'stlar, qiziqishlar) | 30 soniya/savol | Yo'q |
| 1.2 | B1 | 3 | 2 ta rasm asosida: tasvirlash, fikr ifodalash va asoslash | 4-savol 45s; 5-6-savollar 30s | Yo'q |
| 2 | B2 | 3 | Mavhum mavzuda fikr yuritish; rasm + 3 savol birdaniga (rasmni tasvirlash talab qilinmaydi) | 2 daqiqa | 1 daqiqa |
| 3 | C1 | 1 | Argumentning har ikki tomonini (FOR/AGAINST, har biridan 2 band) tahlil qilish | 2 daqiqa | 1 daqiqa |

Ilovadagi ichki mapping: `phase1`=1.1-qism, `phase2`=1.2-qism, `phase3`=2-qism, `phase4`=3-qism.

## 2. Baholash mezonlari (yangi format, har topshiriq uchun ball)

Manba: rasmiy **"RATING SCALE FOR MULTILEVEL SPEAKING EXAMS"** (infoedu.uz orqali e'lon qilingan rasmiy jadvallar; skrinshotlardan matnga o'girilgan, `_worker.js` promptida to'liq keltirilgan):

- **Questions 1–3:** 0–5 ball (5 = A2 dan yuqori; 4 = Higher A2; 3 = Lower A2; 2 = Higher A1; 1 = Lower A1; 0)
- **Questions 4–6:** 0–5 ball (5 = B1 dan yuqori; 4 = Higher B1; 3 = Lower B1; 2 = Higher A2; 1 = Lower A2; 0)
- **Question 7:** 0–5 ball (5 = B2 dan yuqori; 4 = Higher B2; 3 = Lower B2; 2 = Higher B1; 1 = Lower B1; 0)
- **Question 8:** 0–6 ball (6 = C1 dan yuqori; 5 = C1; 4 = Higher B2; 3 = Lower B2; 2 = Higher B1; 1 = Lower B1; 0)

Muhim xususiyat: ball nafaqat sifatga, balki **nechta savol/bo'lim mavzuga mos yoritilganiga** bog'liq (masalan Q8'da faqat bitta tomon yoritilsa — maks 3 ball; promptlardan to'g'ridan-to'g'ri o'qish — 1 ball; yodlangan/mavzudan tashqari javob — 0).

## 3. Analitik mezonlar (9-bandli SPEAKING RATING SCALE)

Rasmiy 4 mezon (feedback uchun ishlatiladi): **Discourse management**, **Grammar range and accuracy**, **Vocabulary range and appropriacy**, **Pronunciation**. Band 9=C1, 7=B2, 5=B1 (8/6/4 oraliq; 3 va past — B1 dan quyi).

## 4. Ballash va daraja chegaralari

- Xom ball: 5+5+5+6 = **maks 21**
- Konversiya: rasmiy **"Ko'p darajali format gapirish ko'nikmasini baholash reyting shkalasi"** jadvali (xom 21 → 75 reyting ball; to'liq jadval `index.html`dagi `MULTILEVEL_CONVERSION`da)
- Daraja chegaralari (UZBMB Multilevel baholash tartibi, uzbmb.uz/upload/file/pdf/Multilevel-bm.pdf): **B1: 38–50, B2: 51–64, C1: 65–75**, 37 va past — B1 dan quyi. Faqat B1/B2/C1 sertifikat beriladi.

## 5. Eslatmalar / cheklovlar

- 1.2-qism va 2-qism rasmlar bilan ishlaydi; ilova hozircha rasmni matnli tavsif bilan almashtiradi (`topicLabel`/`title` ichida). Haqiqiy rasmlar qo'shish keyingi bosqich.
- 2026-yil fevralda tasdiqlangan deb e'lon qilingan mezonlar aynan shu yuqoridagi jadvallar (infoedu.uz'da rasmiy skrinshotlar shaklida e'lon qilingan, ushbu loyihada matnga o'girilgan). Agar UZBMB keyinroq matnli rasmiy PDF chiqarsa, solishtirib tasdiqlash tavsiya etiladi.

---

## Real imtihon savollari manbalari (2024-2026)

Ilovadagi 25 ta mock to'plami quyidagi manbalardan yig'ilgan REAL imtihon savollariga asoslangan:

| Manba | Nima olindi |
|---|---|
| Telegram: @Multilevel_Speaking_Record ("Recent Speaking Questions") — imtihondan chiqqan nomzodlarning kunlik hisobotlari | 100+ hisobot tahlil qilindi: 15-16.12.2025, 14.01.2026, 20-22.01.2026, 18-19.02.2026, 24-25.03.2026, 07.04.2026, 16-17.04.2026, 30.04.2026 sanalaridagi Part 1.1/1.2/2/3 savollari (6-25-to'plamlar) |
| Telegram: @Multi_level_test (Teacher Khushnoza) — kunlik "imtihonda tushgan savollar" arxivi | 03.01.2025 (2 sessiya) va 04.01.2025 sanali to'liq savollar: Part 1.1 shaxsiy savollar, Part 1.2 rasm juftliklari (shahar/qishloq, oila/do'stlar bilan tug'ilgan kun, kitob o'qish/choy ichish), Part 2 mavzular (dilemma, lie, lost trust, success, critical decision, happy time), Part 3 bayonotlar (Public transport should be free, Single-use plastics, Gardening in schools, Everyone should have a hobby, Technology in education, Space exploration) |
| Telegram: @MultiLevelRecord — real imtihon mock to'plami (15 ta to'liq mock, 2024) | Part 1.1 (school, music, sports, home, evenings), Part 1.2 (mashina/avtobus, sinf/yolg'iz o'qish), Part 2 (challenge, teamwork, success — 3 savolli to'liq formatda), Part 3 (Extracurricular activities); aprel 2026: salat/gamburger rasmi + "why do people choose unhealthy food" |
| UZBMB rasmiy namunasi (Speaking_format.pdf) | Part 2 "critical decision" savollari va Part 3 FOR/AGAINST jadval formati |

**Muhim eslatmalar:**
- Part 3 uchun Telegram kanallari faqat BAYONOTNI e'lon qiladi (FOR/AGAINST ro'yxatisiz). Ilovadagi FOR/AGAINST bandlari rasmiy namuna (guns mavzusi) uslubida qayta tuzilgan.
- Ba'zi Part 1.2/Part 2 qo'shimcha savollari kanallarda to'liq yozilmagan hollarda rasmiy formatdagi standart savol qolipi (compare → advantages → why prefer) bo'yicha to'ldirilgan.
- Rasmlar mualliflik huquqi tufayli asl imtihon fotolari emas — real imtihonda tushgan rasm tavsiflari asosida qayta yaratilgan illyustrativ fotolar.

## Exam Mode (haqiqiy imtihon ekrani)

To'liq mock endi UZBMB kompyuter imtihoni jarayonini takrorlaydi:
- To'liq ekranli imtihon oynasi: ko'k sarlavha paneli, Question X of 8 hisoblagichi, katta taymer, Q1-8 progress nuqtalari
- Yo'riqnomalar ingliz tilida ovozli o'qib eshittiriladi (Part 1.1 → 30s/savol; Part 1.2 → 45/30/30s; Part 2/3 → 1 daqiqa tayyorgarlik + 2 daqiqa javob)
- Har javobdan oldin signal tovushi, yozish avtomatik boshlanadi va vaqt tugagach avtomatik to'xtaydi
- Barcha 8 savol tugagach, 4 qism rasmiy mezonlar bo'yicha baholanib, xom ball → reyting ball → daraja konversiyasi ko'rsatiladi

### 25 to'plamning sana bo'yicha taqsimoti
- 1-3: 03-04.01.2025 (@Multi_level_test kunlik arxivi)
- 4-5: 2024 real mock kitobi (@MultiLevelRecord) + 2025-2026 takrorlangan savollar
- 6-11: 15-16.12.2025 | 12: 14.01.2026 | 13-17: 21-22.01.2026 | 18-20: 18-19.02.2026
- 21-23: 24-25.03.2026 (+yanvar-mart aralash) | 24: 07.04.2026 | 25: 16-17.04.2026

Eslatma: nomzod hisobotlarida Part 2/3 uchun ko'pincha faqat asosiy mavzu/bayonot yoziladi; qo'shimcha savollar va FOR/AGAINST bandlari rasmiy format namunasi uslubida to'ldirilgan. Ba'zi hisobotlarda qayd etilgan real qo'shimcha savollar (masalan, "Why do some people think that museums are boring?", "What are the benefits of festivals?", "What are the challenges of growing your own vegetables?") aynan o'z holicha kiritilgan.
