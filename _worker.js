// Cloudflare Universal Worker (_worker.js / worker.js)
// Works seamlessly on Cloudflare Workers (workers.dev) AND Cloudflare Pages (pages.dev)
// Handles static asset serving, audio verbatim transcription (/api/transcribe), 
// and IELTS Speaking evaluation in Uzbek language (/api/evaluate).

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    // 1. Handle CORS Preflight OPTIONS
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // 2. API Route: POST /api/transcribe (Verbatim Audio Transcription)
    if (url.pathname === "/api/transcribe" && request.method === "POST") {
      return await handleTranscribe(request, env, corsHeaders);
    }

    // 3. API Route: POST /api/evaluate (IELTS Speaking Assessment in Uzbek)
    if (url.pathname === "/api/evaluate" && request.method === "POST") {
      return await handleEvaluate(request, env, corsHeaders);
    }

    // 3b. API Route: POST /api/evaluate-cefr (CEFR Speaking Assessment in Uzbek)
    if (url.pathname === "/api/evaluate-cefr" && request.method === "POST") {
      return await handleEvaluateCefr(request, env, corsHeaders);
    }

    // 4. All other routes: Serve static files (index.html, etc.) via Cloudflare ASSETS
    if (env.ASSETS) {
      return await env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders });
  },
};

// ==========================================
// API KEY POOL (multiple free-tier keys/projects to multiply total quota)
// ==========================================
function getApiKeyPool(env) {
  const keys = [];
  // Supports up to 10 keys: GEMINI_API_KEY_1 .. GEMINI_API_KEY_10
  for (let i = 1; i <= 10; i++) {
    const k = env["GEMINI_API_KEY_" + i];
    if (k && k.trim()) keys.push(k.trim());
  }
  // Backward compatibility: also accept the old single-key variable name
  if (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim()) {
    keys.push(env.GEMINI_API_KEY.trim());
  }
  return keys;
}

function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ==========================================
// RESILIENT GEMINI CALLER (Auto-retry across multiple API keys AND models)
// ==========================================
async function callGeminiWithRetries(apiKeys, promptPayload) {
  // Use Gemini 3.5, 3.6, 3.1, 3.0, 2.5, 2.0 models as instructed
  const modelsToTry = [
    "gemini-3.5-flash",
    "gemini-3.6-flash",
    "gemini-3.1-flash-lite-preview",
    "gemini-3-flash-preview",
    "gemini-2.5-flash",
    "gemini-2.0-flash"
  ];

  let lastError = "";
  const keyPool = Array.isArray(apiKeys) ? apiKeys : [apiKeys];

  // Randomize key order per request so concurrent users spread load across
  // different free-tier projects instead of all hammering key #1 first.
  const shuffledKeys = shuffleArray(keyPool);

  // Try across keys x models, with 1200ms backoff before a final full sweep
  for (let attempt = 1; attempt <= 2; attempt++) {
    for (const apiKey of shuffledKeys) {
      for (const modelName of modelsToTry) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(promptPayload)
            }
          );

          const data = await res.json();
          if (res.ok) {
            return { ok: true, data, modelUsed: modelName };
          }

          lastError = data.error?.message || `HTTP ${res.status}`;
          // On rate-limit (429) for this key, stop trying other models on the
          // SAME key (they'll be rate-limited too) and jump straight to the
          // next key in the pool — this is the key optimization that makes
          // multi-key rotation actually save time under load.
          if (res.status === 429) break;
          // Otherwise (503 high demand, 404/400 model restricted, 500 error), try next model on same key
          continue;
        } catch (e) {
          lastError = e.message;
        }
      }
    }
    // If every key x model combination failed on attempt 1, wait briefly
    // (in case it was a momentary spike) before one final full sweep.
    if (attempt === 1) {
      await new Promise(r => setTimeout(r, 1200));
    }
  }

  // Translate common Google API English errors into clear Uzbek
  if (lastError.includes("high demand") || lastError.includes("503") || lastError.includes("429") || lastError.toLowerCase().includes("quota") || lastError.toLowerCase().includes("resource_exhausted")) {
    lastError = "Hozir juda ko'p foydalanuvchi bir vaqtda AI xizmatidan foydalanmoqda va barcha serverlar band. Iltimos, 15-30 soniyadan so'ng 'AI ga qayta yuborish' tugmasini bosing.";
  } else if (lastError.includes("is not found") || lastError.includes("not supported") || lastError.includes("version v1beta")) {
    lastError = "Google AI Studio serverida model ulanishida vaqtincha uzilish yoki yangilanish. Iltimos, 'AI ga qayta yuborish' tugmasini bosing.";
  }

  return { ok: false, error: lastError };
}

