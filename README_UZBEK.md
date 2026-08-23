# IELTS + CEFR Speaking AI Evaluator — Cloudflare Pages & Edge Functions (100% Xavfsiz)

Ushbu loyiha **Cloudflare Pages** va uning bepul **Pages Functions (Serverless Edge Workers)** texnologiyasi asosida qurilgan.  
**Asosiy afzalligi:** Foydalanuvchilardan **hech qanday API kalit so'ralmaydi** va sizning Google Gemini API kalitingiz Cloudflare serverlarida (`Environment Variables` ko'rinishida) **100% yashirin va xavfsiz** saqlanadi!

---

## 📁 Loyiha Tuzilmasi (Folder Structure)

```
ielts-cloudflare-app/
├── index.html                  # Frontend veb-ilova (API kalit kiritmaydi, hamma narsa O'zbek tilida)
├── _worker.js                  # Cloudflare Universal Worker (ham static fayllarni, ham /api/... yechimlarni xavfsiz boshqaradi)
└── README_UZBEK.md             # Ushbu yo'riqnoma
```

---

## 🚀 Qanday qilib Bepul va 2 daqiqada Deploy qilinadi?

### 1-QADAM: Cloudflare Pages ga yuklash
1. [dash.cloudflare.com](https://dash.cloudflare.com) saytidan bepul Cloudflare hisobingizga kiring.
2. Chap panelda **Workers & Pages** -> **Pages** bo'limini tanlang.
3. **"Create a project"** -> **"Direct Upload"** (yoki **"Connect to Git"**) tugmasini bosing.
4. Loyiha nomini yozing (masalan: `ielts-speaking-uz`) va ushbu `ielts-cloudflare-app` papkasini sudrab tashlang (*Drag and Drop*).
5. **Deploy site** tugmasini bosing.  
   *(Cloudflare avtomatik ravishda `index.html` va `functions/` ichidagi barcha serverless APILarni tanib oladi!)*

---

### 2-QADAM: API Kalit(lar)ni Yashirin O'zgaruvchi (Secret Environment Variables) qilib saqlash

**⚠️ Muhim: bitta bepul kalit bilan bir vaqtda ko'p (10-20+) foydalanuvchi ishlaganda "server band" xatolari chiqadi.** Buning sababi — Google'ning bepul tarifida daqiqasiga so'rovlar soni (RPM) qat'iy chegaralangan (taxminan 15 RPM/model). Buni yumshatish uchun ilova endi **bir nechta API kalitni birga ishlatishni** (key rotation / load balancing) qo'llab-quvvatlaydi — har so'rov kelganda tasodifiy ravishda bo'sh kalit tanlanadi.

**Bir nechta bepul kalitni qanday olish mumkin:**
1. [Google AI Studio](https://aistudio.google.com/app/apikey) saytiga kiring (bitta Google akkaunt yetarli).
2. **"Create API key"** tugmasini bosib, **"Create API key in new project"** ni tanlang — bu yangi, mustaqil kvotali Google Cloud loyihasi yaratadi.
3. Shu jarayonni yana 5-10 marta takrorlang — har safar **yangi project** tanlab, yangi kalit oling (bir xil project ichida qayta kalit yaratish foydasiz, chunki kvota kalitga emas, loyihaga bog'liq).
4. Natijada 5-10 ta mustaqil `AIzaSy...` kalitingiz bo'ladi.

**Bu kalitlarni Cloudflare'ga qanday kiritish kerak:**
1. Cloudflare Pages loyihangiz menyusidan **Settings** -> **Environment variables** bo'limiga o'ting.
2. Har bir kalit uchun alohida **"Add variable"** bosing:
   - **Variable name:** `GEMINI_API_KEY_1`, **Value:** birinchi kalitingiz
   - **Variable name:** `GEMINI_API_KEY_2`, **Value:** ikkinchi kalitingiz
   - ...va hokazo, `GEMINI_API_KEY_10` gacha (nechta kalitingiz bo'lsa, shuncha qo'shing — hammasi shart emas).
   - Har birida **Encrypt** (Qulf / Secret) belgisini yoqib qo'yish tavsiya etiladi.
3. **Save and Deploy** tugmasini bosing!

*Eslatma: agar hozircha faqat 1 ta kalitingiz bo'lsa, eski `GEMINI_API_KEY` nomi ham hali ishlaydi (orqaga qarab moslashuvchan) — lekin imkon qadar tezroq 5-10 ta kalitga o'tish tavsiya etiladi, aks holda ko'p foydalanuvchida xatolik chiqishda davom etadi.*

**Bu qancha yordam beradi?** Har bir qo'shimcha kalit umumiy so'rov sig'imini (RPM) taxminan bir baravar oshiradi. 1 kalit bilan ~15 RPM, 10 kalit bilan ~150 RPM (nazariy jihatdan). Bu **kafolat emas** — agar barcha 20-50 foydalanuvchi aynan bir soniyada tugmani bossa, baribir ba'zilari bir necha soniya kutishi mumkin, lekin server endi avtomatik qayta uradi (frontend ham, backend ham) va foydalanuvchiga ko'pincha xato o'rniga faqat qisqa kutish ko'rinadi.

---

## 🎉 TAYYOR!
Endi sizning `https://ielts-speaking-uz.pages.dev` havolangiz orqali istalgan o'quvchi kirib mikrofonda gapirishi mumkin.
- Barcha audio transkripsiyalar (`/api/transcribe`) va IELTS tahlillari (`/api/evaluate`) Cloudflare serveri orqali yashirincha amalga oshiriladi.
- API kalitingiz hech kimga ko'rinmaydi!
- Natijalar, ballar va xatolar izohi 100% O'zbek tilida ekranda ko'rsatiladi.

---

## 🗣️ IELTS Speaking — barcha 3 qism (Part 1, 2, 3)

Ilova endi rasmiy IELTS Speaking testining barcha 3 qismini qo'llab-quvvatlaydi:

| Qism | Format | Tayyorgarlik | Javob uzunligi | Baholash |
|---|---|---|---|---|
| **Part 1** | 5 ta qisqa savol (Work/Study, Travel, Skills yoki Media mavzusida) | Yo'q | Har biriga ~20-40 soniya | Barcha javoblar birlashtirilib, umumiy baholanadi |
| **Part 2** | 1 ta cue card (mavzu + 4 tayanch nuqta) | 60 soniya | 1-2 daqiqa uzluksiz | Audio + matn + davomiylik asosida to'liq baholanadi |
| **Part 3** | 5 ta chuqur muhokama savoli (Part 2 mavzusiga bog'liq) | Yo'q | Har biriga ~45 soniyagacha, kengroq javob kutiladi | Barcha javoblar birlashtirilib, argumentatsiya/fikr chuqurligi ham baholanadi |

**Qanday ishlaydi:**
1. Sahifa yuqorisidagi "0-qadam"da kerakli qismni (Part 1, 2 yoki 3) tanlang.
2. **Part 2** da — cue card ko'rinadi, 60 soniya tayyorgarlik va 2 daqiqa gapirish imkoniyati bor. Audio yozuv Gemini'ga baholash bosqichida ham yuboriladi, shu orqali **Pronunciation** haqiqiy tovush asosida baholanadi.
3. **Part 1/3** da — savollar birma-bir ko'rsatiladi. Har biriga javob yozib olinadi, "Saqlash va keyingi savol" tugmasi bosiladi. Oxirgi savoldan so'ng barcha javoblar birga Gemini'ga yuborilib, yagona umumiy baho olinadi.
4. Har uch qism uchun ham baholash **xuddi shu rasmiy 4 mezon** (Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, Pronunciation) asosida amalga oshiriladi, lekin har bir qismning o'ziga xos xususiyatlari (Part 1 — qisqalik normal, Part 2 — bullet qamrovi va davomiylik, Part 3 — fikr chuqurligi/argumentatsiya) alohida hisobga olinadi.

**Pronunciation va Part 1/3 — endi haqiqiy audio asosida:**
Part 1/3'da har bir savolga alohida audio yoziladi. Barcha javob bergandan so'ng, brauzerda (Web Audio API orqali) bu audiolar bitta WAV faylga orasida ~0.4 soniyalik tanaffus bilan birlashtiriladi va Gemini'ga yuboriladi — xuddi Part 2'dagi kabi, Pronunciation haqiqiy tovush asosida baholanadi (endi "taxminiy" emas).

---

## 🏁 Full Mock Test (Part 1 → 2 → 3, tanaffussiz)

"0-qadam"da **Full Mock Test** tugmasini bosish orqali rasmiy IELTS Speaking testiga yaqin, uzluksiz sinov o'tkazish mumkin:

1. **Part 1** — 5 ta savolga birma-bir javob beriladi, saqlanadi.
2. Avtomatik ravishda **Part 2**ga o'tiladi (xuddi shu mavzu to'plamidan) — 60s tayyorgarlik + 2 daqiqa gapirish.
3. Avtomatik ravishda **Part 3**ga o'tiladi — Part 2 mavzusiga bog'liq 5 ta muhokama savoli.
4. Har uch qism alohida Gemini'ga yuboriladi va **3 ta alohida Band** olinadi, so'ng ularning **o'rtachasi rasmiy .5 ballik yaxlitlash bilan** yakuniy Overall Band sifatida ko'rsatiladi.
5. Natijalar sahifasida 3 qismning bandlari + umumiy o'rtacha ko'rinadi, pastda esa Part 3'ning to'liq 4-mezon tahlili ko'rsatiladi. To'liq 3 qismlik JSON hisobotni ("To'liq JSON hisobot" tugmasi) yuklab olish mumkin.

Mock test davomida boshqa Part tugmasini bossangiz, mock test bekor qilinadi (natijalar noto'g'ri bog'lanib qolmasligi uchun). "Mock testni bekor qilish" tugmasi istalgan vaqtda mavjud.

---

## 🎯 Rasmiy IELTS imtihoniga maksimal moslashtirilgan jihatlar

Ilova quyidagi jihatlar bo'yicha rasmiy IELTS Speaking imtihoniga imkon qadar yaqinlashtirildi:

1. **To'liq rasmiy Band Descriptors (1-9 barcha darajalar) AI promptiga kiritilgan.** Oldingi versiyada faqat umumiy tavsiflar bo'lgan; endi har bir Band (1 dan 9 gacha) uchun rasmiy IELTS.org mezonlarining to'liq tavsifi AI'ga beriladi — bu baholashning haqiqiy imtihonchi mezonlariga yaqinligini sezilarli oshiradi.
2. **4 mezon mustaqil baholanadi.** AI'ga alohida ko'rsatma berilgan: bitta mezon (masalan boy lug'at) boshqasini (masalan grammatika xatolari) "yashirmasligi" kerak — rasmiy imtihonda ham har mezon alohida baholanadi va ular ko'pincha bir xil bo'lmaydi.
3. **AI grading bias'lariga qarshi maxsus ko'rsatmalar qo'shildi** — masalan sun'iy "chiroyli" so'zlarni haqiqiy till boyligidan farqlash, tabiiy qisqa javoblarni jazolamaslik, uzun javobni avtomatik yuqori baholamaslik.
4. **Part 2 tayyorgarlik endi haqiqiy imtihon kabi ishlaydi:** 60 soniyalik tayyorgarlik tugashi bilan yozib olish **avtomatik boshlanadi** (examiner "Please begin now" deganidek) — foydalanuvchi qo'lda tugma bosishi shart emas.
5. **Qoralama qog'oz simulyatsiyasi:** Part 2'da 60 soniyalik tayyorgarlik vaqtida rasmiy imtihondagi qog'oz-qalam kabi qisqa eslatmalar yozish uchun maydon qo'shildi. Bu matn baholashga yuborilmaydi — faqat foydalanuvchining o'zi uchun.
6. **Full Mock rejimida mavzu almashtirib bo'lmaydi.** "Tasodifiy to'plam" va "Mavzu yozish" tugmalari mock test davomida bloklanadi — chunki rasmiy imtihonda ham candidate o'z savolini tanlay olmaydi.
7. **Part 1/3 pronunciation endi haqiqiy audio asosida** (yuqoridagi bo'limga qarang) — matn asosidagi taxminiy baholash endi faqat audio umuman mavjud bo'lmaganda ishlatiladi.

**Baribir farq qiladigan jihatlar (texnik jihatdan bartaraf etib bo'lmaydigan):** baholovchi — sertifikatlangan inson emas, AI; rasmiy IELTS kalibratsiya tizimida tasdiqlanmagan; speech-to-text xatolari natijaga ta'sir qilishi mumkin. Bu haqiqiy imtihon **o'rnini bosuvchi emas**, balki unga imkon qadar yaqin **mashq va tayyorgarlik vositasi**.

---

## 🛠️ Mavzularni o'zgartirish

---

## 🌍 CEFR Speaking (A1-C2) — yangi mustaqil rejim

Bosh sahifada endi **IELTS Speaking** va **CEFR Speaking** deb 2 ta katta tugma bor — foydalanuvchi kerakli tizimni tanlaydi va butunlay boshqa (mustaqil) sahifaga o'tadi.

**CEFR testi 4 fazadan iborat** (Council of Europe rasmiy metodologiyasiga asoslangan):
1. **Interview** — shaxsiy mavzularda savol-javob (bir nechta qisqa savol, IELTS Part 1 kabi).
2. **Long Turn** — 60s tayyorgarlikdan so'ng uzluksiz monolog (IELTS Part 2 kabi).
3. **Discussion** — fikr bildirish, asoslash, hamkorlikdagi muhokama.
4. **Extended Discussion** — chuqurroq, mavhum mavzularda kengaytirilgan muhokama.

**Baholash 6 mezon bo'yicha** (rasmiy CEFR Table 3 + Companion Volume 2020 asosida): Range (til boyligi), Accuracy (grammatik aniqlik), Fluency (ravonlik), Interaction (muloqot), Coherence (izchillik), Pronunciation (talaffuz — Companion Volume 2020'ning intelligibility-asosidagi zamonaviy shkalasi, eskirgan "aksent" shkalasi emas).

**Ishlash tartibi:**
- Har faza mustaqil ravishda baholanadi — daraja (A1, A2, A2+, B1, B1+, B2, B2+, C1, C2), 6 mezon bo'yicha batafsil tahlil, xatolar/tuzatishlar, kuchli/zaif tomonlar, va keyingi darajaga o'tish uchun aniq tavsiyalar bilan.
- **"To'liq CEFR Imtihon"** tugmasi — 4 fazani ketma-ket (Full Mock Test'dagi kabi tanaffussiz) o'tkazadi, har birini alohida baholaydi, so'ng **umumiy CEFR darajani** Council of Europe agregatsiya qoidasi bo'yicha hisoblaydi (dialogik fazalarga — Discussion va Extended Discussion — biroz ko'proq vazn beriladi, chunki ular chegara qarorlari uchun eng ko'p dalil beradi).
- Pronunciation IELTS'dagi kabi audio-birlashtirish (concatenation) usuli bilan haqiqiy ovoz asosida baholanadi.
- Foydalanuvchi darajani oldindan tanlamaydi — AI javoblardan so'ng darajani mustaqil aniqlaydi.

**Mavzularni sozlash:** `index.html` faylida `CEFR_TOPIC_SETS` massivini toping — har bir mavzu to'plami 4 fazaning barchasi uchun savol/mavzularni o'z ichiga oladi. Hozircha 2 ta namuna to'plam bor; real imtihon savollaringizni shu formatga solib qo'shishingiz mumkin.

**Texnik asos:** CEFR baholash prompti Council of Europe rasmiy hujjatlaridan (CEFR 2001 + Companion Volume 2020) tuzilgan bilim bazasi asosida yozilgan — rasmiy tavsiflar, chegara testlari (A1/A2, A2/B1, B1/B2, B2/C1, C1/C2), va reyter tarafkashligiga (bias) qarshi tekshiruv protokoli bilan.

`index.html` faylida `TOPIC_SETS` massivi bor — har bir element `part1`, `part2`, `part3` maydonlariga ega bitta to'liq mavzu to'plamini bildiradi. Yangi mavzu to'plami qo'shish uchun shu massivga xuddi shunday tuzilmadagi yangi obyekt qo'shing. "Tasodifiy to'plam" tugmasi shu massiv ichidagi to'plamlar orasida almashtiradi.

### 📚 Mavzular manbai (65 ta to'liq to'plam)

`TOPIC_SETS` massivi endi "IELTS Speaking Assistant" kontent to'plamidan olingan **65 ta haqiqiy Part 2 cue card** asosida tuzilgan:
- Har bir to'plamning **Part 2** (cue card + bullet points) va **Part 3** (chuqurroq muhokama savollari) o'zaro rasman bog'liq — original kontentdagi "Part 3 for this cue card is..." ko'rsatmasiga asoslanib moslashtirilgan.
- **Part 1** qismi 48 ta mustaqil mavzudan aylantirib (round-robin) tayinlangan, chunki original kontentda Part 1 mavzulari Part 2/3 bilan rasman bog'lanmagan.
- Manba: `IELTS_Speaking_Assistant_Content.zip` ichidagi faol (hidden emas) mavzular, "May - December 2026" va "January - August 2026" davrlariga tegishli barcha savollar.

### 💡 "Yordam ko'rsatish" — namuna javob, g'oyalar, lug'at

Har bir savol (Part 1, 2, 3) yonida endi **"Yordam ko'rsatish"** tugmasi bor. Bosilganda quyidagilar ochiladi:
- **Namuna javob** — original kontentdagi `answer.txt` fayllaridan (real foydalanuvchilar/o'qituvchilar yozgan namuna javoblar).
- **G'oyalar** — original kontentdagi `ideas.txt` fayllaridan (javob berish uchun fikr va so'z boyligi tavsiyalari).
- **Lug'at** — mavzuga oid foydali iboralar (`Vocabulary.txt` / `vocabulary.txt` fayllaridan).

Bu ma'lumotlar `index.html`ga emas, alohida **`content.json`** fayliga joylashtirilgan (~1.5 MB) va sahifa ochilganda `fetch("content.json")` orqali yuklanadi. **Shuning uchun `content.json` faylini `index.html` bilan bir papkada, bir xil deploy ichida saqlash shart** — aks holda "Yordam ko'rsatish" tugmasi ishlamaydi (faqat savol ko'rinadi, javob/g'oya/lug'at chiqmaydi). `content.json`dagi har bir element index bo'yicha `TOPIC_SETS`dagi mos elementga to'g'ridan-to'g'ri mos keladi (bir xil tartibda generatsiya qilingan).
