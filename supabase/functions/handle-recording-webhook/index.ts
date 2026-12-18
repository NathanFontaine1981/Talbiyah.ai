// @ts-ignore - Deno types
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getHMSManagementToken } from "../_shared/hms.ts";
import { transcribeWithGemini } from "../_shared/gemini.ts";

// This function handles 100ms webhooks - must be publicly accessible
// Security is handled via x-webhook-secret header validation

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-webhook-secret",
};

/**
 * Constant-time string comparison to prevent timing attacks
 * Returns true if strings are equal
 */
function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

// 100ms webhook event types
interface HMS100msWebhook {
  version: string;
  id: string;
  timestamp: string;
  type: string;
  data: {
    room_id?: string;
    session_id?: string;
    recording_id?: string;
    recording_path?: string;
    recording_presigned_url?: string;
    size?: number;
    duration?: number;
    chat_recording_path?: string;
    chat_recording_presigned_url?: string;
    // Transcript fields - 100ms uses multiple field names
    transcript_path?: string;
    transcript_presigned_url?: string;
    transcript_txt_presigned_url?: string;
    transcript_json_presigned_url?: string;
    transcript_srt_presigned_url?: string;
    // Transcription asset IDs (from transcription.started.success event)
    transcript_json_asset_id?: string;
    transcript_txt_asset_id?: string;
    transcript_srt_asset_id?: string;
    transcription_id?: string;
    // Summary fields
    summary_path?: string;
    summary_presigned_url?: string;
    summary_json_presigned_url?: string;
    summary_json_asset_id?: string;
  };
}

/**
 * Fetch presigned URL for a recording asset by ID
 */