// ==========================================
// HANDLE VERBATIM TRANSCRIPTION (/api/transcribe)
// ==========================================
async function handleTranscribe(request, env, corsHeaders) {
  const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const apiKeys = getApiKeyPool(env);
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({
        error: "Serverda GEMINI_API_KEY (yoki GEMINI_API_KEY_1) yashirin o'zgaruvchisi topilmadi. Cloudflare sozlamalarida (Settings -> Variables and Secrets) kamida bitta kalit qo'shing."
      }), { status: 503, headers: jsonHeaders });
    }

    const body = await request.json();
    const { audioBase64, mimeType } = body;

    if (!audioBase64) {
      return new Response(JSON.stringify({
        error: "Audio ma'lumotlari yuborilmadi."
      }), { status: 400, headers: jsonHeaders });
    }

    const transcriptionPrompt = `You are a verbatim forensic speech transcription service for IELTS speaking assessment.
Your output MUST be a single valid JSON object with exactly this shape:
{"transcript":"..."}

The transcript is evidence for pronunciation, vocabulary, grammar, fluency, and hesitation. Preserve the speaker's words exactly as heard:
- Never correct grammar, vocabulary, word choice, spelling, pronunciation, tense, or meaning.
- Never replace a wrong, unusual, or mispronounced word with the word you think the speaker intended.
- Preserve fillers, repetitions, self-corrections, false starts, incomplete words, pauses, and spoken fragments.
- Do not translate, paraphrase, summarize, improve, normalize, or make the speech sound more fluent.
- Do not add words that are not audible. Do not guess missing or unclear words.
- Use ordinary punctuation only when it is clearly supported by the speech; punctuation must never change or remove words.
Return only the JSON object: {"transcript":"..."}`;

    const promptPayload = {
      systemInstruction: {
        parts: [{ text: transcriptionPrompt }]
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: mimeType || "audio/webm",
                data: audioBase64
              }
            },
            {
              text: "Transcribe this audio verbatim. Return ONLY valid JSON: {\"transcript\":\"...\"}"
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    };

    const result = await callGeminiWithRetries(apiKeys, promptPayload);
    if (!result.ok) {
      return new Response(JSON.stringify({
        error: "Gemini AI serverida xatolik: " + (result.error || "Server band, birozdan so'ng urining.")
      }), { status: 502, headers: jsonHeaders });
    }

    const content = result.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      return new Response(JSON.stringify({
        error: "Gemini audiodan nutqni aniqlay olmadi. Iltimos qattiqroq gapirib qayta urinib ko'ring."
      }), { status: 502, headers: jsonHeaders });
    }

    let resultJson;
    try {
      resultJson = JSON.parse(content);
    } catch (e) {
      return new Response(JSON.stringify({ transcript: content }), { status: 200, headers: jsonHeaders });
    }

    return new Response(JSON.stringify(resultJson), { status: 200, headers: jsonHeaders });

  } catch (err) {
    return new Response(JSON.stringify({
      error: "Server xatoligi: " + (err.message || "Noma'lum xatolik")
    }), { status: 500, headers: jsonHeaders });
  }
}

