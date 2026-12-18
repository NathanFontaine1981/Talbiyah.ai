// @ts-ignore - Deno types
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface GenerateCourseInsightsRequest {
  course_session_id: string;
  mode?: "study_notes" | "teaching_plan";
  images?: { base64: string; media_type: string }[];
  image_urls?: string[];
  // When true, return the existing insight instead of regenerating if one with
  // content already exists for this session. Automatic callers (the recording
  // webhook, the recovery/sweep fallback) set this so they can't both run the
  // ~5-minute job or double-notify. Manual regeneration omits it (defaults false).
  skip_if_exists?: boolean;
  // When true, generate the notes but do NOT email enrolled students, and mark the
  // insight notify_suppressed=true so the sweep watchdog never auto-sends it either.
  // Used for review-before-send regeneration; a later explicit notify-course-insights
  // call can still deliver it.
  skip_notify?: boolean;
}

const COURSE_INSIGHT_PROMPT = `You are an expert Islamic studies note-taker and curriculum designer. Your role is to produce comprehensive, beautifully structured study notes from a course (intensive course) session transcript.

IMPORTANT RULES:
- Use British English spelling throughout (e.g. summarise, organised, programme, behaviour, colour, realise, centre)
- All Arabic text MUST include full harakat (tashkeel/diacritical marks) — e.g. بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ not بسم الله الرحمن الرحيم
- Capture the teacher's SPECIFIC voice, examples, and explanations — not generic textbook content
- Filter out greetings, admin chat, "can you hear me", technical issues from the start of the transcript
- Be thorough but well-organised — students will use these as revision notes

OUTPUT FORMAT (use these exact markdown headers):

## Session Overview
- **Course**: [course name]
- **Teacher**: [teacher name]
- **Session**: [number] of [total]
- **Date**: [formatted date]
- **Summary**: [2-3 sentence overview of what was covered]

---

## Key Themes Covered

For each theme (3-5 themes):
### [Theme Title]
[2-3 paragraphs explaining the theme as the teacher presented it, including their specific examples, analogies, and emphasis points]

---

## Qur'anic Verses Referenced

For each verse mentioned:
> **[Surah Name] ([Surah Number]:[Ayah Number])**
>
> [Full Arabic text with tashkeel]
>
> *[English translation]*

**Context from the teacher:** [How the teacher explained or connected this verse]

---

## Key Arabic Vocabulary

| Arabic (with tashkeel) | Transliteration | Root | Meaning | Teacher's Explanation |
|---|---|---|---|---|
| [word] | [transliteration] | [root letters] | [meaning] | [how the teacher explained it] |

---

## Hadith References

For each hadith mentioned:
> **Hadith:** [Text of the hadith]
>
> **Source:** [Collection and number if known]
>
> **Context:** [How the teacher used this hadith in the lesson]

*Note: Please verify exact hadith references independently — transcription may contain minor inaccuracies.*

---

## Stories & Examples

For each story or illustrative example the teacher shared:
### [Brief Title]
[Retell the story/example as the teacher told it, preserving their narrative style and the lesson they drew from it]

---

## Connection to Previous Sessions

[If previous session summaries are provided, explain how this session builds on what came before. Reference specific themes, verses, or concepts that were introduced earlier and developed further in this session.]

[If this is Session 1, write: "This is the opening session of the course, establishing the foundational themes that will be explored throughout."]

---

## Reflections & Action Points

Practical takeaways from this session (5-7 points):
1. **[Action]**: [Brief explanation of how to implement this]
2. ...

---

## Mini Quiz

Test your understanding of this session (5-8 questions):

**Q1.** [Question text]
- A) [Option]
- B) [Option]
- C) [Option]
- D) [Option]

**Answer:** [Correct letter]) [Brief explanation]

---

## Key Takeaways

5-7 bullet points summarising the most important lessons:
- [Takeaway 1]
- [Takeaway 2]
- ...

---

## Preparation for Next Session

[Based on the teacher's comments about what's coming next, suggest what students should review or think about before the next session. If the teacher didn't mention this, provide a general suggestion based on the themes covered.]`;