async function getAssetPresignedUrl(assetId: string, hmsToken: string): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.100ms.live/v2/recording-assets/${assetId}/presigned-url`,
      {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${hmsToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (response.ok) {
      const data = await response.json();
      return data.url || null;
    }
    console.error(`Failed to get presigned URL for asset ${assetId}:`, response.status);
    return null;
  } catch (error) {
    console.error(`Error fetching presigned URL for asset ${assetId}:`, error);
    return null;
  }
}

/**
 * Transcribe audio using ElevenLabs Scribe API
 * Best for Arabic/Quran content with mixed Arabic and English
 * For lessons ≤35 minutes (manageable file sizes)
 */
async function transcribeWithElevenLabs(recordingUrl: string, maxFileSizeMB: number = 200): Promise<string | null> {
  const ELEVENLABS_API_KEY = Deno.env.get("ELEVENLABS_API_KEY");

  if (!ELEVENLABS_API_KEY) {
    console.log("ELEVENLABS_API_KEY not configured, skipping ElevenLabs transcription");
    return null;
  }

  try {
    // Check file size first to avoid memory issues
    console.log("Checking recording file size...");
    const headResponse = await fetch(recordingUrl, { method: 'HEAD' });
    const contentLength = parseInt(headResponse.headers.get('content-length') || '0', 10);
    const fileSizeMB = contentLength / (1024 * 1024);

    console.log(`Recording size: ${fileSizeMB.toFixed(1)} MB`);

    if (fileSizeMB > maxFileSizeMB) {
      console.log(`File too large (${fileSizeMB.toFixed(1)}MB > ${maxFileSizeMB}MB), skipping ElevenLabs`);
      return null; // Signal to use AssemblyAI instead
    }

    console.log("Downloading recording for ElevenLabs transcription...");

    // Fetch the recording
    const recordingResponse = await fetch(recordingUrl);
    if (!recordingResponse.ok) {
      console.error("Failed to fetch recording:", recordingResponse.status);
      return null;
    }

    const audioBlob = await recordingResponse.blob();
    console.log("Recording downloaded, size:", audioBlob.size, "bytes");

    // Create form data for ElevenLabs Scribe API
    const formData = new FormData();
    formData.append("file", audioBlob, "recording.mp4");
    formData.append("model_id", "scribe_v1"); // ElevenLabs Scribe model
    // Don't specify language_code to let it auto-detect (handles mixed Arabic/English better)

    console.log("Sending to ElevenLabs Scribe API...");
    const scribeResponse = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: {
        "xi-api-key": ELEVENLABS_API_KEY,
      },
      body: formData,
    });

    if (!scribeResponse.ok) {
      const errorText = await scribeResponse.text();
      console.error("ElevenLabs Scribe API error:", scribeResponse.status, errorText);
      return null;
    }

    const result = await scribeResponse.json();
    const transcriptText = result.text || "";
    console.log("ElevenLabs transcription complete, length:", transcriptText.length);

    return transcriptText;
  } catch (error) {
    console.error("Error with ElevenLabs transcription:", error);
    return null;
  }
}

/**
 * Run a promise in the background AFTER the HTTP response has been returned,
 * using EdgeRuntime.waitUntil where available (keeps the worker alive) and
 * falling back to plain fire-and-forget. Transcription + insight generation
 * take several minutes; they must NOT block the webhook response. 100ms times
 * out waiting for a slow 200 and retries the delivery, which is why immediate
 * note generation was previously unreliable and leaned on the recovery sweep.
 */
function runInBackground(p: Promise<unknown>, label: string): void {
  const guarded = Promise.resolve(p).catch((e) => console.error(`[bg:${label}]`, e));
  // deno-lint-ignore no-explicit-any
  const er = (globalThis as any).EdgeRuntime;
  if (er && typeof er.waitUntil === "function") er.waitUntil(guarded);
}

/**
 * Trigger the course insights pipeline: generate AI study notes from the
 * transcript. Student notification is fired by generate-course-insights itself
 * (fire-and-forget), so we do NOT notify again here — that would double-email.
 * skip_if_exists makes this safe to call from both the webhook and the recovery
 * fallback: whichever runs second returns the existing insight without
 * regenerating or re-notifying.
 */
async function triggerCourseInsightsPipeline(
  courseSessionId: string,
  supabaseUrl: string,
  supabaseServiceKey: string,
): Promise<void> {
  try {
    console.log("Auto-triggering course insight generation for session:", courseSessionId);

    const insightResp = await fetch(`${supabaseUrl}/functions/v1/generate-course-insights`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${supabaseServiceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ course_session_id: courseSessionId, skip_if_exists: true }),
    });

    if (insightResp.ok) {
      const insightData = await insightResp.json();
      console.log(
        insightData.already_generated
          ? `Course insights already existed for ${courseSessionId} — skipped regeneration.`
          : `Course insights generated: ${insightData.insight_id} (students notified by generator).`,
      );
    } else {
      console.error("Failed to generate course insights:", await insightResp.text());
    }
  } catch (err) {
    console.error("Error in course insights pipeline:", err);
  }
}

// Legacy format for backwards compatibility
interface RecordingWebhookPayload {
  room_id: string;
  session_id: string;
  recording_id: string;
  recording_url: string;
  recording_size?: number;
  duration?: number;
  transcript_url?: string;
  metadata?: {
    lesson_id?: string;
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  // Handle GET requests (for 100ms webhook verification)
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ status: "ok", message: "Webhook endpoint is ready" }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  // Log all headers for debugging
  console.log("=== WEBHOOK REQUEST RECEIVED ===");
  console.log("Method:", req.method);
  console.log("URL:", req.url);

  const headersObj: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    headersObj[key] = key.toLowerCase().includes('secret') ? `[PRESENT: ${value.length} chars]` : value;
  });
  console.log("Headers:", JSON.stringify(headersObj, null, 2));

  // Get expected secret from environment variable only (no hardcoded fallback)
  const expectedSecret = Deno.env.get("HMS_WEBHOOK_SECRET");

  if (!expectedSecret) {
    console.error("HMS_WEBHOOK_SECRET environment variable not configured");
    return new Response(
      JSON.stringify({ error: "Server configuration error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Verify webhook secret
  const webhookSecret = req.headers.get("x-webhook-secret");

  if (!webhookSecret) {
    console.error("Missing x-webhook-secret header");
    return new Response(
      JSON.stringify({ error: "Unauthorized", message: "Missing webhook secret" }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Use constant-time comparison to prevent timing attacks
  const secretsMatch = constantTimeCompare(webhookSecret.trim(), expectedSecret.trim());

  if (!secretsMatch) {
    console.error("Invalid webhook secret");
    return new Response(
      JSON.stringify({ error: "Unauthorized", message: "Invalid webhook secret" }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  console.log("Webhook authentication passed");

  try {
    const rawData = await req.json();
    console.log("Received webhook payload:", JSON.stringify(rawData, null, 2));

    // Normalize webhook data - handle both 100ms format and legacy format
    let roomId: string;
    let recordingUrl: string | undefined;
    let recordingSize: number | undefined;
    let durationSeconds: number | undefined;
    let transcriptUrl: string | undefined;

    // Track if this is a transcription event
    let isTranscriptionEvent = false;
    let summaryUrl: string | undefined;

    if (rawData.type && rawData.data) {
      // 100ms webhook format
      const hmsData = rawData as HMS100msWebhook;
      console.log("100ms webhook type:", hmsData.type);

      // Process recording.success, beam.recording.success, transcription.success,
      // transcription.started.success, AND recording.failure events. Recording-failure
      // events are accepted because the parent recording can be flagged failed when
      // the video composite fails — but the audio room-composite sub-asset is often
      // still completed and recoverable.
      const successEvents = ["recording.success", "beam.recording.success", "transcription.success", "transcription.started.success"];
      const failureEvents = ["recording.failure", "beam.recording.failure"];
      const validEvents = [...successEvents, ...failureEvents];
      if (!validEvents.includes(hmsData.type)) {
        console.log("Ignoring event type:", hmsData.type);
        return new Response(
          JSON.stringify({ success: true, message: "Event ignored" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Failure event: try to recover any completed audio sub-asset for the room.
      // We don't have a presigned URL on the payload, so delegate to recover-failed-recording
      // which queries 100ms for the completed room-composite asset and fires the transcribe
      // → insights chain. We need a course_session_id, which we look up below.
      const isRecordingFailure = failureEvents.includes(hmsData.type);
      if (isRecordingFailure) {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const supabase = createClient(supabaseUrl, supabaseServiceKey);
        const failedRoomId = hmsData.data.room_id || "";
        if (failedRoomId) {
          const { data: cs } = await supabase
            .from("course_sessions")
            .select("id")
            .eq("room_id", failedRoomId)
            .single();
          if (cs?.id) {
            console.log("Recording failure event — invoking recover-failed-recording for course_session:", cs.id);
            // Fire-and-forget; recover-failed-recording responds 200 quickly and runs transcribe-url in background
            fetch(`${supabaseUrl}/functions/v1/recover-failed-recording`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${supabaseServiceKey}` },
              body: JSON.stringify({ course_session_id: cs.id }),
            }).catch((e) => console.error("recover-failed-recording invocation error:", e));
          } else {
            console.log("Recording failure event — no course_session matched room_id:", failedRoomId);
          }
        }
        return new Response(
          JSON.stringify({ success: true, message: "Recording failure handed off to recovery" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      isTranscriptionEvent = hmsData.type === "transcription.success" || hmsData.type === "transcription.started.success";
      roomId = hmsData.data.room_id || "";
      recordingUrl = hmsData.data.recording_presigned_url;
      recordingSize = hmsData.data.size;
      durationSeconds = hmsData.data.duration;

      // Check all possible transcript URL fields (100ms uses different field names)
      transcriptUrl = hmsData.data.transcript_json_presigned_url ||
                      hmsData.data.transcript_txt_presigned_url ||
                      hmsData.data.transcript_presigned_url;

      // Check all possible summary URL fields
      summaryUrl = hmsData.data.summary_json_presigned_url ||
                   hmsData.data.summary_presigned_url;

      // Store session_id for later use if room_id lookup fails
      const sessionId = hmsData.data.session_id;

      // If transcription event has asset IDs instead of presigned URLs, fetch them
      if (isTranscriptionEvent && !transcriptUrl) {
        const transcriptAssetId = hmsData.data.transcript_json_asset_id || hmsData.data.transcript_txt_asset_id;
        const summaryAssetId = hmsData.data.summary_json_asset_id;

        if (transcriptAssetId || summaryAssetId) {
          console.log("Transcription event has asset IDs, fetching presigned URLs...");
          try {
            const hmsToken = await getHMSManagementToken();

            if (transcriptAssetId && !transcriptUrl) {
              transcriptUrl = await getAssetPresignedUrl(transcriptAssetId, hmsToken) || undefined;
              console.log("Got transcript URL from asset ID:", !!transcriptUrl);
            }

            if (summaryAssetId && !summaryUrl) {
              summaryUrl = await getAssetPresignedUrl(summaryAssetId, hmsToken) || undefined;
              console.log("Got summary URL from asset ID:", !!summaryUrl);
            }
          } catch (err) {
            console.error("Error fetching presigned URLs from asset IDs:", err);
          }
        }
      }

      console.log("Event details:", {
        type: hmsData.type,
        room_id: roomId,
        session_id: sessionId,
        has_recording: !!recordingUrl,
        has_transcript: !!transcriptUrl,
        has_summary: !!summaryUrl,
        transcript_url_source: hmsData.data.transcript_json_presigned_url ? 'json' :
                               hmsData.data.transcript_txt_presigned_url ? 'txt' :
                               hmsData.data.transcript_presigned_url ? 'generic' :
                               hmsData.data.transcript_json_asset_id ? 'json_asset' :
                               hmsData.data.transcript_txt_asset_id ? 'txt_asset' : 'none',
      });
    } else {
      // Legacy format
      const legacyData = rawData as RecordingWebhookPayload;
      roomId = legacyData.room_id;
      recordingUrl = legacyData.recording_url;
      recordingSize = legacyData.recording_size;
      durationSeconds = legacyData.duration;
      transcriptUrl = legacyData.transcript_url;
    }

    if (!roomId) {
      console.error("No room_id in webhook data");
      return new Response(
        JSON.stringify({ error: "Missing room_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Processing recording for room:", roomId);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Find lesson by 100ms room_id - include tier info and independent teacher flags
    const { data: lesson, error: lessonError } = await supabase
      .from("lessons")
      .select("id, subject_id, teacher_id, learner_id, scheduled_time, duration_minutes, status, lesson_tier, free_insights_trial, is_independent, insights_addon")
      .eq("100ms_room_id", roomId)
      .single();

    // If lesson found, only mark it completed once its scheduled window has actually
    // ended. A recording webhook fired by an accidental early join must NOT complete
    // (and thereby lock students out of) an upcoming lesson. The teacher's explicit
    // "End Class" remains the primary completion path; this is just the backstop.
    if (lesson && lesson.status !== "completed") {
      const scheduledEndMs = new Date(lesson.scheduled_time).getTime() + (lesson.duration_minutes ?? 0) * 60_000;
      const windowEnded = Date.now() >= scheduledEndMs;
      const isCancelled = typeof lesson.status === "string" && lesson.status.startsWith("cancelled");
      if (windowEnded && !isCancelled) {
        console.log("Marking lesson as completed:", lesson.id);
        await supabase
          .from("lessons")
          .update({ status: "completed" })
          .eq("id", lesson.id);
      } else {
        console.log(`Not auto-completing lesson ${lesson.id} (windowEnded=${windowEnded}, status=${lesson.status}) — leaving room open for re-join`);
      }
    }

    if (lessonError || !lesson) {
      console.log("No lesson found for room_id:", roomId, "- checking course_sessions...");

      // Check if this is a course session room
      const { data: courseSession, error: courseError } = await supabase
        .from("course_sessions")
        .select("id, group_session_id, session_number, title, room_id, live_status, status")
        .eq("room_id", roomId)
        .single();

      if (courseSession) {
        console.log("Found course session:", courseSession.id, "session #", courseSession.session_number);

        if (isTranscriptionEvent || transcriptUrl) {
          // Transcription event - save transcript to course session
          let courseTranscriptText = "";

          if (transcriptUrl) {
            try {
              const transcriptResponse = await fetch(transcriptUrl);
              if (transcriptResponse.ok) {
                const contentType = transcriptResponse.headers.get('content-type') || '';

                if (contentType.includes('application/json') || transcriptUrl.includes('.json')) {
                  const transcriptData = await transcriptResponse.json();
                  if (Array.isArray(transcriptData)) {
                    courseTranscriptText = transcriptData.map((seg: any) => {
                      const speaker = seg.speaker_name || seg.peer_name || 'Speaker';
                      const text = seg.text || seg.transcript || '';
                      return `${speaker}: ${text}`;
                    }).join('\n');
                  } else if (Array.isArray(transcriptData.words)) {
                    // 100ms word-level transcript {words:[{word,name,...}]}: flatten to
                    // speaker-grouped plain text. Without this branch it falls through to
                    // JSON.stringify below, dumping ~20x the bytes into `transcript`, and
                    // generate-course-insights then times out on the oversized input
                    // (root cause of session #49 study notes not rendering, 9 Dec 2026).
                    let flat = '';
                    let curSpeaker = '';
                    for (const w of transcriptData.words) {
                      const spk = w?.name || w?.speaker_name || w?.peer_name || 'Speaker';
                      if (spk !== curSpeaker) { flat += (flat ? '\n' : '') + `${spk}:`; curSpeaker = spk; }
                      flat += (typeof w?.word === 'string' ? w.word : '');
                    }
                    courseTranscriptText = flat.trim();
                  } else if (transcriptData.transcript) {
                    courseTranscriptText = transcriptData.transcript;
                  } else if (transcriptData.text) {
                    courseTranscriptText = transcriptData.text;
                  } else if (typeof transcriptData === 'string') {
                    courseTranscriptText = transcriptData;
                  } else {
                    courseTranscriptText = JSON.stringify(transcriptData);
                  }
                } else {
                  courseTranscriptText = await transcriptResponse.text();
                }

                console.log("Course transcript fetched, length:", courseTranscriptText.length);
              }
            } catch (e) {
              console.error("Error fetching course transcript:", e);
            }
          }

          if (courseTranscriptText.length > 100) {
            await supabase
              .from("course_sessions")
              .update({
                transcript: courseTranscriptText,
                transcript_source: '100ms',
                status: 'transcript_added',
                updated_at: new Date().toISOString(),
              })
              .eq("id", courseSession.id);

            console.log("Course session transcript saved, status -> transcript_added");

            // Insight generation takes minutes — run it in the background so the
            // webhook returns 200 immediately (see runInBackground).
            runInBackground(
              triggerCourseInsightsPipeline(courseSession.id, supabaseUrl, supabaseServiceKey),
              `course-transcript:${courseSession.id}`,
            );
          }
        } else if (recordingUrl) {
          // Recording event - save recording URL and mark ended
          const recordingExpiresAt = new Date();
          recordingExpiresAt.setDate(recordingExpiresAt.getDate() + 7);

          await supabase
            .from("course_sessions")
            .update({
              recording_url: recordingUrl,
              recording_asset_id: (rawData as HMS100msWebhook).data?.recording_id || null,
              recording_expires_at: recordingExpiresAt.toISOString(),
              live_status: 'ended',
              status: 'recording',
              updated_at: new Date().toISOString(),
            })
            .eq("id", courseSession.id);

          console.log("Course session recording saved, live_status -> ended, status -> recording");

          // Transcription (Gemini → ElevenLabs) + insight generation take several
          // minutes. Run the whole chain in the BACKGROUND and let the webhook
          // return 200 now, so 100ms doesn't time out and retry the delivery.
          const bgRecordingUrl = recordingUrl;
          runInBackground((async () => {
            console.log("Auto-transcribing course session recording (background)...");
            let courseAutoTranscript = await transcribeWithGemini(bgRecordingUrl, null);
            let courseTranscriptSource = 'gemini';
            if (!courseAutoTranscript) {
              courseAutoTranscript = await transcribeWithElevenLabs(bgRecordingUrl);
              courseTranscriptSource = 'elevenlabs';
            }

            if (courseAutoTranscript && courseAutoTranscript.length > 100) {
              console.log("Course auto-transcription successful, length:", courseAutoTranscript.length);

              await supabase
                .from("course_sessions")
                .update({
                  transcript: courseAutoTranscript,
                  transcript_source: courseTranscriptSource,
                  status: 'transcript_added',
                  updated_at: new Date().toISOString(),
                })
                .eq("id", courseSession.id);

              await triggerCourseInsightsPipeline(courseSession.id, supabaseUrl, supabaseServiceKey);
            } else {
              console.log("Course auto-transcription failed or too short, skipping insight generation");
            }
          })(), `course-recording:${courseSession.id}`);
        }

        return new Response(
          JSON.stringify({
            success: true,
            course_session_id: courseSession.id,
            message: "Course session webhook processed",
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Neither lesson nor course session found
      console.error("No lesson or course session found for room_id:", roomId);
      return new Response(
        JSON.stringify({
          success: true,
          message: "Webhook received but no matching lesson or course session found (OK for test webhooks)"
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Determine what to generate based on tier and independent teacher status
    // Premium tier OR free_insights_trial gets full features
    // Independent teachers: only if insights_addon is true
    // Standard tier (legacy billing) gets no insights or recording saved
    // Default to premium behavior if tier not set (backwards compatibility)
    const lessonTier = lesson.lesson_tier || 'premium';
    const freeInsightsTrial = lesson.free_insights_trial || false;
    const isIndependent = lesson.is_independent || false;
    const hasInsightsAddon = lesson.insights_addon || false;

    const shouldGenerateInsights = isIndependent
      ? hasInsightsAddon  // Independent: only generate if addon purchased
      : (lessonTier === 'premium' || freeInsightsTrial === true);

    // Always save recording for independent teachers (they use the platform for video)
    const shouldSaveRecording = isIndependent
      ? true
      : (lessonTier === 'premium' || freeInsightsTrial === true);

    console.log("Tier-based processing:", {
      lesson_id: lesson.id,
      lesson_tier: lessonTier,
      free_insights_trial: freeInsightsTrial,
      is_independent: isIndependent,
      insights_addon: hasInsightsAddon,
      shouldGenerateInsights,
      shouldSaveRecording,
    });

    // Calculate expiry date (7 days from now for presigned URL)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    // Update lesson - only save recording URL for Premium tier or free trial
    console.log("Updating lesson with recording:", {
      lesson_id: lesson.id,
      recording_url: shouldSaveRecording ? recordingUrl?.substring(0, 50) + "..." : "SKIPPED (standard tier)",
      expires_at: expiresAt.toISOString(),
      has_transcript: !!transcriptUrl,
    });

    const updateData: Record<string, any> = {};

    // Only mark the lesson completed once its scheduled window has actually
    // ended. A recording webhook can fire from an accidental/early join (the
    // teacher joining at the wrong local time and leaving), which finalizes a
    // short recording — that must NOT complete (and lock the student out of) an
    // upcoming lesson. The teacher's explicit "End Class" stays the primary
    // completion path; this mirrors the guard above for the recording-save path.
    const recScheduledEndMs = new Date(lesson.scheduled_time).getTime() + (lesson.duration_minutes ?? 0) * 60_000;
    const recWindowEnded = Date.now() >= recScheduledEndMs;
    const recIsCancelled = typeof lesson.status === "string" && lesson.status.startsWith("cancelled");
    if (recWindowEnded && !recIsCancelled) {
      updateData.status = "completed";
    } else {
      console.log(`Recording received but not completing lesson ${lesson.id} (windowEnded=${recWindowEnded}, status=${lesson.status}) — leaving room open for re-join`);
    }

    // Only save recording URL for Premium tier or free trial
    if (shouldSaveRecording && recordingUrl) {
      updateData.recording_url = recordingUrl;
      updateData.recording_expires_at = expiresAt.toISOString();
    }

    const { error: updateError } = Object.keys(updateData).length > 0
      ? await supabase
          .from("lessons")
          .update(updateData)
          .eq("id", lesson.id)
      : { error: null };

    if (updateError) {
      console.error("Error updating lesson with recording:", updateError);
      return new Response(
        JSON.stringify({
          error: "Failed to update lesson with recording",
          details: updateError.message,
          code: updateError.code,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log("Lesson updated with recording URL:", lesson.id);

    // Get subject and learner info for insight generation
    const { data: subject } = await supabase
      .from("subjects")
      .select("name")
      .eq("id", lesson.subject_id)
      .single();

    const { data: learner } = await supabase
      .from("learners")
      .select("name")
      .eq("id", lesson.learner_id)
      .single();

    const { data: teacher } = await supabase
      .from("teacher_profiles")
      .select("profiles!teacher_profiles_user_id_fkey(full_name)")
      .eq("id", lesson.teacher_id)
      .single();

    const teacherName = (teacher?.profiles as any)?.full_name || "Teacher";
    const subjectName = subject?.name || "Lesson";
    const learnerName = learner?.name || "Student";

    // Extract session_id for potential transcript API lookup
    const sessionId = (rawData as HMS100msWebhook).data?.session_id;

    // If no transcript URL in webhook, try to fetch from 100ms API (for recording.success events)
    if (!transcriptUrl && !isTranscriptionEvent && sessionId) {
      console.log("No transcript in webhook, attempting to fetch from 100ms API for session:", sessionId);

      try {
        const hmsToken = await getHMSManagementToken();

        // Query specifically for transcript assets (avoids pagination issues)
        console.log("Fetching transcript assets with type filter...");
        const transcriptResponse = await fetch(
          `https://api.100ms.live/v2/recording-assets?session_id=${sessionId}&type=transcript`,
          {
            headers: {
              'Authorization': `Bearer ${hmsToken}`,
              'Content-Type': 'application/json',
            },
          }
        );

        if (transcriptResponse.ok) {
          const transcriptData = await transcriptResponse.json();
          console.log("Found", transcriptData.data?.length || 0, "transcript assets for session");

          // Find transcript assets (prefer JSON, then TXT)
          const transcriptAsset = transcriptData.data?.find((asset: any) =>
            asset.status === 'completed' && asset.metadata?.output_mode === 'json'
          ) || transcriptData.data?.find((asset: any) =>
            asset.status === 'completed' && asset.metadata?.output_mode === 'txt'
          ) || transcriptData.data?.find((asset: any) =>
            asset.status === 'completed'
          );

          if (transcriptAsset) {
            console.log("Found transcript asset:", transcriptAsset.id, "type:", transcriptAsset.metadata?.output_mode);

            // Get presigned URL for transcript
            const presignResponse = await fetch(
              `https://api.100ms.live/v2/recording-assets/${transcriptAsset.id}/presigned-url`,
              {
                method: 'GET',
                headers: {
                  'Authorization': `Bearer ${hmsToken}`,
                  'Content-Type': 'application/json',
                },
              }
            );

            if (presignResponse.ok) {
              const presignData = await presignResponse.json();
              transcriptUrl = presignData.url;
              console.log("Got presigned URL for transcript");
            }
          } else {
            console.log("No completed transcript assets found yet");
          }
        } else {
          console.log("Could not fetch transcript assets:", transcriptResponse.status);
        }

        // Query specifically for summary assets (separate query to avoid pagination)
        if (!summaryUrl) {
          console.log("Fetching summary assets with type filter...");
          const summaryResponse = await fetch(
            `https://api.100ms.live/v2/recording-assets?session_id=${sessionId}&type=summary`,
            {
              headers: {
                'Authorization': `Bearer ${hmsToken}`,
                'Content-Type': 'application/json',
              },
            }
          );

          if (summaryResponse.ok) {
            const summaryData = await summaryResponse.json();
            console.log("Found", summaryData.data?.length || 0, "summary assets for session");

            const summaryAsset = summaryData.data?.find((asset: any) =>
              asset.status === 'completed'
            );

            if (summaryAsset) {
              console.log("Found summary asset:", summaryAsset.id);

              const presignResponse = await fetch(
                `https://api.100ms.live/v2/recording-assets/${summaryAsset.id}/presigned-url`,
                {
                  method: 'GET',
                  headers: {
                    'Authorization': `Bearer ${hmsToken}`,
                    'Content-Type': 'application/json',
                  },
                }
              );

              if (presignResponse.ok) {
                const presignData = await presignResponse.json();
                summaryUrl = presignData.url;
                console.log("Got presigned URL for summary");
              }
            } else {
              console.log("No completed summary assets found yet");
            }
          }
        }
      } catch (apiError) {
        console.error("Error fetching from 100ms API:", apiError);
      }
    }

    // If transcript is available (from webhook or API fetch), generate AI insights
    let transcriptText = "";

    if (transcriptUrl || isTranscriptionEvent) {
      console.log("Using 100ms transcript...");

      try {
        // Fetch transcript text from 100ms
        if (transcriptUrl) {
          console.log("Fetching transcript from URL...");
          const transcriptResponse = await fetch(transcriptUrl);
          if (transcriptResponse.ok) {
            // Try to parse as JSON first, fall back to text
            const contentType = transcriptResponse.headers.get('content-type') || '';
            let transcriptData: any;

            if (contentType.includes('application/json') || transcriptUrl.includes('.json')) {
              transcriptData = await transcriptResponse.json();
              // Extract text from 100ms JSON transcript format
              if (Array.isArray(transcriptData)) {
                // Array of transcript segments with speaker info
                transcriptText = transcriptData.map((seg: any) => {
                  const speaker = seg.speaker_name || seg.peer_name || 'Speaker';
                  const text = seg.text || seg.transcript || '';
                  return `${speaker}: ${text}`;
                }).join('\n');
              } else if (Array.isArray(transcriptData.words)) {
                // 100ms word-level transcript {words:[{word,name,...}]}: flatten to
                // speaker-grouped plain text (otherwise the raw JSON.stringify below
                // bloats the transcript ~20x and insight generation times out).
                let flat = '';
                let curSpeaker = '';
                for (const w of transcriptData.words) {
                  const spk = w?.name || w?.speaker_name || w?.peer_name || 'Speaker';
                  if (spk !== curSpeaker) { flat += (flat ? '\n' : '') + `${spk}:`; curSpeaker = spk; }
                  flat += (typeof w?.word === 'string' ? w.word : '');
                }
                transcriptText = flat.trim();
              } else if (transcriptData.transcript) {
                transcriptText = transcriptData.transcript;
              } else if (transcriptData.text) {
                transcriptText = transcriptData.text;
              } else if (typeof transcriptData === 'string') {
                transcriptText = transcriptData;
              } else {
                // Last resort - stringify
                transcriptText = JSON.stringify(transcriptData);
              }
            } else {
              // Plain text transcript
              transcriptText = await transcriptResponse.text();
            }

            console.log("Fetched 100ms transcript, length:", transcriptText.length);
          } else {
            console.error("Failed to fetch transcript:", transcriptResponse.status);
          }
        }

        // For Arabic/Quran content, use specialized transcription
        // 100ms transcription doesn't handle Arabic/Quran recitation well
        const subjectLower = subjectName.toLowerCase();
        const isArabicContent = subjectLower.includes('quran') || subjectLower.includes('qur') ||
                                subjectLower.includes('arabic') || subjectLower.includes('tajweed') ||
                                subjectLower.includes('tajwid') || subjectLower.includes('hifz');

        // ElevenLabs buffers the whole file into memory, so it's still only
        // safe for lessons under ~35min. Gemini streams the upload, so it
        // handles any length itself (with its own internal safety cap).
        const isLongLesson = lesson.duration_minutes && lesson.duration_minutes > 35;

        if (isArabicContent && recordingUrl) {
          console.log("Arabic/Quran content detected - using Gemini as PRIMARY transcription...");
          let arabicPrimaryTranscript = await transcribeWithGemini(recordingUrl, lesson.duration_minutes);
          if (!arabicPrimaryTranscript && !isLongLesson) {
            console.log("Gemini failed or empty, trying ElevenLabs...");
            arabicPrimaryTranscript = await transcribeWithElevenLabs(recordingUrl);
          }
          if (arabicPrimaryTranscript && arabicPrimaryTranscript.length > 100) {
            console.log("Using specialized Arabic transcript, length:", arabicPrimaryTranscript.length);
            transcriptText = arabicPrimaryTranscript;
          } else {
            console.log("No specialized Arabic transcript available, falling back to 100ms transcript");
          }
        }

        // Also fetch summary if available
        let summaryText = "";
        if (summaryUrl) {
          try {
            console.log("Fetching summary from URL...");
            const summaryResponse = await fetch(summaryUrl);
            if (summaryResponse.ok) {
              const summaryData = await summaryResponse.json();
              // Handle 100ms summary format with sections
              if (summaryData.sections && Array.isArray(summaryData.sections)) {
                summaryText = summaryData.sections.map((section: any) =>
                  `## ${section.title}\n${section.content || section.bullets?.join('\n- ') || ''}`
                ).join('\n\n');
              } else {
                summaryText = summaryData.summary || summaryData.text || JSON.stringify(summaryData);
              }
              console.log("Fetched summary, length:", summaryText.length);
            }
          } catch (e) {
            console.log("Could not fetch summary:", e);
          }
        }

        // Combine transcript and summary for richer context
        let fullTranscript = summaryText
          ? `SUMMARY:\n${summaryText}\n\nFULL TRANSCRIPT:\n${transcriptText}`
          : transcriptText;

        // Truncate if too long (Claude has 200k token limit, ~4 chars per token)
        const maxChars = 400000;
        if (fullTranscript.length > maxChars) {
          console.log(`Transcript too long (${fullTranscript.length} chars), truncating to ${maxChars} chars`);
          fullTranscript = fullTranscript.substring(0, maxChars) +
            "\n\n[... remainder of transcript truncated for processing ...]";
        }

        if (fullTranscript.length > 100 && shouldGenerateInsights) {
          console.log("Calling generate-lesson-insights function, transcript length:", fullTranscript.length);

          // Determine metadata based on subject type
          const metadata: any = {
            teacher_name: teacherName,
            student_names: [learnerName],
            lesson_date: new Date(lesson.scheduled_time).toLocaleDateString('en-GB', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            }),
            duration_minutes: lesson.duration_minutes,
          };

          // For Quran lessons, try to extract surah info from transcript or use defaults
          const subjectLower = subjectName.toLowerCase();
          if (subjectLower.includes('quran') || subjectLower.includes('qur')) {
            // Default values - could be enhanced with AI extraction later
            metadata.surah_name = "Quran";
            metadata.surah_number = 1;
            metadata.ayah_range = "1-7";
          }

          // Call the generate-lesson-insights function
          const insightResponse = await fetch(`${supabaseUrl}/functions/v1/generate-lesson-insights`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${supabaseServiceKey}`,
            },
            body: JSON.stringify({
              lesson_id: lesson.id,
              transcript: fullTranscript,
              subject: subjectName,
              metadata: metadata,
            }),
          });

          if (insightResponse.ok) {
            const insightResult = await insightResponse.json();
            console.log("AI insights generated successfully:", insightResult.insight_id);

            // Update the insight with learner_id for proper filtering
            await supabase
              .from("lesson_insights")
              .update({ learner_id: lesson.learner_id })
              .eq("lesson_id", lesson.id);
          } else {
            const errorText = await insightResponse.text();
            console.error("Failed to generate AI insights:", errorText);
            // Fall through to create basic insight
          }
        } else if (shouldGenerateInsights) {
          console.log("Transcript too short for AI insights, will create basic insight");
        } else {
          console.log("Standard tier lesson - skipping insight generation");
        }
      } catch (error) {
        console.error("Error processing transcript:", error);
        // Continue to create basic insight
      }
    }

    // If no 100ms transcript available, use specialized transcription for Arabic/Quran
    if (!transcriptText && recordingUrl && shouldGenerateInsights) {
      const subjectLower = subjectName.toLowerCase();
      const isArabicContent = subjectLower.includes('quran') || subjectLower.includes('qur') ||
                              subjectLower.includes('arabic') || subjectLower.includes('tajweed') ||
                              subjectLower.includes('tajwid') || subjectLower.includes('hifz');

      // ElevenLabs buffers the whole file into memory, so it's still only
      // safe for lessons under ~35min. Gemini streams the upload, so it
      // handles any length itself (with its own internal safety cap).
      const isLongLesson = lesson.duration_minutes && lesson.duration_minutes > 35;

      if (isArabicContent) {
        console.log("No 100ms transcript available, trying Gemini for Arabic content...");
        let arabicTranscript: string | null = await transcribeWithGemini(recordingUrl, lesson.duration_minutes);
        if (!arabicTranscript && !isLongLesson) {
          console.log("Gemini failed or empty, trying ElevenLabs...");
          arabicTranscript = await transcribeWithElevenLabs(recordingUrl);
        }

        if (arabicTranscript && arabicTranscript.length > 100) {
          console.log("Got specialized transcript, length:", arabicTranscript.length);
          transcriptText = arabicTranscript;

          // Generate insights with Whisper transcript
          const metadata: any = {
            teacher_name: teacherName,
            student_names: [learnerName],
            lesson_date: new Date(lesson.scheduled_time).toLocaleDateString('en-GB', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            }),
            duration_minutes: lesson.duration_minutes,
            surah_name: "Quran",
            surah_number: 1,
            ayah_range: "1-7",
          };

          const insightResponse = await fetch(`${supabaseUrl}/functions/v1/generate-lesson-insights`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${supabaseServiceKey}`,
            },
            body: JSON.stringify({
              lesson_id: lesson.id,
              transcript: arabicTranscript,
              subject: subjectName,
              metadata: metadata,
            }),
          });

          if (insightResponse.ok) {
            const insightResult = await insightResponse.json();
            console.log("AI insights generated from specialized transcript:", insightResult.insight_id);

            await supabase
              .from("lesson_insights")
              .update({ learner_id: lesson.learner_id })
              .eq("lesson_id", lesson.id);
          } else {
            const errorText = await insightResponse.text();
            console.error("Failed to generate AI insights from specialized transcription:", errorText);
          }
        }
      }
    }

    // Check if insight was created - if not, create a basic one
    // Use limit(1) instead of .single() to avoid errors when duplicates exist
    const { data: existingInsights } = await supabase
      .from("lesson_insights")
      .select("id")
      .eq("lesson_id", lesson.id)
      .limit(1);

    const existingInsight = existingInsights && existingInsights.length > 0 ? existingInsights[0] : null;

    // Only create basic insight for Premium tier or free trial
    if (!existingInsight && shouldGenerateInsights) {
      console.log("No AI insight created, generating basic insight...");

      // Use upsert with lesson_id to prevent race condition duplicates
      const { error: insightError } = await supabase
        .from("lesson_insights")
        .insert({
          lesson_id: lesson.id,
          subject_id: lesson.subject_id,
          teacher_id: lesson.teacher_id,
          learner_id: lesson.learner_id,
          insight_type: "subject_specific",
          title: `${subjectName} Session Summary`,
          summary: `A ${lesson.duration_minutes} minute ${subjectName} session was completed with ${learnerName}. Recording is available for review.`,
          key_topics: ["Session completed", "Recording available"],
          areas_of_strength: ["Completed session"],
          areas_for_improvement: ["Review recording for detailed feedback"],
          recommendations: ["Continue from where you left off in the next session"],
          student_participation_score: 80,
          ai_model: "auto_generated",
          confidence_score: 0.7,
        });

      if (insightError) {
        console.error("Error creating basic insight:", insightError);

        // Send admin alert for failed insight generation
        try {
          const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
          if (RESEND_API_KEY) {
            await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                "Authorization": `Bearer ${RESEND_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from: "Talbiyah <alerts@talbiyah.ai>",
                to: ["contact@talbiyah.ai"],
                subject: `⚠️ Lesson Insights Failed - ${learnerName}`,
                html: `
                  <h2>Lesson Insights Generation Failed</h2>
                  <p>A lesson recording was received but insights could not be generated.</p>
                  <ul>
                    <li><strong>Student:</strong> ${learnerName}</li>
                    <li><strong>Teacher:</strong> ${teacherName}</li>
                    <li><strong>Subject:</strong> ${subjectName}</li>
                    <li><strong>Lesson ID:</strong> ${lesson.id}</li>
                    <li><strong>Scheduled:</strong> ${new Date(lesson.scheduled_time).toLocaleString('en-GB')}</li>
                    <li><strong>Error:</strong> ${insightError.message}</li>
                  </ul>
                  <p>Please check the lesson manually in the admin panel.</p>
                `,
              }),
            });
            console.log("Admin alert sent for failed insight generation");
          }
        } catch (alertError) {
          console.error("Failed to send admin alert:", alertError);
        }
      } else {
        console.log("Basic insight created for lesson:", lesson.id);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        lesson_id: lesson.id,
        recording_saved: true,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error: unknown) {
    console.error("Error handling recording webhook:", error);
    const errorMessage = error instanceof Error ? error.message : "Internal server error";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