// ==========================================
// HANDLE CEFR SPEAKING EVALUATION (/api/evaluate-cefr)
// ==========================================
async function handleEvaluateCefr(request, env, corsHeaders) {
  const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const apiKeys = getApiKeyPool(env);
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({
        error: "Serverda GEMINI_API_KEY (yoki GEMINI_API_KEY_1) yashirin o'zgaruvchisi topilmadi. Cloudflare sozlamalarida (Settings -> Variables and Secrets) kamida bitta kalit qo'shing."
      }), { status: 503, headers: jsonHeaders });
    }

    const body = await request.json();
    const { transcript, topicTitle, topicBullets, audioBase64, mimeType, speakingDurationSeconds, phase } = body;
    const cefrPhase = [1, 2, 3, 4].includes(Number(phase)) ? Number(phase) : 1;

    if (!transcript || transcript.trim().length < 10) {
      return new Response(JSON.stringify({
        error: "Baholash uchun nutq matni juda qisqa yoki bo'sh."
      }), { status: 400, headers: jsonHeaders });
    }

    // ----- Part-specific framing (O'zbekiston Multilevel Speaking: 1.1, 1.2, 2, 3-qismlar)
    // Manba: UZBMB rasmiy "Ko'p darajali test sinovi gapirish ko'nikmasi yangi formati"
    // (uzbmb.uz/upload/file/pdf/phone/Speaking_format.pdf) va rasmiy baholash mezonlari. -----
    const phaseFraming = {
      1: {
        name: "Part 1.1 (Questions 1-3, target level A1-A2)",
        taskDescription: "Three short questions about the candidate personally (home, family, friends, interests etc.), presented one after another. 30 seconds to answer each question, NO preparation time. Focus: exchanging personal information on familiar topics.",
        ratingScale: `OFFICIAL RATING SCALE FOR QUESTIONS 1-3 (award ONE integer point 0-5):
5 = Performance is likely to be above the A2 level.
4 (Higher A2) = Responses to all THREE questions are on topic and show: some simple grammatical structures used correctly but basic mistakes systematically occur; vocabulary sufficient to respond although inappropriate word choices are noticeable; mispronunciations noticeable and frequently place a strain on the listener; frequent pausing, false starts and reformulations, but the meaning is still clear.
3 (Lower A2) = Responses to TWO questions are on topic and show the same features as band 4.
2 (Higher A1) = Responses to at least TWO questions are on topic and show: grammatical structure limited to words and phrases, errors in basic patterns impede understanding; vocabulary limited to very basic words related to personal information; pronunciation mostly unintelligible except for isolated words; frequent pausing, false starts and reformulations impede understanding.
1 (Lower A1) = Response to ONE question is on topic and shows the same features as band 2.
0 = No meaningful language or all responses are completely off-topic (e.g. memorized answers, guessing).`
      },
      2: {
        name: "Part 1.2 (Questions 4-6, target level B1)",
        taskDescription: "Based on TWO pictures on one topic, three questions are presented one after another: describing/comparing the pictures, expressing a personal opinion and justifying it. Question 4: 45 seconds; questions 5-6: 30 seconds each. NO preparation time.",
        ratingScale: `OFFICIAL RATING SCALE FOR QUESTIONS 4-6 (award ONE integer point 0-5):
5 = Performance is likely to be above the B1 level.
4 (Higher B1) = Responses to all THREE questions are on topic and show: simple grammatical structures used correctly, errors occur when attempting complex structures; sufficient range and control of vocabulary for the task, errors when expressing complex thoughts; pronunciation generally intelligible but mispronunciations put an occasional strain on the listener; some pausing, false starts and reformulations; only simple cohesive devices, links between ideas not always clearly indicated.
3 (Lower B1) = Responses to TWO questions are on topic and show the same features as band 4.
2 (Higher A2) = Responses to at least TWO questions are on topic and show: some simple grammatical structures used correctly but basic mistakes systematically occur; vocabulary sufficient although inappropriate word choices noticeable; mispronunciations noticeable, frequently strain the listener; frequent pausing, false starts, reformulations; cohesion between ideas limited, responses tend to be a list of points.
1 (Lower A2) = Response to ONE question is on topic and shows the same features as band 2.
0 = Performance is below A2, or no meaningful language, or all responses completely off-topic (e.g. memorized answers, guessing).`
      },
      3: {
        name: "Part 2 (Question 7, target level B2)",
        taskDescription: "A picture representing an abstract topic plus THREE questions on that topic are presented all at once. The candidate has 1 minute to prepare, then 2 minutes to answer ALL THREE questions in one continuous turn. Describing the picture is NOT required. Focus: reasoning on an abstract topic, analysing advantages/disadvantages, justifying.",
        ratingScale: `OFFICIAL RATING SCALE FOR QUESTION 7 (award ONE integer point 0-5):
5 = Performance is likely to be above the B2 level.
4 (Higher B2) = Responses to all THREE questions are on topic and show: some complex grammar constructions used accurately, errors do not impede understanding; range of vocabulary sufficient to discuss the topics, inappropriate lexical choices do not impede understanding; pronunciation intelligible, mispronunciations do not strain the listener or lead to misunderstanding; some pausing while searching for vocabulary but without strain on the listener; a limited number of cohesive devices used to indicate links between ideas.
3 (Lower B2) = Responses to TWO questions are on topic and show the same features as band 4.
2 (Higher B1) = Responses to at least TWO questions are on topic and show: simple grammatical structures used correctly, errors when attempting complex structures; limitations in vocabulary make it difficult to deal fully with the task; pronunciation generally intelligible, mispronunciations put occasional strain on the listener; some pausing, false starts, reformulations; only simple cohesive devices.
1 (Lower B1) = Response to ONE question is on topic and shows the same features as band 2.
0 = Performance is below B1, or no meaningful language, or all responses completely off-topic (e.g. memorized answers, guessing).`
      },
      4: {
        name: "Part 3 (Question 8, target level C1)",
        taskDescription: "A debatable statement is shown with two lists of points - FOR and AGAINST. The candidate must choose two items from EACH list and give a balanced argument representing BOTH sides of the topic. 1 minute preparation, then 2 minutes speaking. Focus: analysing both sides of an argument on an abstract topic.",
        ratingScale: `OFFICIAL RATING SCALE FOR QUESTION 8 (award ONE integer point 0-6):
6 = Performance is likely to be above the C1 level.
5 (C1) = The presentation is clear, highlighting points from EACH section (for and against). Gives reasons in support of and against particular points of view. A range of complex grammar constructions used accurately, some minor errors occur but do not impede understanding; a range of vocabulary used to discuss the topic, some awkward usage or slightly inappropriate word choices; pronunciation intelligible; backtracking and reformulations do NOT fully interrupt the flow of speech; a range of cohesive devices used to clearly indicate links between ideas.
4 (Higher B2) = The response addresses the points from EACH section and shows: some complex grammar constructions used accurately, errors do not impede understanding; vocabulary sufficient, inappropriate lexical choices do not impede understanding; pronunciation intelligible, no strain on the listener; some pausing while searching for vocabulary without strain; a limited number of cohesive devices.
3 (Lower B2) = The response addresses the points from only ONE of the sections, otherwise same features as band 4.
2 (Higher B1) = The candidate is unable to construct a coherent and sustained response and is HEAVILY DEPENDENT on the input prompts. Simple grammatical structures used correctly, errors when attempting complex ones; vocabulary limitations; generally intelligible pronunciation with occasional strain; some pausing, false starts, reformulations; only simple cohesive devices.
1 (Lower B1) = The candidate is unable to construct a coherent and sustained response and READS DIRECTLY FROM the input prompts, otherwise same features as band 2.
0 = Performance is below B1, or no meaningful language, or all responses completely off-topic (e.g. memorized answers, guessing).`
      }
    };
    const framing = phaseFraming[cefrPhase];

    // O'zbekiston Multilevel (UZBMB) Speaking baholovchisi. Rasmiy manbalar:
    // format - uzbmb.uz Speaking_format.pdf; baholash shkalalari - rasmiy
    // "RATING SCALE FOR MULTILEVEL SPEAKING EXAMS" va 9-bandli "SPEAKING RATING SCALE".
    const cefrOfficialRules = `You are an official-style Speaking Examiner for the UZBEKISTAN MULTILEVEL exam (Bilim va malakalarni baholash agentligi / UZBMB national foreign-language certification, CEFR-aligned). You assess spoken performances (transcripts, and audio when provided) with certified-rater discipline - not generously, not harshly. The exam awards only B1, B2 and C1 levels (plus "B1 dan quyi" for weaker performances). Never output A1/A2/C2 as a final level.

### EXAM STRUCTURE (official UZBMB format - 15 minutes, 3 parts / 4 tasks):
Part 1.1 - Q1-3: personal questions, 30 sec each, no prep (samples A1-A2 range).
Part 1.2 - Q4-6: two pictures on one topic, describe/compare + opinion, 45/30/30 sec, no prep (samples B1).
Part 2 - Q7: picture + 3 questions on an abstract topic, 1 min prep, 2 min continuous answer (samples B2).
Part 3 - Q8: FOR/AGAINST statement, balanced argument covering both sides (2 items from each list), 1 min prep, 2 min (samples C1).

### CURRENT TASK BEING EVALUATED:
${framing.name}
${framing.taskDescription}

### OFFICIAL PART SCORE (your primary output):
${framing.ratingScale}

You MUST award "partScore" strictly from this official scale. The point depends BOTH on quality features AND on how many questions/sections were addressed on topic - count them carefully from the transcript. Where the scale says "memorized answers", treat suspiciously fluent but off-topic or generic responses as memorized.

### ANALYTIC FEEDBACK CRITERIA (official Multilevel 9-band SPEAKING RATING SCALE - use for the four criterion feedbacks; band 9=C1, 7=B2, 5=B1, and 8/6/4 are in-between; 3 and below are sub-B1):
**DISCOURSE MANAGEMENT** - 9 (C1): contributions entirely relevant, coherent and varied; clear, smoothly flowing, well-structured, fully coherent speech; extended stretches with ease and very little hesitation; effective and correct use of connectors and cohesive devices. | 7 (B2): contributions relevant; willing to speak at length though may lose coherence at times due to occasional repetition, self-correction or hesitation; uses a range of connectives and discourse markers but sometimes overused or not always appropriate. | 5 (B1): contributions generally relevant; usually maintains flow but uses repetition, self-correction and/or slow speech to keep going; may over-use certain connectives and discourse markers; produces simple speech fluently but more complex communication causes fluency problems; obvious lack of spontaneity and hesitations that sometimes tire the listener. | 3: contributions partially relevant; cannot respond without noticeable pauses, speaks slowly with frequent repetition and self-correction; links basic sentences with repetitious simple connectives, some breakdowns in coherence. | 2: contributions almost irrelevant; long pauses; limited ability to link simple sentences; only simple responses, frequently unable to convey basic message.
**GRAMMAR RANGE AND ACCURACY** - 9 (C1): maintains control of a wide range of grammatical forms; consistently high degree of accuracy; good command and successful use of complex sentence forms; errors difficult to spot and successfully corrected when they occur. | 7 (B2): good degree of control of a range of simple and some complex grammatical forms; high degree of accuracy although not always consistent; errors usually corrected. | 5 (B1): good degree of control of simple grammatical forms; basic sentence forms with reasonable accuracy; limited range of more complex structures which usually contain errors and may cause comprehension problems. | 3: structural range limited; basic sentence forms and some correct simple sentences but subordinate structures rare; errors frequent and may lead to misunderstanding. | 2: attempts basic sentence forms with limited success or relies on apparently memorised utterances; numerous errors except in memorised expressions; errors impede communication.
**VOCABULARY RANGE AND APPROPRIACY** - 9 (C1): wide range of vocabulary for familiar and unfamiliar topics; lexical repertoire does not restrict the candidate; gaps scarce and overcome by circumlocutions; good command and effective use of idiomatic expressions and colloquialisms when required. | 7 (B2): good range of vocabulary including some less common words; lexical repertoire rarely restricts the candidate; little obvious searching for expressions; few lexical gaps, successfully overcome with circumlocution; some use of idiomatic expressions. | 5 (B1): manages to talk about familiar and unfamiliar topics but uses vocabulary with limited flexibility; lexical gaps generally overcome with circumlocution; scarce use of idiomatic expressions. | 3: limited range of vocabulary; able to talk about familiar topics but only conveys basic meaning on unfamiliar topics; frequent errors in word choice which impede communication; rarely attempts paraphrase. | 2: uses simple vocabulary to convey personal information; insufficient vocabulary for less familiar topics; errors impede communication.
**PRONUNCIATION** - 9 (C1): clear and intelligible pronunciation; a range of phonological features used effectively to convey and enhance meaning. | 7 (B2): intelligible pronunciation; intonation appropriate; sentence and word stress accurately placed; individual sounds articulated clearly. | 5 (B1): generally intelligible pronunciation; intonation generally appropriate; sentence and word stress generally accurately placed; individual sounds generally articulated clearly. | 3: some use of phonological features but not always appropriate or accurate; frequent errors in pronouncing individual words. | 2: speech often unintelligible; some control of phonological features at utterance and word levels.
RULE: Accent strength is NEVER a criterion - only intelligibility and listener effort. If no audio is attached, mark Pronunciation feedback as a cautious text-only provisional estimate and say so.

### INPUT YOU WILL RECEIVE:
The candidate's verbatim transcript (may contain several numbered Q&A pairs), the task context, TOTAL SPEAKING DURATION in seconds, and - when available - the ORIGINAL AUDIO as inline data. When multiple answers were recorded separately, the audio is one file with ~0.4s silent gaps between answers - treat each segment as one answer, in order, and do not count the gaps as hesitation. When audio is attached you MUST listen to it and use it as primary evidence for Pronunciation and real fluency/pausing analysis.

### EVALUATION PROTOCOL (fixed order):
STEP 0 - Sample audit: length, on-topic coverage (how many of the questions/sections were actually addressed - this directly drives the official partScore), rehearsal suspicion. If under ~30 words total, lower confidence and say so.
STEP 1 - Evidence extraction before scoring: error inventory (systematic vs slips; impeding vs not), vocabulary range/circumlocutions, pause/false-start/reformulation pattern, cohesive devices, pronunciation cues (audio).
STEP 2 - Award the official partScore from the scale above, with explicit reference to how many questions were addressed on topic.
STEP 3 - Rate the four analytic criteria (discourse, grammar, vocabulary, pronunciation) as Multilevel bands: use "C1", "B2-C1", "B2", "B1-B2", "B1", "B1 dan quyi".
STEP 4 - Estimated level for THIS part: one of "B1 dan quyi", "B1", "B2", "C1" (the level the performance most consistently demonstrates - remember each part has a target ceiling: a perfect Part 1.1 alone can only show "above A2", so for parts 1.1/1.2 say the level demonstrated WITHIN this part's evidence limits and note the ceiling in the caveats).
STEP 5 - Bias self-check: fluency halo, accent penalty despite intelligibility, rehearsed answers, volume bias, central tendency. Adjust if needed.

### HARD RULES:
1. Every judgement tied to concrete evidence from the transcript/audio - no evidence, no claim.
2. The native speaker is NOT the benchmark. Only intelligibility matters for pronunciation.
3. Credit ambition: attempted complexity with slips outranks safe avoidance.
4. Off-topic or apparently memorized material scores 0 per the official scale - flag it clearly.
5. For Part 3, explicitly check: did the candidate cover BOTH the FOR and AGAINST sections (band 4-5) or only ONE section (band 3)? Did they merely read/paraphrase the prompts (band 1-2)?
6. Tone: professional examiner - constructive, specific, can-do-first, in natural Uzbek.

### JSON OUTPUT REQUIREMENT:
Return ONLY valid JSON in this exact shape:
{
  "partScore": 3,
  "maxPartScore": ${cefrPhase === 4 ? 6 : 5},
  "partScoreLabel": "3 (Lower B1)",
  "cefrLevel": "B1",
  "confidence": "medium",
  "confidenceReason": "short reason in Uzbek",
  "criteria": {
    "discourse": { "level": "B1", "feedback": "..." },
    "grammar": { "level": "B1-B2", "feedback": "..." },
    "vocabulary": { "level": "B1", "feedback": "..." },
    "pronunciation": { "level": "B1", "feedback": "..." }
  },
  "questionsOnTopic": "How many of the questions/sections were addressed on topic, e.g. '3/3' or 'faqat FOR tomoni'",
  "whyThisLevel": "2-4 sentences in Uzbek: which official band descriptors matched and why this partScore was awarded",
  "strengths": ["...", "..."],
  "improvements": ["...", "..."],
  "mistakes": [
    { "category": "grammar", "original": "I have went there yesterday", "correction": "I went there yesterday", "explanation": "Yesterday so'zi bilan past simple (went) ishlatilishi kerak." }
  ],
  "toReachNextLevel": ["one concrete recommendation per weak criterion, in Uzbek"],
  "caveats": "short note in Uzbek on sample limitations or this part's level ceiling",
  "biasCheck": "one short line in Uzbek: 'toza' or what was adjusted"
}

### IMPORTANT UZBEK LANGUAGE RULE:
Write ALL feedback, explanations, strengths, improvements, mistake explanations, recommendations, caveats, and bias check text in clear, professional, natural Uzbek (lotin alifbosida). Only 'original' and 'correction' inside mistakes stay in English. Base all judgements strictly on the official Multilevel scales above. Never invent errors or treat acceptable alternatives as errors.`;

    let durationLine = "SPEAKING DURATION: not provided.";
    if (typeof speakingDurationSeconds === "number" && speakingDurationSeconds > 0) {
      const mins = Math.floor(speakingDurationSeconds / 60);
      const secs = Math.round(speakingDurationSeconds % 60);
      durationLine = `SPEAKING DURATION: ${mins} min ${secs} sec (${speakingDurationSeconds} seconds total). Factor this into the Fluency assessment as instructed above.`;
    }

    const audioNote = audioBase64
      ? "ORIGINAL AUDIO: attached below as inline audio data. You MUST listen to it and use it as primary evidence for Pronunciation and for real fluency/pausing/pace analysis."
      : "ORIGINAL AUDIO: not attached. Base your evaluation on the transcript only, and be explicit that Pronunciation is a provisional text-only estimate.";

    const promptText = `Evaluate this UZBEKISTAN MULTILEVEL Speaking performance (${framing.name}) strictly using the official UZBMB rating scales and protocol above, and provide feedback in Uzbek language.

TOPIC / TASK CONTEXT:
"${topicTitle || framing.name}"
DETAILS:
${topicBullets || 'Open topic (no specific bullet points required)'}

${durationLine}
${audioNote}

CANDIDATE'S SPEECH TRANSCRIPT:
${transcript}`;

    const userParts = [{ text: promptText }];
    if (audioBase64) {
      userParts.push({
        inlineData: {
          mimeType: mimeType || "audio/webm",
          data: audioBase64
        }
      });
    }

    const promptPayload = {
      systemInstruction: {
        parts: [{ text: cefrOfficialRules }]
      },
      contents: [
        {
          role: "user",
          parts: userParts
        }
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json"
      }
    };

    const result = await callGeminiWithRetries(apiKeys, promptPayload);
    if (!result.ok) {
      return new Response(JSON.stringify({
        error: "Gemini AI serverida xatolik: " + (result.error || "Server band, birozdan so'ng urining.")
      }), { status: 502, headers: jsonHeaders });
    }

    const content = result.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      return new Response(JSON.stringify({
        error: "AI dildan bo'sh javob qaytardi. Qayta urinib ko'ring."
      }), { status: 502, headers: jsonHeaders });
    }

    let evaluation;
    try {
      evaluation = JSON.parse(content);
    } catch (e) {
      return new Response(JSON.stringify({
        error: "AI javobining JSON formati xato ketdi."
      }), { status: 502, headers: jsonHeaders });
    }

    return new Response(JSON.stringify(evaluation), { status: 200, headers: jsonHeaders });

  } catch (err) {
    return new Response(JSON.stringify({
      error: "Server xatoligi: " + (err.message || "Noma'lum xatolik")
    }), { status: 500, headers: jsonHeaders });
  }
}
  const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const apiKeys = getApiKeyPool(env);
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({
        error: "Serverda GEMINI_API_KEY (yoki GEMINI_API_KEY_1) yashirin o'zgaruvchisi topilmadi. Cloudflare sozlamalarida (Settings -> Variables and Secrets) kamida bitta kalit qo'shing."
      }), { status: 503, headers: jsonHeaders });
    }

    const body = await request.json();
    const { transcript, topicTitle, topicBullets, audioBase64, mimeType, speakingDurationSeconds, part } = body;
    const speakingPart = [1, 2, 3].includes(Number(part)) ? Number(part) : 2;

    if (!transcript || transcript.trim().length < 10) {
      return new Response(JSON.stringify({
        error: "Baholash uchun nutq matni juda qisqa yoki bo'sh."
      }), { status: 400, headers: jsonHeaders });
    }

    // ----- Part-specific framing -----
    const partFraming = {
      1: {
        name: "Part 1 (Introduction and Interview)",
        taskDescription: "This is a set of short, independent Q&A pairs. The examiner asks simple personal questions on familiar topics (work, hometown, hobbies, etc.) and the candidate gives brief, direct answers, typically 20-40 seconds each.",
        fcGuidance: "Part 1 answers should be concise and direct, not long monologues. Do NOT penalize brevity itself — penalize only genuine hesitation, excessive repetition, or language-related pausing within each short answer. A one or two sentence answer that directly and fluently addresses the question is appropriate for Part 1.",
        lrGuidance: "Look for natural everyday vocabulary appropriate to informal personal topics. Overly formal or academic vocabulary can actually seem unnatural in Part 1 — reward natural, idiomatic everyday language over complexity for its own sake.",
        graGuidance: "Simple and compound sentences are expected and appropriate here; do not expect the same density of complex structures as Part 2/3. Judge range and accuracy relative to what a short-answer format allows.",
        extraCriterion: null
      },
      2: {
        name: "Part 2 (Long Turn / Cue Card)",
        taskDescription: "The candidate had 1 minute to prepare, then spoke for up to 2 minutes on an assigned cue card topic with bullet points to cover.",
        fcGuidance: "Part 2 requires roughly 1-2 minutes of continuous, developed speech. Use the provided SPEAKING DURATION explicitly: if duration is well under ~60-90 seconds, treat this as under-length development and explain how this limited topic development — this should visibly pull the FC band down. If duration is close to or at 2 minutes with sustained, developed content, note this positively. Always state the actual duration in the FC feedback.",
        lrGuidance: "Penalize memorized/rehearsed answers (\"too rehearsed / template-like\"). Penalize exact repetition of cue card words without paraphrasing.",
        graGuidance: "Expect a wider range of tenses (especially past tenses for describing experiences) and more complex sentence structures than Part 1.",
        extraCriterion: "Also check whether the candidate covered the assigned cue card bullet points and structured the response (introduction, development, conclusion) rather than a disorganized list — factor this into the Fluency & Coherence feedback."
      },
      3: {
        name: "Part 3 (Two-way Discussion)",
        taskDescription: "This is a set of abstract, discursive questions that follow on from the Part 2 topic, requiring analysis, opinion, comparison, and speculation rather than personal description. Answers are longer and more developed than Part 1, but are still individual responses to separate questions, not one continuous long turn.",
        fcGuidance: "Part 3 answers should be more extended and developed than Part 1, showing the ability to discuss, justify opinions, and speculate. Excessively short, one-line answers to Part 3 questions should be noted as under-developed, since Part 3 specifically tests the ability to extend and support ideas.",
        lrGuidance: "Look for more abstract, topic-specific, and less personal vocabulary than Part 1 — the ability to discuss ideas, trends, and hypotheticals rather than just personal facts.",
        graGuidance: "Expect a wider range of complex structures here, including conditionals (real and hypothetical), comparatives, and hedging language (e.g. \"it could be argued that...\", \"tend to\").",
        extraCriterion: "Additionally assess the candidate's ability to develop and justify an opinion, consider different perspectives, and speculate or generalize beyond personal experience — this is central to Part 3 and should be reflected in the Fluency & Coherence and Lexical Resource feedback, since IELTS examiners expect more analytical, less anecdotal responses at this stage."
      }
    };
    const framing = partFraming[speakingPart];

    // Official IELTS Speaking Band Descriptors (Public Version) & Part-specific Assessment Rules
    const ieltsOfficialRules = `You are a certified IELTS Speaking Examiner and supportive English teacher, rating strictly to official IELTS standards — not generously, not harshly, exactly as a real examiner would.
Evaluate this IELTS Speaking ${framing.name} response strictly according to the official public IELTS Speaking Band Descriptors (Bands 1-9) and IELTS methodology.

### TASK CONTEXT:
${framing.taskDescription}

### INPUT YOU WILL RECEIVE:
You will be given: the candidate's verbatim transcript (for Part 1/3 this may contain multiple numbered Q&A pairs), the topic/question context, the TOTAL SPEAKING DURATION in seconds, and — whenever available — the ORIGINAL AUDIO RECORDING itself as inline audio data in this same request. For Part 1/3, this audio is a single file created by concatenating the candidate's separate per-question recordings back-to-back with a short ~0.4 second silent gap between each answer — treat each segment between gaps as one answer to one question, in the same order as the numbered Q&A pairs in the transcript, and do not treat the gaps themselves as hesitation or pausing within an answer. When audio is attached, you must actually listen to it and use it as primary evidence for Pronunciation and for real-time fluency features (pace, pausing, stress, intonation) — do not fall back to text-only guessing when audio is present. If multiple Q&A pairs are present, evaluate the candidate's language ability holistically across all of them as a single overall performance for this part, while still drawing specific evidence from individual answers in your feedback.

### OFFICIAL IELTS SPEAKING BAND DESCRIPTORS (public version, summarized level-by-level — use this as your primary scoring anchor for all 4 criteria; a candidate must fully match the positive features of a band before it is awarded):

BAND 9: Speaks fluently with only very rare repetition/self-correction; any hesitation is purely to plan the next idea, never to search for words or grammar. Vocabulary is used with total flexibility and precision, including idiomatic language, in any context. Grammar is essentially error-free apart from slips typical of native speakers. Pronunciation is fully controlled with the full range of features used to convey precise/subtle meaning; effortlessly understood; accent (if any) never affects intelligibility.

BAND 8: Fluent with only very occasional repetition/self-correction; hesitation is rare and mostly content-related, not language-related. Wide, flexible vocabulary used skillfully including less common/idiomatic items, with only occasional inaccuracies. Wide range of grammar structures, mostly error-free sentences, only occasional non-systematic errors. Wide range of pronunciation features used to convey precise meaning; sustained appropriate rhythm and intonation with only occasional lapses; easily understood throughout, accent barely affects intelligibility.

BAND 7: Can produce long turns without much effort; some hesitation/repetition/self-correction occurs (often mid-sentence, from reaching for the right language) but coherence is not damaged; uses discourse markers and cohesive devices flexibly. Vocabulary is flexibly used across topics, some less common/idiomatic items attempted with awareness of style/collocation, though not always successful; paraphrases effectively when needed. Range of grammar structures used flexibly, frequent error-free sentences, both simple and complex sentences handled well despite some persistent minor errors. Pronunciation shows most Band 6 strengths plus some (not all) Band 8 strengths.

BAND 6: Willing and able to produce long turns, but coherence sometimes breaks down from hesitation, repetition, or self-correction; uses a range of cohesive devices, not always accurately. Vocabulary is sufficient to discuss topics at length; occasional inappropriate word choice but meaning stays clear; can generally paraphrase. Mixes simple and complex sentence forms with limited flexibility; errors in complex structures are frequent but rarely block understanding. Uses a range of pronunciation features but control is inconsistent; rhythm can be affected by weak stress-timing or rushed pace; intonation/stress used effectively only sometimes; individual words may be mispronounced but this only occasionally reduces clarity; generally understood without much strain.

BAND 5: Can usually keep talking but leans on repetition, self-correction, or slowing down to manage; hesitations often come from searching for basic vocabulary/grammar mid-sentence; overuses certain connectors; fluent only with simpler language, more complex speech causes breakdowns. Vocabulary is enough for familiar and unfamiliar topics but lacks flexibility; attempts paraphrase without always succeeding. Basic sentences are fairly accurate; complex structures are attempted but limited, almost always contain errors, and often need to be reformulated. Displays most Band 4 strengths plus some (not all) Band 6 strengths in pronunciation.

BAND 4: Cannot sustain speech without noticeable pauses; speech may be slow with frequent repetition and self-correction; links only simple sentences, often repetitively; some breakdowns in coherence. Vocabulary covers familiar topics only; unfamiliar topics get only basic meaning across; frequent wrong word choices; rarely attempts paraphrase. Produces basic sentence forms, some short error-free utterances, but subordinate clauses are rare, turns are short, structures repetitive, errors frequent. Uses a limited range of pronunciation features; chunking is inconsistent with frequent rhythm lapses; intonation/stress attempted but poorly controlled; individual words/sounds frequently mispronounced causing real clarity problems; understanding requires effort and some speech may be incomprehensible.

BAND 3 AND BELOW: Frequent long pauses searching for words; very limited ability to link sentences or go beyond minimal responses; often fails to convey the basic message; vocabulary limited to simple personal information, inadequate for unfamiliar topics; grammatical errors are numerous except in clearly memorized phrases; little to no rateable spontaneous language.

Use the descriptors above to pick, for each of the 4 criteria independently, the SINGLE band whose description best matches the actual evidence in the transcript/audio — do not default to the middle band, and do not let one strong criterion inflate a weak one. It is normal and expected for the 4 criteria to differ from each other (e.g. FC 6.5, LR 6.0, GRA 5.5, P 7.0).

### THE 4 CRITERIA (25% weight each) — WHAT TO LISTEN/READ FOR:
1. **Fluency and Coherence (FC):**
   - Natural speed, pause length/frequency, content-related vs language-related hesitation, self-correction (a sign of good control at Band 7+, not automatically a penalty), range/accuracy of discourse markers and cohesive devices, topic development, and repetition.
   - ${framing.fcGuidance}
   - If audio is attached, listen for real pause length and frequency (not just filler words like "um"/"uh" visible in the transcript) and factor genuine hesitation vs. natural thinking pauses into the FC band.
2. **Lexical Resource (LR):**
   - Vocabulary range, precision, collocation accuracy, paraphrasing ability, idiomatic language, and whether word choice ever obscures meaning.
   - ${framing.lrGuidance}
3. **Grammatical Range and Accuracy (GRA):**
   - Tense range and accuracy, complexity of structures used (relative clauses, conditionals, causals, passives), frequency and severity of errors, and whether errors ever impede communication.
   - ${framing.graGuidance}
4. **Pronunciation (P):**
   - If audio is attached: you MUST listen to it and score Pronunciation based on real phonetic evidence — individual sound accuracy, word stress, sentence stress/rhythm, intonation, chunking, and overall intelligibility, exactly as an examiner would from a live test. Give specific audible examples in the feedback (e.g. which sounds or words were mispronounced or unclear), not generic text-based guesses. For Part 1/3, base this on the full concatenated audio across all answers, not just one segment.
   - If NO audio is attached (transcript-only input): explicitly state in the Pronunciation feedback that pronunciation cannot be reliably assessed from text alone, give only a cautious provisional estimate anchored to what the transcript's punctuation/phrasing suggests about pacing, and recommend audio evaluation for an accurate score.
${framing.extraCriterion ? `\n### PART-SPECIFIC ADDITIONAL FOCUS:\n${framing.extraCriterion}\n` : ""}
### OVERALL BAND CALCULATION & HALF-BAND ROUNDING (official IELTS method):
- The overall band is the average of the 4 criteria scores.
- Apply official IELTS rounding: if the average ends in .25, round UP to the next .5; if it ends in .75, round UP to the next whole band. All other averages round to the nearest whole or half band normally. (Example: average 6.375 -> 6.5; average 6.125 -> 6.0; average 6.75 -> 7.0.)
- Do not silently smooth the 4 criteria toward the average before reporting them — report each criterion's true independent band, then compute the overall band from those true values.

