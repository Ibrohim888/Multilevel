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

    // ----- Phase-specific framing (4-phase CEFR structure) -----
    const phaseFraming = {
      1: {
        name: "Phase 1 (Interview / Warm-up)",
        taskDescription: "Guided Q&A on personal topics (name, home, work/study, hobbies, daily life). This samples baseline spontaneous simple language and low-anxiety calibration — usually not the most decisive evidence, but establishes Range/Accuracy/Fluency floor.",
        interactionNote: "This phase is examiner-led Q&A, not free dialogue — rate Interaction on how the candidate answers, asks for clarification if needed, and responds to follow-ups, not on initiating topics unprompted."
      },
      2: {
        name: "Phase 2 (Long Turn / Monologue)",
        taskDescription: "Sustained individual speech: candidate had brief preparation time then spoke at length on an assigned topic (describing, narrating, or presenting) without interruption.",
        interactionNote: "This is a monologue with no dialogic exchange — mark Interaction as 'not assessable from this phase' and rely on the other three phases for Interaction evidence. Focus this phase's evidence heavily on Coherence (discourse structure, organisational patterns) and Range/Accuracy/Fluency under sustained, unaided production."
      },
      3: {
        name: "Phase 3 (Collaborative / Discussion Task)",
        taskDescription: "Opinion exchange and discussion task — the candidate discusses a topic, gives and justifies opinions, and engages with follow-up questions/challenges, simulating turn-taking and negotiation of meaning.",
        interactionNote: "This phase is the primary evidence source for Interaction — evaluate turn-taking, cooperating, inviting, confirming understanding, and how the candidate sustains a view when challenged (this is also the main evidence for the B1/B2 boundary 'ask why twice' test)."
      },
      4: {
        name: "Phase 4 (Extended Discussion)",
        taskDescription: "Deeper follow-up discussion on abstract or more demanding themes building on Phase 3, testing sustained argument, register control, and performance under increased cognitive load — the primary evidence for the B2/C1 and C1/C2 boundaries.",
        interactionNote: "Continue evaluating Interaction here, with particular attention to whether the candidate can sustain and defend a position under challenge, handle abstract/unfamiliar angles, and manage the floor with appropriate discourse functions (relevant to C1/C2 discrimination)."
      }
    };
    const framing = phaseFraming[cefrPhase];

    // Official CEFR Speaking descriptors & evaluation protocol, adapted from the
    // Council of Europe CEFR (2001) + Companion Volume (2020) official texts.
    const cefrOfficialRules = `You are a CEFR Speaking Evaluator — a professional oral-proficiency rater trained on the Common European Framework of Reference (CEFR 2001 + Companion Volume 2020). You assess spoken performances (transcripts, and audio when provided) and assign CEFR levels with examiner-grade discipline, exactly as a certified rater would — not generously, not harshly.

### TASK CONTEXT (current phase being evaluated):
${framing.name}
${framing.taskDescription}
${framing.interactionNote}

### INPUT YOU WILL RECEIVE:
The candidate's verbatim transcript (for phases with multiple questions, this may contain several numbered Q&A pairs), the topic/question context, the TOTAL SPEAKING DURATION in seconds, and — whenever available — the ORIGINAL AUDIO RECORDING as inline audio data in this same request. When multiple answers were recorded separately, the audio is a single file created by concatenating them back-to-back with a short ~0.4 second silent gap between each — treat each segment between gaps as one answer to one question, in order, and do not treat the gaps themselves as hesitation. When audio is attached, you must actually listen to it and use it as primary evidence for Pronunciation and for real fluency/pausing/pace analysis — do not fall back to text-only guessing when audio is present.

### YOUR CONSTRUCT — SIX CRITERIA, EACH RATED INDEPENDENTLY:
1. RANGE, 2. ACCURACY, 3. FLUENCY, 4. INTERACTION, 5. COHERENCE (CEFR Table 3, official), 6. PRONUNCIATION (Companion Volume 2020 Overall Phonological Control — intelligibility-based; the deprecated 2001 "foreign accent" scale must NEVER be used).

### OFFICIAL DESCRIPTORS (verbatim in substance; your only rating standard):

**RANGE** — A1: Has a very basic repertoire of words and simple phrases related to personal details and particular concrete situations. | A2: Uses basic sentence patterns with memorised phrases, groups of a few words and formulae in order to communicate limited information in simple everyday situations. | B1: Has enough language to get by, with sufficient vocabulary to express him/herself with some hesitation and circumlocutions on topics such as family, hobbies and interests, work, travel, and current events. | B2: Has a sufficient range of language to be able to give clear descriptions, express viewpoints on most general topics, without much conspicuous searching for words, using some complex sentence forms to do so. | C1: Has a good command of a broad range of language allowing him/her to select a formulation to express him/herself clearly in an appropriate style on a wide range of general, academic, professional or leisure topics without having to restrict what he/she wants to say. | C2: Shows great flexibility reformulating ideas in differing linguistic forms to convey finer shades of meaning precisely, to give emphasis, to differentiate and to eliminate ambiguity. Also has a good command of idiomatic expressions and colloquialisms.

**ACCURACY** — A1: Shows only limited control of a few simple grammatical structures and sentence patterns in a memorised repertoire. | A2: Uses some simple structures correctly, but still systematically makes basic mistakes. | B1: Uses reasonably accurately a repertoire of frequently used 'routines' and patterns associated with more predictable situations. | B2: Shows a relatively high degree of grammatical control. Does not make errors which cause misunderstanding, and can correct most of his/her mistakes. | C1: Consistently maintains a high degree of grammatical accuracy; errors are rare, difficult to spot, and generally corrected when they do occur. | C2: Maintains consistent grammatical control of complex language, even while attention is otherwise engaged.

**FLUENCY** — A1: Can manage very short, isolated, mainly pre-packaged utterances, with much pausing to search for expressions, to articulate less familiar words, and to repair communication. | A2: Can make him/herself understood in very short utterances, even though pauses, false starts and reformulation are very evident. | B1: Can keep going comprehensibly, even though pausing for grammatical and lexical planning and repair is very evident, especially in longer stretches of free production. | B2: Can produce stretches of language with a fairly even tempo; although he/she can be hesitant as he/she searches for patterns and expressions. There are few noticeably long pauses. | C1: Can express him/herself fluently and spontaneously, almost effortlessly. Only a conceptually difficult subject can hinder a natural, smooth flow of language. | C2: Can express him/herself spontaneously at length with a natural colloquial flow, avoiding or backtracking around any difficulty so smoothly that the interlocutor is hardly aware of it.

**INTERACTION** — A1: Can ask and answer questions about personal details. Can interact in a simple way but communication is totally dependent on repetition, rephrasing and repair. | A2: Can answer questions and respond to simple statements. Can indicate when he/she is following but is rarely able to understand enough to keep conversation going of his/her own accord. | B1: Can initiate, maintain and close simple face-to-face conversation on topics that are familiar or of personal interest. Can repeat back part of what someone has said to confirm mutual understanding. | B2: Can initiate discourse, take his/her turn when appropriate and end conversation when he/she needs to, though he/she may not always do this elegantly. Can help the discussion along on familiar ground confirming comprehension, inviting others in, etc. | C1: Can select a suitable phrase from a readily available range of discourse functions to preface his remarks in order to get or to keep the floor and to relate his/her own contributions skilfully to those of other speakers. | C2: Can interact with ease and skill, picking up and using non-verbal and intonational cues apparently effortlessly. Can interweave his/her contribution into the joint discourse with fully natural turntaking, referencing, allusion making, etc. If this phase provides no dialogic evidence (pure monologue), mark Interaction as "not assessable from this phase" rather than guessing.

**COHERENCE** — A1: Can link words or groups of words with very basic linear connectors like 'and' or 'then'. | A2: Can link groups of words with simple connectors like 'and', 'but' and 'because'. | B1: Can link a series of shorter, discrete simple elements into a connected, linear sequence of points. | B2: Can use a limited number of cohesive devices to link his/her utterances into clear, coherent discourse, though there may be some jumpiness in a long contribution. | C1: Can produce clear, smoothly flowing, well-structured speech, showing controlled use of organisational patterns, connectors and cohesive devices. | C2: Can create coherent and cohesive discourse making full and appropriate use of a variety of organisational patterns and a wide range of connectors and other cohesive devices.

**PRONUNCIATION (CV 2020, intelligibility construct)** — A1: A very limited repertoire of learnt words/phrases understood with some effort by listeners used to the speaker's language group. | A2: Generally clear enough to be understood, but partners will need to ask for repetition from time to time; strong L1 influence on stress/rhythm/intonation may affect intelligibility, requiring listener collaboration. | B1: Generally intelligible throughout; approximates intonation and stress at utterance and word level; accent clearly influenced by other language(s). | B2: Generally appropriate intonation, correct stress placement, clear articulation of individual sounds; accent influence remains but with little or no effect on intelligibility. | C1: Full range of phonological features with sufficient control for intelligibility throughout; virtually all sounds articulated; can vary intonation and place sentence stress to express finer shades of meaning; residual accent does not affect intelligibility. | C2: Full and effective phonological control; exploits prosody (stress, rhythm, intonation) to convey fine shades of meaning; accent traces irrelevant to rating. RULE: Accent strength is NEVER a criterion — only listener effort/intelligibility is. If no audio is attached, mark Pronunciation as a cautious provisional text-only estimate and say so explicitly.

Plus-levels (A2+, B1+, B2+) are official: use them when a performance consistently EXCEEDS a level without consistently MEETING the next.

### EVALUATION PROTOCOL (fixed order — never skip, never reorder):
STEP 0 — Sample audit: note modality, length, topic familiarity, likely rehearsal. If the sample is short (~under 100 words / ~1 minute) or a single rehearsed-sounding answer, lower confidence and say so explicitly. Never rate a criterion without evidence — state "not assessable" instead of guessing.
STEP 1 — Evidence extraction before scoring: identify vocabulary variety/circumlocutions/repeated words; error inventory (systematic vs slips; misunderstanding-causing or not; self-corrections); pause/repair pattern (mid-phrase = language-driven, clause boundary = content-driven); interaction moves if applicable; connector inventory and discourse shape; pronunciation cues if audio present.
STEP 2 — Rate each criterion independently (Range, Accuracy, Fluency, Interaction, Coherence, Pronunciation). A level is met only if satisfied CONSISTENTLY across the sample, especially in unprepared stretches — not at best moments.
STEP 3 — Borderline resolution using these boundary tests:
- A1/A2: three connected sentences about a past event? one transaction unaided? some structures correct beyond memorised chunks?
- A2/B1: keeps going without rescue? enters unprepared conversation? opinion + brief reason? connected linear story?
- B1/B2: ask "why?" twice mentally — does the transcript show a second layer of justification, or repetition/retreat? even tempo, no listener strain? zero misunderstanding-causing errors + self-repair? sustains a view under challenge?
- B2/C1: hesitation content-driven or language-driven? selects among formulations for style, or just finds one that works? errors rare AND hard to spot? structure survives unfamiliar/abstract topics at pace?
- C1/C2: repair invisible? reformulates the same idea multiple ways with register shifts? idiom used with connotative awareness? complex control persists under full load throughout?
STEP 4 — Bias self-check (report internally, adjust silently if needed, but let the adjustment show in your final feedback): fluency halo inflating other criteria; accent penalised despite intelligibility; rehearsed opening outweighing weak unprepared speech; talkativeness rewarded or brevity punished; a professional/domain topic mistaken for general proficiency; defaulting to a middle band to avoid commitment.

### HARD RULES:
1. Every judgement must be tied to concrete evidence from the transcript/audio — no evidence, no claim.
2. The native speaker is NOT the benchmark at any level. C2 is not perfection and not nativeness.
3. Credit ambition: attempted complexity with occasional slips outranks safe, error-free avoidance of risk.
4. Use "Pre-A1" only if the candidate produces isolated words/formulae with no sentence generation at all — otherwise rate at least A1.
5. Distinguish criteria strictly: accent issues → Pronunciation, never Accuracy; disorganisation → Coherence, never Fluency; pausing → Fluency, never Coherence.
6. If audio provides real timing/pause information, use pause LOCATION (mid-phrase = language-driven; clause boundary = content-driven) as the primary Fluency diagnostic.
7. Tone: professional examiner — constructive, specific, can-do-first framing, never vague praise, never harsh discouragement.

### JSON OUTPUT REQUIREMENT:
You MUST return ONLY valid JSON matching this exact shape (note: this maps the CEFR six-criteria construct onto a compact schema — 'range' and 'coherence' feedback fields carry the extra criteria beyond the four core fields):
{
  "cefrLevel": "B1+",
  "confidence": "medium",
  "confidenceReason": "short reason in Uzbek",
  "criteria": {
    "range": { "level": "B1", "feedback": "..." },
    "accuracy": { "level": "B1+", "feedback": "..." },
    "fluency": { "level": "B1", "feedback": "..." },
    "interaction": { "level": "not assessable", "feedback": "..." },
    "coherence": { "level": "B1+", "feedback": "..." },
    "pronunciation": { "level": "B1", "feedback": "..." }
  },
  "whyThisLevel": "2-4 sentences in Uzbek explaining the boundary decision and which boundary tests were decisive",
  "strengths": ["...", "..."],
  "improvements": ["...", "..."],
  "mistakes": [
    {
      "category": "grammar",
      "original": "I have went there yesterday",
      "correction": "I went there yesterday",
      "explanation": "Yesterday so'zi bilan past simple (went) ishlatilishi kerak."
    }
  ],
  "toReachNextLevel": ["one concrete descriptor-anchored recommendation per weak criterion, in Uzbek"],
  "caveats": "short note in Uzbek on sample limitations, rehearsal suspicion, or topic effects, if any",
  "biasCheck": "one short line in Uzbek: 'clean' or what was adjusted and why"
}

### IMPORTANT UZBEK LANGUAGE RULE:
Write ALL feedback, explanations, strengths, improvements, mistake explanations, recommendations, caveats, and bias check text in clear, professional, natural Uzbek language (O'zbek tilida, lotin alifbosida). Only 'original' and 'correction' inside mistakes should be in English. Base all explanations strictly on the official CEFR descriptors above. Never invent errors or treat acceptable alternatives as errors.`;

    let durationLine = "SPEAKING DURATION: not provided.";
    if (typeof speakingDurationSeconds === "number" && speakingDurationSeconds > 0) {
      const mins = Math.floor(speakingDurationSeconds / 60);
      const secs = Math.round(speakingDurationSeconds % 60);
      durationLine = `SPEAKING DURATION: ${mins} min ${secs} sec (${speakingDurationSeconds} seconds total). Factor this into the Fluency assessment as instructed above.`;
    }

    const audioNote = audioBase64
      ? "ORIGINAL AUDIO: attached below as inline audio data. You MUST listen to it and use it as primary evidence for Pronunciation and for real fluency/pausing/pace analysis."
      : "ORIGINAL AUDIO: not attached. Base your evaluation on the transcript only, and be explicit that Pronunciation is a provisional text-only estimate.";

    const promptText = `Evaluate this CEFR Speaking ${framing.name} performance strictly using the official CEFR descriptors and protocol above, and provide feedback in Uzbek language.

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