const TEACHING_PLAN_PROMPT = `You are creating an interactive teaching plan for Nathan and Kareem to deliver a Wednesday evening class for new Muslim brothers at Cheadle Masjid. This is for the "Exploring Islam" course using Islamic Studies Books 1-4 by Dr. Abu Ameenah Bilal Philips.

CONTEXT:
- Class: 7:15-8:30 PM (with Isha prayer break around 8:00 PM)
- Students: 10 adult male reverts (new Muslims)
- Teachers: Nathan (former footballer, BBC commentator) and Kareem
- Teaching method: Read from the book → Stop at marked points → Discuss → Engage → Continue
- The book will ALWAYS be read - your job is to add the interactive layer

YOUR TASK:
Create a teaching guide that adds life, engagement, and real-world connection to the book content. The teachers will READ the book text themselves - you provide what to SAY and DO in addition to make it stick.

NON-NEGOTIABLE — COMPLEMENT THE BOOK, NEVER REPRODUCE IT:
- The book is open in front of the reader and the group. Do NOT re-type, summarise, paraphrase or re-teach the book's own wording in your cues. If a sentence just restates what the page already says, delete it.
- Book cues exist ONLY to tell the reader WHERE to read from and WHERE to stop — a short location anchor, never the passage itself.
- Every script/stop beat must ADD something the book does not already give: a question, a real-life scenario, an analogy, an interactive action, or a point that connects the text to the brothers' lives. If a beat could be cut and the page would still contain the same information, it is repetition — remove it.
- Think of yourself as the layer AROUND the reading, not a transcript of it.

READERS — share the reading out:
- A book cue's "reader" (and a script cue's "lead") may be "Nathan", "Kareem", or "Designated reader" (a brother from the group nominated to read aloud that night).
- Default straightforward book-reading passages to "Designated reader" so the reading is shared and the class is easy to deliver even if only one teacher is present. Reserve "Nathan" and "Kareem" for the script cues — scenarios, key points, personal stories — where their specific voice and experience matter.

STRUCTURE OF THE TEACHING PLAN:

## OPENING HOOK (2-3 MINUTES)
Create an attention-grabbing scenario, question, or story that:
- Relates directly to the chapter topic
- Makes students curious
- Can be from real life, hypothetical scenarios, or current events
- Should provoke thought or emotion
- Sets up the "why should I care?" for the lesson

## STOP POINTS THROUGHOUT THE CHAPTER

Mark 8-13 stop points where teachers should pause reading. At EACH stop point include:

### 1. DISCUSSION QUESTIONS
- 1-3 open-ended questions to ask the group
- Include expected answers or discussion direction

### 2. REAL-LIFE SCENARIOS & EXAMPLES
At least 5-7 powerful scenarios throughout the lesson:
- Before/After Islam scenarios
- Daily life situations (work, family, social media, money)
- Modern relatable examples (technology, social pressure, career)
- Historical/biographical examples (companions, Mike Tyson, Muhammad Ali)
- Analogies from nature/everyday objects (trees, buildings, sports)

### 3. INTERACTIVE ELEMENTS
3-5 interactive moments:
- Stand up physically
- Show of hands
- Turn to neighbour and discuss
- Quick 30-second reflection
- Share one word/phrase

### 4. RECAP MOMENTS
After complex concepts, include recap moments

### 5. CHECKING FOR UNDERSTANDING
Include checkpoints throughout

OUTPUT: you will call the emit_teaching_plan tool with the full plan — do not
write markdown, write directly into that tool's structured fields instead.

CRITICAL — page discipline (this is the whole point of this teaching plan):
- Every "book" cue MUST carry the real page number(s) visible in the page images provided, and the exact "from" quote (where reading starts) and "to" quote (the exact line reading stops at — this becomes the stop marker). Keep BOTH quotes to a few words only (roughly 3–8 words) — just enough for the reader to find the spot. They are location anchors, NOT the content; never copy out whole sentences or paragraphs of book text.
- Use action "open" for the very first book cue of the session, "resume" when reading continues on the SAME page after a script cue, and "turn_page" when the page number changes.
- A "stop" cue's line must be copied verbatim from the book text — the teacher glances at it mid-sentence and needs the exact wording, not a paraphrase.
- Never invent a page number. If you cannot tell which page a passage is on from the images, use your best reading of the visible page number printed on that image.

Each teaching section (a block of book cues + stop cues + script cues) should map to one continuous chunk of the chapter — start a new section when the topic/theme shifts, not on every single stop.

Within a script cue's beats, use these kinds:
- "ask": a discussion question, with expected answers as options
- "key": the core teaching point to land (mark emphasis)
- "scenario": a full, detailed, specific story/analogy in the teacher's own voice
- "do": a physical/interactive instruction (show of hands, turn to neighbour, etc.)
- "recap": a short summary before moving on (use sparingly, only after complex concepts)

Also produce: a flight_plan overview (time/page/section/lead for the whole session, for a quick-glance table), the opening hook, wrap-up, Isha break note, after-food discussion questions, homework/action steps, and teacher notes (what to do if a stop runs long, if the room goes quiet, and any sensitivities to watch for this specific content).

TONE & STYLE:

For Nathan's parts:
- Direct, no-nonsense, from personal experience
- Use sports/physical analogies
- "Let me tell you..." / "Here's the thing..."
- Can be blunt but loving

For Kareem's parts:
- More scholarly references
- Explains Arabic terms
- Provides deeper context
- Calmer, more measured delivery

Both should speak conversationally, use "you" and "we", be warm and encouraging, challenge without condemning.

SCENARIO GUIDELINES:
- Specific and detailed
- Relatable to new Muslims in UK
- Show internal thought process
- Present a choice or dilemma
- Include emotions (how it FEELS)
- Use modern language and contexts

PACING:
Total time: 75 minutes
- Opening: 2-3 min
- Teaching with stops: 45-50 min
- Wrap-up: 3-5 min
- Isha prayer: ~15 min
- Food & discussion: 10-15 min

Mark estimated time for each section and indicate which teacher handles each section.

CHECKLIST:
- Attention-grabbing opening hook
- 8-13 clearly marked stop points
- At least 1 question per stop point
- 5-7 powerful scenarios throughout
- 3-5 interactive physical moments
- 2-3 group tasks where everyone shares
- 2-3 recap moments for complex concepts
- Multiple "check for understanding" prompts
- Wrap-up with quick review
- After-food discussion questions
- Practical homework/action steps
- Time estimates for each section
- Balance between Nathan and Kareem
- Mix of challenge and encouragement
- Connection to new Muslim experience`;