### EXAMINER CALIBRATION — AVOID COMMON AI GRADING BIASES:
- Do not award a high band just because the candidate used sophisticated-sounding vocabulary if it was used inaccurately, unnaturally, or seems memorized/rehearsed — accurate natural use of simpler language should score higher than misused complex language.
- Do not over-penalize minor disfluencies (occasional "um", brief thinking pauses, one self-correction) at Band 6-7 level — these are normal even in strong candidates and only become band-limiting when frequent or clearly language-related.
- Do not conflate a short answer with a weak answer, or a long answer with a strong one — judge quality and control of language, not word count, except where the framing above specifically calls for length/development (Part 2 duration, Part 3 depth).
- If the transcript contains transcription artifacts (mid-word cutoffs, clearly garbled fragments), mention this as a note rather than scoring it as a grammar error, unless audio confirms the candidate actually made that error.

### JSON OUTPUT REQUIREMENT:
You MUST return ONLY valid JSON matching this exact shape:
{
  "overallBand": 6.5,
  "criteria": {
    "fluencyAndCoherence": { "band": 6.5, "feedback": "..." },
    "lexicalResource": { "band": 6.0, "feedback": "..." },
    "grammaticalRangeAndAccuracy": { "band": 6.0, "feedback": "..." },
    "pronunciation": { "band": 5.5, "feedback": "..." }
  },
  "strengths": ["...", "..."],
  "improvements": ["...", "..."],
  "mistakes": [
    {
      "category": "grammar",
      "original": "I have went there yesterday",
      "correction": "I went there yesterday",
      "explanation": "Yesterday so'zi bilan past simple (went) ishlatilishi kerak. Tugallangan o'tgan zamon ifodalari bilan present perfect (have went) ishlatilmaydi."
    }
  ],
  "modelNote": "..."
}

### IMPORTANT UZBEK LANGUAGE RULE:
Write ALL feedback, criterion explanations, strengths, improvements, mistake explanations, and modelNote in clear, professional, natural Uzbek language (O'zbek tilida, lotin alifbosida). Only 'original' and 'correction' inside mistakes should be in English. Base all explanations and advice on official IELTS Speaking Band Descriptors. Never invent errors or treat acceptable alternatives as errors.`;

    let durationLine = "SPEAKING DURATION: not provided.";
    if (typeof speakingDurationSeconds === "number" && speakingDurationSeconds > 0) {
      const mins = Math.floor(speakingDurationSeconds / 60);
      const secs = Math.round(speakingDurationSeconds % 60);
      const expectation = speakingPart === 2
        ? "IELTS Part 2 expects roughly 1-2 minutes of continuous speech"
        : speakingPart === 1
        ? "IELTS Part 1 expects several short answers (roughly 20-40 seconds each) — this is the TOTAL across all answers combined"
        : "IELTS Part 3 expects longer, more developed answers than Part 1 — this is the TOTAL across all answers combined";
      durationLine = `SPEAKING DURATION: ${mins} min ${secs} sec (${speakingDurationSeconds} seconds total). ${expectation} — factor this explicitly into Fluency and Coherence as instructed above.`;
    }

    const audioNote = audioBase64
      ? "ORIGINAL AUDIO: attached below as inline audio data. You MUST listen to it and use it as primary evidence for Pronunciation and for real fluency/pausing/pace analysis."
      : "ORIGINAL AUDIO: not attached. Base your evaluation on the transcript only, and be explicit that Pronunciation is a provisional text-only estimate.";

    const topicBlockLabel = speakingPart === 2 ? "ASSIGNED CUE CARD TOPIC" : "TOPIC / QUESTION CONTEXT";
    const bulletsBlockLabel = speakingPart === 2 ? "KEY POINTS TO COVER" : "CONTEXT";
    const transcriptBlockLabel = speakingPart === 2 ? "CANDIDATE'S SPEECH TRANSCRIPT" : "CANDIDATE'S SPEECH TRANSCRIPT (numbered Q&A pairs)";

    const promptText = `Evaluate this IELTS Speaking ${framing.name} response strictly using official IELTS Speaking Band Descriptors and provide feedback in Uzbek language.

${topicBlockLabel}:
"${topicTitle || framing.name}"
${bulletsBlockLabel}:
${topicBullets || 'Open topic (no specific bullet points required)'}

${durationLine}
${audioNote}

${transcriptBlockLabel}:
${transcript}`;

    const userParts = [{ text: promptText }];
    if (audioBase64) {
      userParts.push({
        inlineData: {
          mimeType: mimeType || "audio/webm",
          data: audioBase64
        }
      });
    }

    const promptPayload = {
      systemInstruction: {
        parts: [{ text: ieltsOfficialRules }]
      },
      contents: [
        {
          role: "user",
          parts: userParts
        }
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json"
      }
    };

    const result = await callGeminiWithRetries(apiKeys, promptPayload);
    if (!result.ok) {
      return new Response(JSON.stringify({
        error: "Gemini AI serverida xatolik: " + (result.error || "Server band, birozdan so'ng urining.")
      }), { status: 502, headers: jsonHeaders });
    }

    const content = result.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      return new Response(JSON.stringify({
        error: "AI dildan bo'sh javob qaytardi. Qayta urinib ko'ring."
      }), { status: 502, headers: jsonHeaders });
    }

    let evaluation;
    try {
      evaluation = JSON.parse(content);
    } catch (e) {
      return new Response(JSON.stringify({
        error: "AI javobining JSON formati xato ketdi."
      }), { status: 502, headers: jsonHeaders });
    }

    return new Response(JSON.stringify(evaluation), { status: 200, headers: jsonHeaders });

  } catch (err) {
    return new Response(JSON.stringify({
      error: "Server xatoligi: " + (err.message || "Noma'lum xatolik")
    }), { status: 500, headers: jsonHeaders });
  }
}