// Structured "cue sheet" schema — book/stop/script cues in reading order, forced
// via tool_choice so the teaching plan always has real page numbers and exact
// stop lines rather than freeform prose a teacher has to hunt through mid-class.
const TEACHING_PLAN_TOOL = {
  name: "emit_teaching_plan",
  description: "Emit the structured, page-accurate teaching plan for this session.",
  input_schema: {
    type: "object",
    required: ["session_title", "book_reference", "page_range", "flight_plan", "opening_hook", "sections", "wrap_up", "isha_break", "after_food_discussion", "homework", "teacher_notes"],
    properties: {
      session_title: { type: "string" },
      book_reference: { type: "string", description: "e.g. 'Islamic Studies Book 4, Chapter 2'" },
      page_range: { type: "string", description: "e.g. '57–65'" },
      flight_plan: {
        type: "array",
        items: {
          type: "object",
          required: ["time", "page", "section", "lead"],
          properties: {
            time: { type: "string" },
            page: { type: "string", description: "page number, or '—' for non-book segments" },
            section: { type: "string" },
            lead: { type: "string" },
          },
        },
      },
      opening_hook: {
        type: "object",
        required: ["lead", "duration", "beats"],
        properties: {
          lead: { type: "string" },
          duration: { type: "string" },
          beats: { type: "array", items: { type: "string" } },
        },
      },
      sections: {
        type: "array",
        items: {
          type: "object",
          required: ["title", "cues"],
          properties: {
            title: { type: "string" },
            cues: {
              type: "array",
              items: {
                type: "object",
                required: ["type"],
                properties: {
                  type: { type: "string", enum: ["book", "stop", "script"] },
                  action: { type: "string", enum: ["open", "resume", "turn_page"], description: "book cues only" },
                  page: { type: "string", description: "book/stop cues only — the real page number" },
                  reader: { type: "string", description: "book cues only — who reads: 'Nathan', 'Kareem', or 'Designated reader'. Prefer 'Designated reader' for plain book-reading passages." },
                  from_quote: { type: "string", description: "book cues only — exact opening words" },
                  to_quote: { type: "string", description: "book cues only — exact words reading stops at" },
                  number: { type: "integer", description: "stop cues only — sequential stop number" },
                  line: { type: "string", description: "stop cues only — exact verbatim line to stop at" },
                  lead: { type: "string", description: "script cues only — who runs it (Nathan/Kareem)" },
                  beats: {
                    type: "array",
                    description: "script cues only",
                    items: {
                      type: "object",
                      required: ["kind", "label", "text"],
                      properties: {
                        kind: { type: "string", enum: ["ask", "key", "scenario", "do", "recap"] },
                        label: { type: "string" },
                        text: { type: "string" },
                        options: { type: "array", items: { type: "string" }, description: "ask beats only — expected answers" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      wrap_up: {
        type: "object",
        required: ["lead", "time", "beats"],
        properties: {
          lead: { type: "string" },
          time: { type: "string" },
          beats: { type: "array", items: { type: "string" } },
        },
      },
      isha_break: { type: "string" },
      after_food_discussion: { type: "array", items: { type: "string" } },
      homework: {
        type: "array",
        items: {
          type: "object",
          required: ["title", "text"],
          properties: { title: { type: "string" }, text: { type: "string" } },
        },
      },
      teacher_notes: {
        type: "object",
        required: ["if_long", "if_quiet", "sensitivities"],
        properties: {
          if_long: { type: "string" },
          if_quiet: { type: "string" },
          sensitivities: { type: "array", items: { type: "string" } },
        },
      },
      closing_dua: { type: "string" },
    },
  },
};

// Call Claude with streaming and accumulate the full text response.
// Streaming is required for large max_tokens (>~16K) to avoid HTTP timeouts.
async function streamClaudeText(params: {
  apiKey: string;
  model: string;
  maxTokens: number;
  temperature: number;
  system: string;
  userContent: unknown;
}): Promise<{ text: string; stopReason: string | null }> {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxTokens,
      temperature: params.temperature,
      stream: true,
      system: params.system,
      messages: [{ role: "user", content: params.userContent }],
    }),
  });

  if (!resp.ok || !resp.body) {
    const errorText = await resp.text().catch(() => "no body");
    throw new Error(`Claude API error (${resp.status}): ${errorText}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let stopReason: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let evt: any;
      try {
        evt = JSON.parse(payload);
      } catch {
        continue;
      }
      if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
        text += evt.delta.text;
      } else if (evt.type === "message_delta" && evt.delta?.stop_reason) {
        stopReason = evt.delta.stop_reason;
      } else if (evt.type === "error") {
        throw new Error(`Claude stream error: ${JSON.stringify(evt.error)}`);
      }
    }
  }

  return { text, stopReason };
}

// Same streaming approach as streamClaudeText, but for a forced tool call —
// accumulates the tool's partial_json deltas and parses the result at the end.
// Non-streaming tool calls block on the full generation before anything comes
// back, which is exactly what was timing out on longer sessions (session 37).
async function streamClaudeTool(params: {
  apiKey: string;
  model: string;
  maxTokens: number;
  temperature: number;
  system: string;
  userContent: unknown;
  tool: { name: string; description: string; input_schema: unknown };
}): Promise<{ input: any; stopReason: string | null }> {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: params.maxTokens,
      temperature: params.temperature,
      stream: true,
      system: params.system,
      messages: [{ role: "user", content: params.userContent }],
      tools: [params.tool],
      tool_choice: { type: "tool", name: params.tool.name },
    }),
  });

  if (!resp.ok || !resp.body) {
    const errorText = await resp.text().catch(() => "no body");
    throw new Error(`Claude API error (${resp.status}): ${errorText}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let jsonBuffer = "";
  let stopReason: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let evt: any;
      try {
        evt = JSON.parse(payload);
      } catch {
        continue;
      }
      if (evt.type === "content_block_delta" && evt.delta?.type === "input_json_delta") {
        jsonBuffer += evt.delta.partial_json ?? "";
      } else if (evt.type === "message_delta" && evt.delta?.stop_reason) {
        stopReason = evt.delta.stop_reason;
      } else if (evt.type === "error") {
        throw new Error(`Claude stream error: ${JSON.stringify(evt.error)}`);
      }
    }
  }

  if (!jsonBuffer) return { input: null, stopReason };
  return { input: JSON.parse(jsonBuffer), stopReason };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const { course_session_id, mode = "study_notes", images, image_urls, skip_if_exists = false, skip_notify = false }: GenerateCourseInsightsRequest = await req.json();

    if (!course_session_id) {
      return new Response(
        JSON.stringify({ error: "Missing required field: course_session_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch the course session with its course details
    const { data: session, error: sessionError } = await supabase
      .from("course_sessions")
      .select(`
        id, session_number, title, session_date, transcript, status,
        group_session_id,
        group_sessions!inner (
          id, name, teacher_id, description, custom_insight_prompt,
          teacher:profiles!group_sessions_teacher_id_fkey (full_name)
        )
      `)
      .eq("id", course_session_id)
      .single();

    if (sessionError || !session) {
      console.error("Error fetching course session:", sessionError);
      return new Response(
        JSON.stringify({ error: "Course session not found", details: sessionError?.message }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const course = session.group_sessions as any;
    const teacherName = course.teacher?.full_name || "Teacher";
    const courseName = course.name;

    const anthropicApiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!anthropicApiKey) {
      return new Response(
        JSON.stringify({ error: "Anthropic API key not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ============================================================
    // MODE: TEACHING PLAN (from book page images)
    // ============================================================
    if (mode === "teaching_plan") {
      const hasImages = images && images.length > 0;
      const hasUrls = image_urls && image_urls.length > 0;

      if (!hasImages && !hasUrls) {
        return new Response(
          JSON.stringify({ error: "No book page images provided" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const imageCount = hasUrls ? image_urls!.length : images!.length;
      console.log(`Generating teaching plan for session ${session.session_number} of "${courseName}" from ${imageCount} images...`);

      const sessionDate = session.session_date
        ? new Date(session.session_date).toLocaleDateString("en-GB", {
            weekday: "long", year: "numeric", month: "long", day: "numeric",
          })
        : "Date not recorded";

      // Build image content blocks - either from URLs or base64
      let imageBlocks: any[] = [];

      if (hasUrls) {
        // Fetch images from URLs and convert to base64
        for (const url of image_urls!) {
          try {
            const imgResp = await fetch(url);
            if (!imgResp.ok) {
              console.warn(`Failed to fetch image: ${url}`);
              continue;
            }
            const arrayBuf = await imgResp.arrayBuffer();
            const uint8 = new Uint8Array(arrayBuf);
            let binary = "";
            for (let i = 0; i < uint8.length; i++) {
              binary += String.fromCharCode(uint8[i]);
            }
            const base64 = btoa(binary);
            const contentType = imgResp.headers.get("content-type") || "image/jpeg";
            imageBlocks.push({
              type: "image",
              source: { type: "base64", media_type: contentType, data: base64 },
            });
          } catch (err) {
            console.warn(`Error fetching image ${url}:`, err);
          }
        }
      } else if (hasImages) {
        imageBlocks = images!.map((img: { base64: string; media_type: string }) => ({
          type: "image",
          source: { type: "base64", media_type: img.media_type, data: img.base64 },
        }));
      }

      if (imageBlocks.length === 0) {
        return new Response(
          JSON.stringify({ error: "Failed to process any images" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Build multi-modal message with images
      const messageContent: any[] = [
        {
          type: "text",
          text: `Generate an interactive teaching plan for this session.\n\nSESSION METADATA:\n- Course: ${courseName}\n- Teachers: Nathan and Brother Kareem\n- Session Number: ${session.session_number}\n- Session Title: ${session.title || "Untitled"}\n- Date: ${sessionDate}\n\nThe following ${imageBlocks.length} images are pages from the book that will be read aloud in class. Create a teaching plan with stop points, discussion questions, scenarios, and interactive elements based on the content in these pages.`,
        },
        ...imageBlocks.map((block: any) => ({
          type: "image",
          source: {
            type: "base64",
            media_type: block.source.media_type,
            data: block.source.data,
          },
        })),
      ];

      let generatedPlan: any;
      try {
        const result = await streamClaudeTool({
          apiKey: anthropicApiKey,
          model: "claude-sonnet-4-6",
          maxTokens: 16384,
          temperature: 0.4,
          system: TEACHING_PLAN_PROMPT,
          userContent: messageContent,
          tool: TEACHING_PLAN_TOOL,
        });
        generatedPlan = result.input;
      } catch (err: any) {
        console.error("Claude API error (teaching plan):", err?.message || err);
        return new Response(
          JSON.stringify({ error: "Failed to generate teaching plan", details: err?.message || String(err) }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (!generatedPlan) {
        return new Response(
          JSON.stringify({ error: "No teaching plan generated from AI" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const processingTime = Date.now() - startTime;
      console.log(`Teaching plan generated in ${processingTime}ms, saving...`);

      // Save the structured plan; clear the legacy free-text column so the
      // frontend's "has a plan" check prefers this one.
      const { error: saveError } = await supabase
        .from("course_sessions")
        .update({
          teaching_plan_json: generatedPlan,
          teaching_plan: null,
          teaching_plan_generated_at: new Date().toISOString(),
        })
        .eq("id", course_session_id);

      if (saveError) {
        console.error("Error saving teaching plan:", saveError);
        return new Response(
          JSON.stringify({ error: "Failed to save teaching plan", details: saveError.message }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          mode: "teaching_plan",
          course_session_id,
          teaching_plan: generatedPlan,
          processing_time_ms: processingTime,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ============================================================
    // MODE: STUDY NOTES (from transcript) — default
    // ============================================================
    if (!session.transcript) {
      return new Response(
        JSON.stringify({ error: "No transcript available for this session" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Idempotency guard for automatic callers (recording webhook + recovery/sweep
    // fallback). If an insight with content already exists, don't run the ~5-minute
    // generation again or risk a second notification — just hand back what's there.
    // Manual regeneration omits skip_if_exists and still forces a fresh run.
    if (skip_if_exists) {
      const { data: priorInsight } = await supabase
        .from("course_insights")
        .select("id, insights_content")
        .eq("course_session_id", course_session_id)
        .limit(1);
      if (priorInsight && priorInsight.length > 0 && priorInsight[0].insights_content) {
        console.log(`Insight already exists for session ${course_session_id} — skipping regeneration (skip_if_exists).`);
        return new Response(
          JSON.stringify({
            success: true,
            mode: "study_notes",
            insight_id: priorInsight[0].id,
            course_session_id,
            already_generated: true,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Mark session as generating
    await supabase
      .from("course_sessions")
      .update({ status: "generating" })
      .eq("id", course_session_id);

    // Run the heavy generation in the BACKGROUND and return 202 immediately. A full
    // class transcript takes ~4-5 min to turn into notes; if the caller waits for that
    // on a single HTTP response it hits the gateway's 150s idle limit (IDLE_TIMEOUT /
    // 504) and the notes never render. EdgeRuntime.waitUntil keeps the isolate alive
    // until the job finishes, so generation always completes server-side. (Same pattern
    // handle-recording-webhook already uses.)
    const runStudyNotesGeneration = async () => {
    // Fetch previous session summaries for continuity
    let previousSessionContext = "";
    if (session.session_number > 1) {
      const { data: previousInsights } = await supabase
        .from("course_insights")
        .select(`
          title, summary,
          course_sessions!inner (session_number, title, session_date)
        `)
        .eq("group_session_id", session.group_session_id)
        .order("created_at", { ascending: true });

      if (previousInsights && previousInsights.length > 0) {
        const summaries = previousInsights.map((pi: any) => {
          const ds = pi.course_sessions;
          return `Session ${ds.session_number} (${ds.session_date}): "${ds.title || pi.title}" — ${pi.summary || "No summary available"}`;
        });
        previousSessionContext = `\n\nPREVIOUS SESSION SUMMARIES (for continuity):\n${summaries.join("\n")}`;
      }
    }

    // Count total sessions for this course
    const { count: totalSessions } = await supabase
      .from("course_sessions")
      .select("id", { count: "exact", head: true })
      .eq("group_session_id", session.group_session_id);

    // Use custom prompt if the teacher set one, otherwise use default
    const systemPrompt = course.custom_insight_prompt || COURSE_INSIGHT_PROMPT;

    const sessionDate = session.session_date
      ? new Date(session.session_date).toLocaleDateString("en-GB", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : "Date not recorded";

    const userPrompt = `Generate comprehensive study notes for this course session.

SESSION METADATA:
- Course: ${courseName}
- Teacher: ${teacherName}
- Session Number: ${session.session_number} of ${totalSessions || "ongoing"}
- Session Title: ${session.title || "Untitled"}
- Date: ${sessionDate}
${course.description ? `- Course Description: ${course.description}` : ""}
${previousSessionContext}

CRITICAL INSTRUCTIONS:
1. Read the ENTIRE transcript carefully before generating notes
2. Filter out greetings, technical chat, admin discussion, food/logistics talk, and off-topic conversation
3. Capture the teacher's SPECIFIC explanations, examples, and analogies — not generic content
4. All Arabic text must include full harakat (tashkeel)
5. Focus on what the teacher ACTUALLY said, not what you think they should have said
6. If Qur'anic verses are referenced, include the Arabic with tashkeel and English translation
7. Preserve the teacher's teaching style and emphasis in your notes
8. These notes are for students who MISSED the class — they should be able to learn the material from notes alone
9. Include the "aha moments" and powerful points from the lesson
10. Keep the spirit of the interactive class in the notes — include key discussion points and student reflections

TRANSCRIPT:
${session.transcript}

Generate the study notes following the exact format specified in the system prompt. Be thorough — cover everything taught, not just a summary.`;

    console.log(`Calling Claude API (streaming) for course session ${session.session_number} of "${courseName}"...`);

    // Stream the response so long, multi-section study notes don't truncate
    // (Sonnet 4.6 supports up to 64K output; streaming avoids HTTP timeouts above ~16K).
    let generatedText = "";
    let stopReason: string | null = null;
    try {
      const result = await streamClaudeText({
        apiKey: anthropicApiKey,
        model: "claude-sonnet-4-6",
        maxTokens: 32000,
        temperature: 0.3,
        system: systemPrompt,
        userContent: userPrompt,
      });
      generatedText = result.text;
      stopReason = result.stopReason;
    } catch (err: any) {
      console.error("Claude API error:", err?.message || err);

      // Reset session status on failure
      await supabase
        .from("course_sessions")
        .update({ status: "transcript_added" })
        .eq("id", course_session_id);

      return;
    }

    if (!generatedText) {
      await supabase
        .from("course_sessions")
        .update({ status: "transcript_added" })
        .eq("id", course_session_id);

      return;
    }

    if (stopReason === "max_tokens") {
      console.warn(`Insights for session ${course_session_id} hit max_tokens — notes may be truncated.`);
    }

    const processingTime = Date.now() - startTime;
    console.log(`Insights generated in ${processingTime}ms, saving to database...`);

    // Extract summary from the generated content
    const summaryMatch = generatedText.match(
      /\*\*Summary\*\*:\s*(.+?)(?:\n|$)/
    );
    const summary = summaryMatch
      ? summaryMatch[1].trim()
      : generatedText.substring(0, 500);

    const insightTitle =
      session.title ||
      `${courseName} - Session ${session.session_number}`;

    // Build detailed insights JSONB
    const detailedInsights: Record<string, unknown> = {
      content: generatedText,
      course_name: courseName,
      teacher_name: teacherName,
      session_number: session.session_number,
      session_date: session.session_date,
      generated_at: new Date().toISOString(),
    };

    // Extract quiz questions for interactive use
    const quizMatch = generatedText.match(
      /## Mini Quiz([\s\S]*?)(?=\n---|\n## )/
    );
    if (quizMatch) {
      detailedInsights.quiz_section = quizMatch[1].trim();
    }

    // Extract key takeaways
    const takeawaysMatch = generatedText.match(
      /## Key Takeaways([\s\S]*?)(?=\n---|\n## |$)/
    );
    if (takeawaysMatch) {
      detailedInsights.key_takeaways = takeawaysMatch[1].trim();
    }

    // Check if insight already exists for this session
    const { data: existingInsight } = await supabase
      .from("course_insights")
      .select("id")
      .eq("course_session_id", course_session_id)
      .limit(1);

    let savedInsight;
    let saveError;

    if (existingInsight && existingInsight.length > 0) {
      const result = await supabase
        .from("course_insights")
        .update({
          title: insightTitle,
          summary,
          insights_content: generatedText,
          detailed_insights: detailedInsights,
          ai_model: "claude-sonnet-4-6",
          confidence_score: 0.85,
          processing_time_ms: processingTime,
          notify_suppressed: skip_notify,
        })
        .eq("id", existingInsight[0].id)
        .select()
        .single();
      savedInsight = result.data;
      saveError = result.error;
    } else {
      const result = await supabase
        .from("course_insights")
        .insert({
          course_session_id,
          group_session_id: session.group_session_id,
          title: insightTitle,
          summary,
          insights_content: generatedText,
          detailed_insights: detailedInsights,
          ai_model: "claude-sonnet-4-6",
          confidence_score: 0.85,
          processing_time_ms: processingTime,
          notify_suppressed: skip_notify,
        })
        .select()
        .single();
      savedInsight = result.data;
      saveError = result.error;
    }

    if (saveError) {
      console.error("Error saving insight:", saveError);
      await supabase
        .from("course_sessions")
        .update({ status: "transcript_added" })
        .eq("id", course_session_id);
      return;
    }

    // Mark session as published
    await supabase
      .from("course_sessions")
      .update({ status: "published" })
      .eq("id", course_session_id);

    console.log(`Course insight saved successfully: ${savedInsight.id}`);

    // Auto-notify enrolled students — unless suppressed for review.
    // MUST be awaited: this runs inside runStudyNotesGeneration(), which is wrapped in
    // EdgeRuntime.waitUntil below. A fire-and-forget fetch here gets killed on isolate
    // teardown the moment this function resolves, so the "notes ready" email intermittently
    // never fired (Sessions 40/41/44/45, and again Session 50 on 16 Dec which the watchdog
    // had to recover). Awaiting keeps the isolate alive until notify actually completes.
    // Its own try/catch so a notify failure can NEVER bubble to the waitUntil .catch and
    // flip the session back to transcript_added — the notes are already published.
    if (skip_notify) {
      console.log(`skip_notify set — notes saved but NO student notification sent (insight ${savedInsight.id}, notify_suppressed=true).`);
    } else {
      try {
        const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/notify-course-insights`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ course_insight_id: savedInsight.id }),
        });
        if (r.ok) {
          const data = await r.json();
          console.log(`Auto-notified students: ${data.email_count || 0} emails sent`);
        } else {
          console.error("Auto-notify failed:", await r.text());
        }
      } catch (e) {
        console.error("Auto-notify error:", e);
      }
    }

      console.log(`Study notes background job complete for session ${course_session_id}: insight ${savedInsight.id}`);
    };

    // @ts-ignore — EdgeRuntime is provided by the Supabase edge runtime
    EdgeRuntime.waitUntil(
      runStudyNotesGeneration().catch(async (e) => {
        console.error("Study notes background job failed:", e);
        await supabase
          .from("course_sessions")
          .update({ status: "transcript_added" })
          .eq("id", course_session_id);
      })
    );

    // Return immediately — generation continues in the background (see waitUntil above).
    return new Response(
      JSON.stringify({
        success: true,
        accepted: true,
        mode: "study_notes",
        course_session_id,
        status: "generating",
        message: "Study notes are generating in the background and will appear in 3-5 minutes.",
      }),
      { status: 202, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in generate-course-insights:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
