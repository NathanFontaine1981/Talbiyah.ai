import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkRateLimit, getClientIP, rateLimitResponse, RATE_LIMITS } from "../_shared/rateLimit.ts";
import { corsHeaders, securityHeaders } from "../_shared/cors.ts";

const responseHeaders = {
  ...corsHeaders,
  ...securityHeaders,
};

// Lesson times are stored as UTC. Bookings are made against UK wall-clock time,
// so every lesson notification shows the UK "booked" time plus the recipient's
// own local time (e.g. a teacher in Egypt sees both 11:30 London and 13:30 Cairo).
// Previously times were formatted with no `timeZone` option, so on the UTC server
// they rendered as UTC — e.g. an 11:00 UK booking showed as "10:00". This mirrors
// the dual-timezone display already used on the admin Sessions page.
const UK_TZ = "Europe/London";

// Lesson notification types whose `data.scheduled_time` should be rendered in
// both UK and the recipient's local timezone.
const LESSON_TIME_TYPES = new Set<NotificationType>([
  "lesson_reminder_1h",
  "lesson_time_changed",
  "lesson_cancelled",
  "lesson_acknowledged",
  "lesson_declined",
  "teacher_new_booking",
  "student_booking_confirmation",
]);

// Friendly city label from an IANA zone: "Africa/Cairo" -> "Cairo".
function tzCity(tz?: string | null): string {
  const t = tz && tz.length ? tz : UK_TZ;
  const city = t.includes("/") ? t.split("/").pop()! : t;
  return city.replace(/_/g, " ");
}

// "Sat, 28 Jun 2026 · 11:30" rendered in the given zone.
function fmtDateTimeInZone(value: string | number | Date, tz: string): string {
  const d = value instanceof Date ? value : new Date(value);
  const date = d.toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: tz,
  });
  const time = d.toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", timeZone: tz,
  });
  return `${date} · ${time}`;
}

// "11:30 (London)" rendered in the given zone.
function fmtTimeInZone(value: string | number | Date, tz: string): string {
  const d = value instanceof Date ? value : new Date(value);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
  return `${time} (${tzCity(tz)})`;
}

// True when two zones show the same wall-clock for this instant (e.g. a UK
// recipient) so we don't print a redundant "your local time" line.
function sameWallClock(value: string | number | Date, a: string, b: string): boolean {
  return fmtDateTimeInZone(value, a) === fmtDateTimeInZone(value, b);
}

// HTML rows showing the UK booked time and, when different, the recipient's
// local time. Used inside the coloured "lesson details" boxes.
function dualTimeRows(value: string, recipientTz?: string | null, color = "#047857"): string {
  const ukRow = `<p style="margin: 0 0 8px 0; color: ${color};">🇬🇧 Booked time (UK): <strong>${fmtDateTimeInZone(value, UK_TZ)} (${tzCity(UK_TZ)})</strong></p>`;
  if (!recipientTz || sameWallClock(value, UK_TZ, recipientTz)) return ukRow;
  const localRow = `<p style="margin: 0 0 8px 0; color: ${color};">📍 Your local time: <strong>${fmtDateTimeInZone(value, recipientTz)} (${tzCity(recipientTz)})</strong></p>`;
  return `${ukRow}\n              ${localRow}`;
}

// Resolve the recipient's IANA timezone: use the one passed by the caller, else
// look it up from profiles by email (service role). Falls back to null (UK only).
async function resolveRecipientTimeZone(email: string, provided?: string | null): Promise<string | null> {
  if (provided && provided.length) return provided;
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return null;
    const admin = createClient(supabaseUrl, serviceKey);
    const { data } = await admin.from("profiles").select("timezone").eq("email", email).maybeSingle();
    return data?.timezone ?? null;
  } catch (e) {
    console.error("Timezone lookup failed:", e);
    return null;
  }
}

// Sanitize string to prevent XSS in HTML emails
function sanitizeForHtml(str: string | undefined | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

// Validate email format
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

type NotificationType =
  | "lesson_reminder_1h"
  | "lesson_time_changed"
  | "lesson_cancelled"
  | "teacher_message"
  | "tier_promotion"
  | "tier_eligible_for_review"
  | "lesson_acknowledged"
  | "lesson_declined"
  | "teacher_application_received"
  | "teacher_application_acknowledgement"
  | "teacher_application_declined"
  | "referral_reward"
  | "hours_transferred"
  | "teacher_new_booking"
  | "teacher_approved"
  | "welcome"
  | "credit_purchase_confirmation"
  | "student_booking_confirmation"
  | "admin_new_signup"
  | "lesson_insight_ready"
  | "admin_notification"
  | "custom";

interface NotificationPayload {
  type: NotificationType;
  recipient_email: string;
  recipient_name: string;
  data: any;
  subject?: string;
  html?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: responseHeaders });
  }

  // Check if this is an internal call (service role key)
  const authHeader = req.headers.get('Authorization') || '';
  const isServiceRole = authHeader.includes('service_role') ||
    authHeader.includes(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'NEVER_MATCH');

  // Rate limiting: 5 emails per hour per IP (skip for internal service calls)
  if (!isServiceRole) {
    const clientIP = getClientIP(req);
    const rateLimitResult = checkRateLimit(clientIP, RATE_LIMITS.EMAIL);
    if (!rateLimitResult.allowed) {
      return rateLimitResponse(rateLimitResult, responseHeaders);
    }
  }

  try {
    console.log(`📧 send-notification-email called (internal: ${isServiceRole})`);

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      console.error("❌ RESEND_API_KEY not configured");
      throw new Error("RESEND_API_KEY not configured");
    }

    const payload: NotificationPayload = await req.json();
    console.log(`📧 Email type: ${payload.type}, recipient: ${payload.recipient_email}`);

    // Validate required fields
    if (!payload.type || !payload.recipient_email || !payload.recipient_name) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { ...responseHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate email format
    if (!isValidEmail(payload.recipient_email)) {
      return new Response(
        JSON.stringify({ error: "Invalid email format" }),
        { status: 400, headers: { ...responseHeaders, "Content-Type": "application/json" } }
      );
    }

    // Sanitize recipient name to prevent XSS
    payload.recipient_name = sanitizeForHtml(payload.recipient_name);

    // For lesson notifications, resolve the recipient's timezone so the template
    // can show both the UK booked time and the recipient's local time.
    if (LESSON_TIME_TYPES.has(payload.type)) {
      const tz = await resolveRecipientTimeZone(
        payload.recipient_email,
        payload.data?.recipient_timezone,
      );
      payload.data = { ...(payload.data ?? {}), recipient_timezone: tz };
    }

    console.log("Sending notification email:", payload.type);

    let emailContent: { subject: string; html: string };

    switch (payload.type) {
      case "lesson_reminder_1h":
        emailContent = getLessonReminderEmail(payload);
        break;
      case "lesson_time_changed":
        emailContent = getLessonTimeChangedEmail(payload);
        break;
      case "lesson_cancelled":
        emailContent = getLessonCancelledEmail(payload);
        break;
      case "teacher_message":
        emailContent = getTeacherMessageEmail(payload);
        break;
      case "tier_promotion":
        emailContent = getTierPromotionEmail(payload);
        break;
      case "tier_eligible_for_review":
        emailContent = getTierEligibleEmail(payload);
        break;
      case "lesson_acknowledged":
        emailContent = getLessonAcknowledgedEmail(payload);
        break;
      case "lesson_declined":
        emailContent = getLessonDeclinedEmail(payload);
        break;
      case "teacher_application_received":
        emailContent = getTeacherApplicationEmail(payload);
        break;
      case "teacher_application_acknowledgement":
        emailContent = getTeacherApplicationAckEmail(payload);
        break;
      case "teacher_application_declined":
        emailContent = getTeacherApplicationDeclinedEmail(payload);
        break;
      case "referral_reward":
        emailContent = getReferralRewardEmail(payload);
        break;
      case "hours_transferred":
        emailContent = getHoursTransferredEmail(payload);
        break;
      case "teacher_new_booking":
        emailContent = getTeacherNewBookingEmail(payload);
        break;
      case "teacher_approved":
        emailContent = getTeacherApprovedEmail(payload);
        break;
      case "welcome":
        emailContent = getWelcomeEmail(payload);
        break;
      case "credit_purchase_confirmation":
        emailContent = getCreditPurchaseEmail(payload);
        break;
      case "student_booking_confirmation":
        emailContent = getStudentBookingConfirmationEmail(payload);
        break;
      case "admin_new_signup":
        emailContent = getAdminNewSignupEmail(payload);
        break;
      case "lesson_insight_ready":
        emailContent = getLessonInsightReadyEmail(payload);
        break;
      case "admin_notification":
        emailContent = getAdminNotificationEmail(payload);
        break;
      case "custom":
        if (!payload.subject || !payload.html) {
          throw new Error("Custom email type requires subject and html fields");
        }
        emailContent = { subject: payload.subject, html: payload.html };
        break;
      default:
        throw new Error(`Unknown notification type: ${payload.type}`);
    }

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: "Talbiyah.ai <contact@talbiyah.ai>",
        to: [payload.recipient_email],
        reply_to: "contact@talbiyah.ai",
        subject: emailContent.subject,
        html: emailContent.html,
      }),
    });

    if (!emailResponse.ok) {
      const errorText = await emailResponse.text();
      throw new Error(`Failed to send email: ${errorText}`);
    }

    const result = await emailResponse.json();
    console.log("Notification email sent successfully:", result);

    return new Response(
      JSON.stringify({ success: true, email_id: result.id }),
      {
        status: 200,
        headers: { ...responseHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    // Log detailed error server-side
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error sending notification email:", errorMessage);

    // Return detailed error for debugging (can be made generic in production)
    return new Response(
      JSON.stringify({
        error: "Failed to send notification",
        details: errorMessage,
        hint: errorMessage.includes("RESEND_API_KEY")
          ? "Check that RESEND_API_KEY is set in Supabase Edge Function secrets"
          : errorMessage.includes("domain") || errorMessage.includes("403")
          ? "Check that the domain is verified in Resend and the from email is authorized"
          : undefined
      }),
      {
        status: 500,
        headers: { ...responseHeaders, "Content-Type": "application/json" },
      }
    );
  }
});

function getLessonReminderEmail(payload: NotificationPayload) {
  const { teacher_name, subject, scheduled_time, lesson_url, recipient_timezone } = payload.data;
  const displayTz = recipient_timezone || UK_TZ;
  const formattedTime = fmtTimeInZone(scheduled_time, displayTz);

  return {
    subject: `⏰ Reminder: Your lesson with ${teacher_name} starts in 1 hour!`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #f59e0b 0%, #ef4444 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">⏰</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Your Lesson Starts in 1 Hour!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Get ready for class</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #f59e0b;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              This is a friendly reminder that your lesson with <strong>${teacher_name}</strong> starts at <strong style="color: #f59e0b;">${formattedTime}</strong>.
            </p>

            <div style="background: #fffbeb; border-radius: 8px; padding: 16px; margin: 16px 0;">
              ${dualTimeRows(scheduled_time, recipient_timezone, '#92400e')}
            </div>

            <div style="background: #fef3c7; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #92400e; font-size: 16px;">📝 Pre-Lesson Checklist:</h3>
              <ul style="margin: 0; padding-left: 20px; color: #78350f;">
                <li style="margin-bottom: 8px;">Test your camera and microphone</li>
                <li style="margin-bottom: 8px;">Find a quiet space with good lighting</li>
                <li style="margin-bottom: 8px;">Check your internet connection</li>
                <li style="margin-bottom: 8px;">Have your materials ready (Quran, notebook)</li>
                <li>Join 5 minutes early</li>
              </ul>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${lesson_url}" style="display: inline-block; background: linear-gradient(135deg, #f59e0b 0%, #ef4444 100%); color: white; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-weight: 600; font-size: 18px;">
              Join Lesson Now
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getLessonTimeChangedEmail(payload: NotificationPayload) {
  const { teacher_name, old_time, new_time, subject, recipient_timezone } = payload.data;

  return {
    subject: `⚠️ Lesson Time Changed - ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #f59e0b 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 48px; margin-bottom: 10px;">⚠️</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Lesson Time Changed</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 16px; margin: 0;">Your lesson has been rescheduled</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #f59e0b;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px;">
              Your lesson with <strong>${teacher_name}</strong> has been rescheduled.
            </p>

            <div style="background: #fee2e2; border-radius: 8px; padding: 16px; margin: 16px 0;">
              <p style="margin: 0 0 8px 0; color: #991b1b; font-size: 14px; font-weight: 600;">PREVIOUS TIME:</p>
              ${dualTimeRows(old_time, recipient_timezone, '#7f1d1d')}
            </div>

            <div style="background: #d1fae5; border-radius: 8px; padding: 16px; margin: 16px 0;">
              <p style="margin: 0 0 8px 0; color: #065f46; font-size: 14px; font-weight: 600;">NEW TIME:</p>
              ${dualTimeRows(new_time, recipient_timezone, '#064e3b')}
            </div>

            <p style="margin: 20px 0 0 0; color: #64748b; font-size: 14px;">
              Subject: <strong>${subject}</strong>
            </p>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/dashboard" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View in Dashboard
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getLessonCancelledEmail(payload: NotificationPayload) {
  const { teacher_name, scheduled_time, subject, reason, recipient_timezone } = payload.data;

  return {
    subject: `❌ Lesson Cancelled - ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #ef4444 0%, #991b1b 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 48px; margin-bottom: 10px;">❌</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Lesson Cancelled</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 16px; margin: 0;">We apologize for the inconvenience</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #ef4444;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px;">
              We're sorry to inform you that your lesson with <strong>${teacher_name}</strong> has been cancelled.
            </p>

            <div style="background: #fee2e2; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <p style="margin: 0 0 8px 0; color: #991b1b; font-size: 14px; font-weight: 600;">CANCELLED LESSON:</p>
              <p style="margin: 0 0 8px 0; color: #7f1d1d; font-size: 16px;"><strong>${subject}</strong></p>
              ${dualTimeRows(scheduled_time, recipient_timezone, '#7f1d1d')}
            </div>

            ${reason ? `
            <div style="background: #f1f5f9; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0 0 8px 0; color: #475569; font-size: 14px; font-weight: 600;">REASON:</p>
              <p style="margin: 0; color: #334155; font-size: 14px;">${reason}</p>
            </div>
            ` : ''}

            <div style="background: #dbeafe; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #1e40af; font-size: 16px;">💳 Refund Information</h3>
              <p style="margin: 0; color: #1e3a8a; font-size: 14px; line-height: 1.6;">
                Your lesson credit has been automatically refunded to your account. You can use it to book another lesson at any time.
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teachers" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Book Another Lesson
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherMessageEmail(payload: NotificationPayload) {
  const { teacher_name, message_preview, lesson_subject } = payload.data;

  return {
    subject: `💬 New Message from ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 48px; margin-bottom: 10px;">💬</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">New Message from Your Teacher</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 16px; margin: 0;">${teacher_name} sent you a message</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #8b5cf6;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px;">
              Your teacher <strong>${teacher_name}</strong> has sent you a message regarding your <strong>${lesson_subject}</strong> lesson.
            </p>

            <div style="background: #f5f3ff; border-left: 4px solid #8b5cf6; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <p style="margin: 0 0 8px 0; color: #5b21b6; font-size: 14px; font-weight: 600;">MESSAGE PREVIEW:</p>
              <p style="margin: 0; color: #6b21a8; font-size: 15px; line-height: 1.6; font-style: italic;">"${message_preview}"</p>
            </div>

            <div style="background: #dbeafe; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #1e40af; font-size: 14px; line-height: 1.6;">
                💡 <strong>Tip:</strong> Responding promptly to your teacher's messages helps maintain a productive learning relationship and ensures you don't miss any important lesson information.
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/dashboard" style="display: inline-block; background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Read & Reply
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTierPromotionEmail(payload: NotificationPayload) {
  const { new_tier_name, new_tier_icon, hourly_rate } = payload.data;

  return {
    subject: `🎉 Congratulations! You've been promoted to ${new_tier_name}!`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #f59e0b 0%, #10b981 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">${new_tier_icon}</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">You've Been Promoted!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Welcome to ${new_tier_name} tier</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              MashAllah! Your dedication and hard work have paid off. You have been promoted to <strong>${new_tier_name}</strong> tier on Talbiyah.ai!
            </p>

            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #065f46; font-size: 16px;">🌟 Your New Benefits:</h3>
              <ul style="margin: 0; padding-left: 20px; color: #047857;">
                <li style="margin-bottom: 8px;">Higher hourly rate: <strong>£${hourly_rate}/hour</strong></li>
                <li style="margin-bottom: 8px;">Increased visibility to students</li>
                <li style="margin-bottom: 8px;">Priority in search results</li>
                <li>Access to premium teaching tools</li>
              </ul>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teacher/tiers" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Your Tier Dashboard
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTierEligibleEmail(payload: NotificationPayload) {
  const { eligible_tier_name, hours_taught, average_rating } = payload.data;

  return {
    subject: `📊 You're eligible for ${eligible_tier_name} tier!`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #8b5cf6 0%, #f59e0b 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">📊</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Tier Upgrade Pending Review</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">You've hit the metrics for ${eligible_tier_name}!</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #8b5cf6;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Great news! Based on your teaching performance, you are now eligible for the <strong>${eligible_tier_name}</strong> tier. Your promotion is pending admin review.
            </p>

            <div style="background: #f5f3ff; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #5b21b6; font-size: 16px;">📈 Your Stats:</h3>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Hours Taught: <strong>${hours_taught}</strong></p>
              <p style="margin: 0; color: #6b21a8;">Average Rating: <strong>${average_rating}/5</strong></p>
            </div>

            <p style="margin: 20px 0 0 0; color: #64748b; font-size: 14px;">
              Our team will review your application and notify you once approved.
            </p>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getLessonAcknowledgedEmail(payload: NotificationPayload) {
  const { teacher_name, scheduled_time, subject, recipient_timezone } = payload.data;

  return {
    subject: `✅ Lesson Confirmed - ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">✅</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Lesson Confirmed!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Your teacher has accepted the booking</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Great news! <strong>${teacher_name}</strong> has confirmed your lesson booking.
            </p>

            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #065f46; font-size: 16px;">📅 Lesson Details:</h3>
              <p style="margin: 0 0 8px 0; color: #047857;">Subject: <strong>${subject}</strong></p>
              <p style="margin: 0 0 8px 0; color: #047857;">Teacher: <strong>${teacher_name}</strong></p>
              ${dualTimeRows(scheduled_time, recipient_timezone, '#047857')}
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/dashboard" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View in Dashboard
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getLessonDeclinedEmail(payload: NotificationPayload) {
  const { teacher_name, scheduled_time, reason, recipient_timezone } = payload.data;
  const ukTime = `${fmtDateTimeInZone(scheduled_time, UK_TZ)} (${tzCity(UK_TZ)})`;
  const localSuffix = recipient_timezone && !sameWallClock(scheduled_time, UK_TZ, recipient_timezone)
    ? ` (your time: ${fmtDateTimeInZone(scheduled_time, recipient_timezone)} (${tzCity(recipient_timezone)}))`
    : '';
  const formattedTime = `${ukTime}${localSuffix}`;

  return {
    subject: `⚠️ Lesson Request Declined - ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #f59e0b 0%, #ef4444 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">⚠️</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Lesson Request Declined</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Your credits have been refunded</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #f59e0b;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Unfortunately, <strong>${teacher_name}</strong> was unable to accept your lesson request for ${formattedTime}.
            </p>

            ${reason ? `
            <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0 0 8px 0; color: #92400e; font-size: 14px; font-weight: 600;">REASON:</p>
              <p style="margin: 0; color: #78350f; font-size: 14px;">${reason}</p>
            </div>
            ` : ''}

            <div style="background: #dbeafe; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #1e40af; font-size: 16px;">💳 Refund Information</h3>
              <p style="margin: 0; color: #1e3a8a; font-size: 14px; line-height: 1.6;">
                Your lesson credit has been automatically refunded.
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teachers" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Find Another Teacher
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherApplicationEmail(payload: NotificationPayload) {
  const { applicant_name, applicant_email, subjects, education_level, teacher_type, hourly_rate } = payload.data;

  const isIndependent = teacher_type === 'independent';
  const typeBadge = isIndependent
    ? '<span style="background: #dbeafe; color: #1e40af; padding: 4px 12px; border-radius: 12px; font-size: 13px; font-weight: 600;">🎓 Independent</span>'
    : '<span style="background: #d1fae5; color: #065f46; padding: 4px 12px; border-radius: 12px; font-size: 13px; font-weight: 600;">🏫 Platform</span>';

  const rateRow = hourly_rate
    ? `<p style="margin: 0 0 8px 0; color: #6b21a8;">Hourly Rate: <strong>&pound;${hourly_rate}</strong></p>`
    : '';

  return {
    subject: `📝 New Teacher Application - ${applicant_name}${isIndependent ? ' (Independent)' : ''}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">📝</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">New Teacher Application</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Action required: Review application</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #8b5cf6;">
            <div style="background: #f5f3ff; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #5b21b6; font-size: 16px;">👤 Applicant Details:</h3>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Name: <strong>${applicant_name}</strong></p>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Email: <strong>${applicant_email}</strong></p>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Type: ${typeBadge}</p>
              ${rateRow}
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Education: <strong>${education_level || 'Not specified'}</strong></p>
              <p style="margin: 0; color: #6b21a8;">Subjects: <strong>${subjects?.join(', ') || 'Not specified'}</strong></p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/admin/teachers" style="display: inline-block; background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Review Application
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai Admin</p>
          </div>
        </body>
      </html>
    `
  };
}

function getReferralRewardEmail(payload: NotificationPayload) {
  const { credits_earned, referred_name, total_credits } = payload.data;

  return {
    subject: `🎁 You earned ${credits_earned} credits from a referral!`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #f59e0b 0%, #ec4899 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">🎁</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Referral Reward Earned!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">+${credits_earned} credits added</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #f59e0b;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              <strong>${referred_name}</strong> signed up using your referral link and you've earned <strong>${credits_earned} credits</strong>!
            </p>

            <div style="background: #fef3c7; border-radius: 8px; padding: 20px; margin: 20px 0; text-align: center;">
              <p style="margin: 0 0 8px 0; color: #92400e; font-size: 14px; font-weight: 600;">YOUR TOTAL CREDITS:</p>
              <p style="margin: 0; color: #78350f; font-size: 32px; font-weight: 700;">${total_credits}</p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/refer" style="display: inline-block; background: linear-gradient(135deg, #f59e0b 0%, #ec4899 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Share & Earn More
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getHoursTransferredEmail(payload: NotificationPayload) {
  const { hours_transferred, from_teacher, to_teacher, is_sender } = payload.data;

  return {
    subject: `🔄 ${hours_transferred} teaching hours transferred`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">🔄</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Hours Transfer ${is_sender ? 'Sent' : 'Received'}</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">${hours_transferred} hours transferred</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #8b5cf6;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              ${is_sender
                ? `You have transferred <strong>${hours_transferred} teaching hours</strong> to <strong>${to_teacher}</strong>.`
                : `You have received <strong>${hours_transferred} teaching hours</strong> from <strong>${from_teacher}</strong>.`
              }
            </p>

            <div style="background: #f0fdfa; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #0d9488; font-size: 16px;">📊 Transfer Details:</h3>
              <p style="margin: 0 0 8px 0; color: #0f766e;">From: <strong>${from_teacher}</strong></p>
              <p style="margin: 0 0 8px 0; color: #0f766e;">To: <strong>${to_teacher}</strong></p>
              <p style="margin: 0; color: #0f766e;">Hours: <strong>${hours_transferred}</strong></p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teacher/tiers" style="display: inline-block; background: linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Your Stats
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherNewBookingEmail(payload: NotificationPayload) {
  const { student_name, subject, scheduled_time, duration_minutes, recipient_timezone } = payload.data;

  return {
    subject: `📚 New Lesson Booking - ${subject}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">📚</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">New Lesson Booked!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">A student has booked a lesson with you</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Great news! <strong>${student_name}</strong> has booked a lesson with you.
            </p>

            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #065f46; font-size: 16px;">📅 Lesson Details:</h3>
              <p style="margin: 0 0 8px 0; color: #047857;">Student: <strong>${student_name}</strong></p>
              <p style="margin: 0 0 8px 0; color: #047857;">Subject: <strong>${subject}</strong></p>
              ${dualTimeRows(scheduled_time, recipient_timezone, '#047857')}
              <p style="margin: 0; color: #047857;">Duration: <strong>${duration_minutes} minutes</strong></p>
            </div>

            <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.6;">
                ⏰ <strong>Action Required:</strong> Please acknowledge this booking within 24 hours to confirm the lesson.
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teacher" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View in Dashboard
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherApprovedEmail(payload: NotificationPayload): { subject: string; html: string } {
  return {
    subject: `🎉 Congratulations! Your Talbiyah.ai Teacher Application is Approved!`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">🎉</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">You're Approved!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Welcome to the Talbiyah.ai teaching team</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Alhamdulillah! We're thrilled to inform you that your application to teach on Talbiyah.ai has been <strong>approved</strong>!
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              You are now part of our community of qualified teachers helping Muslims around the world learn the Quran and Arabic.
            </p>

            <div style="background: #f0fdf4; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 16px 0; color: #065f46; font-size: 18px;">📋 Next Steps:</h3>
              <ol style="margin: 0; padding-left: 20px; color: #047857;">
                <li style="margin-bottom: 10px;"><strong>Complete Your Onboarding Checklist</strong> - Work through the steps in your Teacher Hub to get fully set up</li>
                <li style="margin-bottom: 10px;"><strong>Set Your Availability</strong> - Add your teaching schedule so students can book lessons</li>
                <li style="margin-bottom: 10px;"><strong>Complete Your Profile</strong> - Add a professional photo and bio to attract students</li>
              </ol>
            </div>

            <div style="background: #eff6ff; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #1e40af; font-size: 14px; line-height: 1.6;">
                💡 <strong>Tip:</strong> Teachers who complete their profile and add availability within 24 hours get more bookings!
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teacher/hub" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Start Your Onboarding Checklist
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherApplicationAckEmail(payload: NotificationPayload): { subject: string; html: string } {
  return {
    subject: `📝 We've received your teacher application — Talbiyah.ai`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 56px; margin-bottom: 10px;">📝</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 26px;">Application Received</h1>
            <p style="color: rgba(255,255,255,0.95); font-size: 17px; margin: 0;">Thank you for applying to teach with us</p>
          </div>
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 24px; border: 1px solid #e2e8f0;">
            <p style="margin: 0 0 18px 0; color: #0f172a; font-size: 18px;"><strong>As-salamu alaykum ${payload.recipient_name},</strong></p>
            <p style="margin: 0 0 18px 0; color: #334155; font-size: 16px;">
              Jazak Allahu khayran for applying to join the Talbiyah.ai teaching team. We've received your application and it's now with our team for review.
            </p>
            <div style="background: #f0fdf4; border-radius: 8px; padding: 18px; margin: 18px 0;">
              <p style="margin: 0; color: #065f46; font-size: 15px;">
                ⏳ <strong>We aim to review every application within 3 working days</strong> and will email you as soon as there's an update.
              </p>
            </div>
            <p style="margin: 0; color: #334155; font-size: 15px;">
              In the meantime, if there's anything you'd like to add or ask, just reply to this email — we read every message.
            </p>
          </div>
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai — At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getTeacherApplicationDeclinedEmail(payload: NotificationPayload): { subject: string; html: string } {
  const reason = payload.data?.reason ? sanitizeForHtml(String(payload.data.reason)) : '';
  return {
    subject: `Your Talbiyah.ai teacher application`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #64748b 0%, #334155 100%); border-radius: 16px; padding: 36px; text-align: center; margin-bottom: 30px;">
            <h1 style="color: white; margin: 0; font-size: 24px;">About your application</h1>
          </div>
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 24px; border: 1px solid #e2e8f0;">
            <p style="margin: 0 0 18px 0; color: #0f172a; font-size: 18px;"><strong>As-salamu alaykum ${payload.recipient_name},</strong></p>
            <p style="margin: 0 0 18px 0; color: #334155; font-size: 16px;">
              Jazak Allahu khayran for your interest in teaching with Talbiyah.ai and for the time you put into your application. After careful review, we're not able to move forward with it at this time.
            </p>
            ${reason ? `<div style="background: #f8fafc; border-left: 3px solid #cbd5e1; border-radius: 6px; padding: 14px 16px; margin: 18px 0;"><p style="margin: 0; color: #475569; font-size: 14px;">${reason}</p></div>` : ''}
            <p style="margin: 0 0 18px 0; color: #334155; font-size: 16px;">
              This isn't a reflection of your worth or knowledge, and you're welcome to apply again in the future as your experience grows. We ask Allah to bless you and make your path easy.
            </p>
            <p style="margin: 0; color: #334155; font-size: 15px;">
              If you'd like any feedback, just reply to this email.
            </p>
          </div>
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai — At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getWelcomeEmail(payload: NotificationPayload): { subject: string; html: string } {
  return {
    subject: `Welcome to Talbiyah.ai - Your Islamic Learning Journey Begins! 🌙`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Welcome to Talbiyah.ai</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8fafc;">

          <!-- Header with gradient -->
          <div style="background: linear-gradient(135deg, #10b981 0%, #0ea5e9 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 56px; margin-bottom: 10px;">🌙</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 30px;">As-salamu alaykum ${payload.recipient_name}!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Welcome to Talbiyah.ai</p>
          </div>

          <!-- Founder introduction -->
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h2 style="margin: 0 0 10px 0; color: #0f172a; font-size: 22px;">From Premier League to At Your Service</h2>
            <p style="margin: 0 0 4px 0; color: #64748b; font-size: 14px;">A Personal Message from Nathan Fontaine, Founder</p>

            <p style="margin: 16px 0; color: #334155; line-height: 1.8; font-size: 15px;">
              I embraced Islam during my time in the Premier League with Wigan Athletic — a moment that transformed my life forever. For over 20 years, I've been dedicated to learning and sharing Islamic knowledge. Talbiyah.ai represents that commitment to serving the Muslim community through technology.
            </p>

            <div style="background: linear-gradient(135deg, #10b981 0%, #0ea5e9 100%); border-radius: 8px; padding: 16px; margin: 16px 0;">
              <p style="margin: 0; color: white; font-size: 15px; line-height: 1.7; font-style: italic;">
                "At Your Service isn't just our tagline — it's my personal commitment to you."
              </p>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.9); font-size: 13px; text-align: right;">— Nathan Fontaine</p>
            </div>
          </div>

          <!-- Personal help offer -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); border-left: 4px solid #10b981;">
            <h3 style="margin: 0 0 10px 0; color: #0f172a; font-size: 18px;">Tell me how I can help you 💬</h3>
            <p style="margin: 0 0 14px 0; color: #334155; font-size: 15px; line-height: 1.7;">
              Whatever you're hoping to learn, and wherever you are on your journey, I'd love to help you personally. <strong>Just reply to this email</strong> and tell me what you're looking for — I read every message myself.
            </p>
            <a href="mailto:contact@talbiyah.ai?subject=I%27d%20like%20some%20help" style="display:inline-block; background:#059669; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:10px; font-weight:600; font-size:14px;">Reply and tell me what you need</a>
          </div>

          <!-- Live Lessons -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h3 style="margin: 0 0 16px 0; color: #0f172a; font-size: 20px;">📚 Live 1-to-1 Lessons</h3>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #10b981;">
              <strong style="color: #0f172a; font-size: 15px;">Quran Lessons</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Learn tajweed, recitation, and memorisation with qualified teachers via HD video. 3-stage mastery: Understanding → Fluency → Memorisation.</p>
            </div>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #0ea5e9;">
              <strong style="color: #0f172a; font-size: 15px;">Arabic Language</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Structured Arabic courses covering grammar (Nahw &amp; Sarf), vocabulary, and conversation across 4 proficiency levels.</p>
            </div>
            <div style="padding-left: 8px; border-left: 3px solid #8b5cf6;">
              <strong style="color: #0f172a; font-size: 15px;">AI Lesson Insights</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">After every lesson, receive personalised study notes, quizzes, and homework generated from your actual conversation with your teacher.</p>
            </div>
          </div>

          <!-- Free Courses -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h3 style="margin: 0 0 4px 0; color: #0f172a; font-size: 20px;">🎓 Free Courses &amp; Guides</h3>
            <p style="margin: 0 0 16px 0; color: #10b981; font-size: 13px; font-weight: 600;">100% FREE — No subscription needed</p>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #f59e0b;">
              <strong style="color: #0f172a; font-size: 15px;">Unshakeable Foundations</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">6 comprehensive modules covering the core pillars of belief — perfect for new Muslims building a solid understanding of Islam.</p>
            </div>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #10b981;">
              <strong style="color: #0f172a; font-size: 15px;">Salah Tutorial</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Complete step-by-step interactive guide to perfecting your prayer, with audio and transliteration.</p>
            </div>
            <div style="padding-left: 8px; border-left: 3px solid #6366f1;">
              <strong style="color: #0f172a; font-size: 15px;">Exploring Islam</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">13 episodes exploring Islamic concepts — a safe, judgement-free space for non-Muslims and those curious about Islam.</p>
            </div>
          </div>

          <!-- AI Tools -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h3 style="margin: 0 0 4px 0; color: #0f172a; font-size: 20px;">🤖 Free AI-Powered Tools</h3>
            <p style="margin: 0 0 16px 0; color: #10b981; font-size: 13px; font-weight: 600;">Built to support your daily practice</p>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #ec4899;">
              <strong style="color: #0f172a; font-size: 15px;">Dua Builder</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Build personalised supplications using the 99 Names of Allah, with transliteration and audio.</p>
            </div>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #f97316;">
              <strong style="color: #0f172a; font-size: 15px;">Khutbah Creator</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Generate sermon outlines with authentic Islamic sources — perfect for imams and community leaders.</p>
            </div>
            <div style="margin-bottom: 14px; padding-left: 8px; border-left: 3px solid #14b8a6;">
              <strong style="color: #0f172a; font-size: 15px;">Daily Practice</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Guided daily spiritual exercises and review — build consistent habits with streak tracking.</p>
            </div>
            <div style="padding-left: 8px; border-left: 3px solid #a855f7;">
              <strong style="color: #0f172a; font-size: 15px;">Supplication Practice</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 14px;">Qunut, Istikhara, and Janazah practice guides with full audio and step-by-step guidance.</p>
            </div>
          </div>

          <!-- Gamification & Learning -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h3 style="margin: 0 0 4px 0; color: #0f172a; font-size: 20px;">🎮 Gamified Learning</h3>
            <p style="margin: 0 0 16px 0; color: #10b981; font-size: 13px; font-weight: 600;">8 game types — all FREE</p>
            <p style="margin: 0 0 12px 0; color: #334155; font-size: 14px; line-height: 1.7;">Flashcards, multiple choice, matching, fill-in-the-blank, translation, type recall, word ordering, and first word recall — all designed to reinforce your Quran and Islamic knowledge.</p>
            <p style="margin: 0; color: #64748b; font-size: 14px;">Earn XP, unlock badges, build streaks, and climb the global leaderboard as you learn.</p>
          </div>

          <!-- What makes us different -->
          <div style="background: white; border-radius: 12px; padding: 24px; margin-bottom: 24px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h3 style="margin: 0 0 16px 0; color: #0f172a; font-size: 20px;">✨ What Makes Us Different</h3>
            <div style="margin-bottom: 12px;">
              <strong style="color: #0f172a; font-size: 14px;">🧑‍🏫 Hand-Picked Teachers</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">Every teacher is qualified, vetted, and monitored for the highest quality.</p>
            </div>
            <div style="margin-bottom: 12px;">
              <strong style="color: #0f172a; font-size: 14px;">👨‍👩‍👧‍👦 Family Accounts</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">Parents can manage multiple children, track progress, and share lesson credits.</p>
            </div>
            <div>
              <strong style="color: #0f172a; font-size: 14px;">🤲 Sadaqah Jariyah Built-In</strong>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">Every person you refer earns you ongoing rewards — even after you pass away.</p>
            </div>
          </div>

          <!-- Get started CTA -->
          <div style="background: linear-gradient(135deg, #10b981 0%, #0ea5e9 100%); border-radius: 12px; padding: 30px; margin-bottom: 24px; text-align: center;">
            <h3 style="margin: 0 0 12px 0; color: white; font-size: 22px;">Ready to Begin?</h3>
            <p style="margin: 0 0 20px 0; color: rgba(255,255,255,0.95); font-size: 15px;">
              Start your free diagnostic assessment and get a personalised learning plan
            </p>
            <a href="https://talbiyah.ai/dashboard" style="display: inline-block; background: white; color: #0f172a; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Go to Dashboard
            </a>
          </div>

          <!-- Footer -->
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai — At Your Service</p>
          </div>

        </body>
      </html>
    `
  };
}

function getStudentBookingConfirmationEmail(payload: NotificationPayload): { subject: string; html: string } {
  const { teacher_name, subject, scheduled_time, duration_minutes, recipient_timezone } = payload.data;

  return {
    subject: `✅ Lesson Booked - ${subject} with ${teacher_name}`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">✅</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Lesson Booked!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Your lesson has been confirmed</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Great news! Your lesson with <strong>${teacher_name}</strong> has been successfully booked.
            </p>

            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #065f46; font-size: 16px;">📅 Lesson Details:</h3>
              <p style="margin: 0 0 8px 0; color: #047857;">Teacher: <strong>${teacher_name}</strong></p>
              <p style="margin: 0 0 8px 0; color: #047857;">Subject: <strong>${subject}</strong></p>
              ${dualTimeRows(scheduled_time, recipient_timezone, '#047857')}
              <p style="margin: 0; color: #047857;">Duration: <strong>${duration_minutes} minutes</strong></p>
            </div>

            <div style="background: #fef3c7; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #92400e; font-size: 16px;">📝 Before Your Lesson:</h3>
              <ul style="margin: 0; padding-left: 20px; color: #78350f;">
                <li style="margin-bottom: 8px;">Test your camera and microphone</li>
                <li style="margin-bottom: 8px;">Find a quiet space with good lighting</li>
                <li style="margin-bottom: 8px;">Have your materials ready (Quran, notebook)</li>
                <li>Join 5 minutes early</li>
              </ul>
            </div>

            <div style="background: #dbeafe; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #1e40af; font-size: 14px; line-height: 1.6;">
                ⏰ <strong>Reminder:</strong> You'll receive another email 1 hour before your lesson starts.
              </p>
            </div>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/dashboard" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View in Dashboard
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
          </div>
        </body>
      </html>
    `
  };
}

function getAdminNewSignupEmail(payload: NotificationPayload): { subject: string; html: string } {
  const { user_name, user_email, user_role, signup_time, referral_code } = payload.data;
  const signupDate = new Date(signup_time);
  const formattedTime = signupDate.toLocaleString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const roleLabel = user_role === 'parent' ? 'Parent' : user_role === 'teacher' ? 'Teacher Applicant' : 'Student';
  const roleEmoji = user_role === 'parent' ? '👨‍👩‍👧' : user_role === 'teacher' ? '👨‍🏫' : '📚';

  return {
    subject: `🆕 New Signup: ${user_name} (${roleLabel})`,
    html: `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">🆕</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">New User Signup!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">Someone just joined Talbiyah.ai</p>
          </div>

          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; border: 2px solid #06b6d4;">
            <div style="background: #f0fdfa; border-radius: 8px; padding: 20px; margin: 0 0 20px 0;">
              <h3 style="margin: 0 0 16px 0; color: #0d9488; font-size: 18px;">${roleEmoji} New ${roleLabel} Details</h3>
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="padding: 8px 0; color: #0f766e; border-bottom: 1px solid #99f6e4;">Name:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #99f6e4;">${user_name}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #0f766e; border-bottom: 1px solid #99f6e4;">Email:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #99f6e4;">${user_email}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #0f766e; border-bottom: 1px solid #99f6e4;">Role:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #99f6e4;">${roleLabel}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #0f766e; border-bottom: 1px solid #99f6e4;">Signup Time:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #99f6e4;">${formattedTime}</td>
                </tr>
                ${referral_code ? `
                <tr>
                  <td style="padding: 8px 0; color: #0f766e;">Referral Code:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right;">${referral_code}</td>
                </tr>
                ` : ''}
              </table>
            </div>

            ${payload.data.help_needed ? `
            <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:16px; margin:0 0 20px 0;">
              <p style="margin:0 0 6px 0; color:#92400e; font-weight:700; font-size:14px;">💬 What they'd like help with</p>
              <p style="margin:0; color:#78350f; font-size:15px; line-height:1.6; white-space:pre-wrap;">${payload.data.help_needed}</p>
            </div>` : ''}

            ${user_role === 'teacher' ? `
            <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.6;">
                ⏰ <strong>Action Required:</strong> This is a teacher application. Please review and approve/reject in the admin panel.
              </p>
            </div>
            ` : ''}
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/admin" style="display: inline-block; background: linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View in Admin Panel
            </a>
          </div>

          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai Admin Notification</p>
          </div>
        </body>
      </html>
    `
  };
}

function getLessonInsightReadyEmail(payload: NotificationPayload): { subject: string; html: string } {
  const {
    student_name,
    teacher_name,
    subject,
    lesson_date,
    insight_title,
    teacher_notes,
    homework_assigned,
    insights_url,
    insights_ready = true // Default to true, can be false if still processing
  } = payload.data;

  const lessonDate = new Date(lesson_date);
  const formattedDate = lessonDate.toLocaleDateString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  return {
    subject: insights_ready
      ? `📊 Lesson Insights Ready - ${student_name}'s ${subject} Lesson`
      : `⏳ Generating Insights - ${student_name}'s ${subject} Lesson`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${insights_ready ? 'Lesson Insights Ready' : 'Generating Insights'}</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8fafc;">

          <!-- Header with gradient -->
          <div style="background: linear-gradient(135deg, ${insights_ready ? '#8b5cf6' : '#f59e0b'} 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">${insights_ready ? '📊' : '⏳'}</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">${insights_ready ? 'Lesson Insights Ready!' : 'Generating AI Insights...'}</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">${insights_ready ? `${student_name}'s learning summary is available` : `Processing ${student_name}'s lesson`}</p>
          </div>

          <!-- Main content -->
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); border: 2px solid #8b5cf6;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Great news! AI-powered insights have been generated for <strong>${student_name}</strong>'s recent lesson with <strong>${teacher_name}</strong>.
            </p>

            <!-- Lesson Details -->
            <div style="background: #f5f3ff; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #5b21b6; font-size: 16px;">📅 Lesson Details</h3>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Subject: <strong>${subject}</strong></p>
              <p style="margin: 0 0 8px 0; color: #6b21a8;">Teacher: <strong>${teacher_name}</strong></p>
              <p style="margin: 0; color: #6b21a8;">Date: <strong>${formattedDate}</strong></p>
            </div>

            ${insights_ready ? `
            <!-- Insight Title -->
            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #065f46; font-size: 16px;">📝 Insight Summary</h3>
              <p style="margin: 0; color: #047857; font-size: 15px; font-weight: 600;">"${sanitizeForHtml(insight_title)}"</p>
            </div>
            ` : `
            <!-- Processing Status -->
            <div style="background: #fef3c7; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #92400e; font-size: 16px;">⏳ AI Processing</h3>
              <p style="margin: 0; color: #78350f; font-size: 15px;">Our AI is analysing the lesson recording and generating personalised insights. This usually takes 2-5 minutes.</p>
            </div>
            `}

            ${teacher_notes ? `
            <!-- Teacher's Notes -->
            <div style="background: #fef3c7; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #92400e; font-size: 16px;">👨‍🏫 Teacher's Notes</h3>
              <p style="margin: 0; color: #78350f; font-size: 14px; line-height: 1.7; white-space: pre-wrap;">${sanitizeForHtml(teacher_notes)}</p>
            </div>
            ` : ''}

            ${homework_assigned ? `
            <!-- Homework -->
            <div style="background: #dbeafe; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #1e40af; font-size: 16px;">📚 Homework Assigned</h3>
              <p style="margin: 0; color: #1e3a8a; font-size: 14px; line-height: 1.7;">${sanitizeForHtml(homework_assigned)}</p>
            </div>
            ` : ''}

            ${insights_ready ? `
            <!-- What's Included -->
            <div style="background: #f1f5f9; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #475569; font-size: 16px;">✨ What's Included</h3>
              <ul style="margin: 0; padding-left: 20px; color: #64748b;">
                <li style="margin-bottom: 8px;">Key concepts covered in the lesson</li>
                <li style="margin-bottom: 8px;">Areas of strength and improvement</li>
                <li style="margin-bottom: 8px;">Personalised study recommendations</li>
                <li style="margin-bottom: 8px;">Interactive quiz to reinforce learning</li>
                <li>Audio version available (Premium)</li>
              </ul>
            </div>
            ` : `
            <!-- What Will Be Included -->
            <div style="background: #f1f5f9; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #475569; font-size: 16px;">✨ What You'll Receive</h3>
              <ul style="margin: 0; padding-left: 20px; color: #64748b;">
                <li style="margin-bottom: 8px;">Key concepts covered in the lesson</li>
                <li style="margin-bottom: 8px;">Areas of strength and improvement</li>
                <li style="margin-bottom: 8px;">Personalised study recommendations</li>
                <li style="margin-bottom: 8px;">Interactive quiz to reinforce learning</li>
                <li>We'll email you when it's ready!</li>
              </ul>
            </div>
            `}
          </div>

          <!-- CTA -->
          ${insights_ready ? `
          <div style="text-align: center; margin: 30px 0;">
            <a href="${insights_url || 'https://talbiyah.ai/dashboard'}" style="display: inline-block; background: linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              View Full Insights
            </a>
          </div>
          ` : `
          <div style="text-align: center; margin: 30px 0;">
            <div style="display: inline-block; background: #f1f5f9; color: #64748b; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              ⏳ AI Insights Processing...
            </div>
            <p style="margin: 12px 0 0 0; color: #94a3b8; font-size: 14px;">
              We'll send another email when your insights are ready to view.
            </p>
          </div>
          `}

          <!-- Tip -->
          <div style="background: #f0fdf4; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <p style="margin: 0; color: #166534; font-size: 14px; line-height: 1.6;">
              💡 <strong>Tip for Parents:</strong> Review the insights together with ${student_name} and discuss the key points. This helps reinforce learning and shows your child that you're engaged in their Islamic education journey.
            </p>
          </div>

          <!-- Footer -->
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
            <p style="margin: 5px 0 0 0;">AI-Powered Islamic Learning</p>
          </div>

        </body>
      </html>
    `
  };
}

function getAdminNotificationEmail(payload: NotificationPayload): { subject: string; html: string } {
  const { subject, message } = payload.data;

  // Convert newlines to <br> for HTML
  const htmlMessage = sanitizeForHtml(message).replace(/\n/g, '<br>');

  return {
    subject: subject || 'Message from Talbiyah.ai',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${sanitizeForHtml(subject)}</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8fafc;">

          <!-- Header with gradient -->
          <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 16px; padding: 30px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 48px; margin-bottom: 10px;">📧</div>
            <h1 style="color: white; margin: 0; font-size: 24px;">Message from Talbiyah.ai</h1>
          </div>

          <!-- Main content -->
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <div style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.8;">
              ${htmlMessage}
            </div>
          </div>

          <!-- Footer -->
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
            <p style="margin: 5px 0 0 0;">Islamic Learning, Simplified</p>
            <p style="margin: 10px 0 0 0;">
              <a href="https://talbiyah.ai" style="color: #10b981; text-decoration: none;">Visit our website</a>
            </p>
          </div>

        </body>
      </html>
    `
  };
}

function getCreditPurchaseEmail(payload: NotificationPayload): { subject: string; html: string } {
  const { credits, amount, pack_type, new_balance } = payload.data;

  return {
    subject: `✅ Payment Confirmed - ${credits} Credits Added to Your Account`,
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Payment Confirmation</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8fafc;">

          <!-- Header with gradient -->
          <div style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); border-radius: 16px; padding: 40px; text-align: center; margin-bottom: 30px;">
            <div style="font-size: 64px; margin-bottom: 10px;">✅</div>
            <h1 style="color: white; margin: 0 0 10px 0; font-size: 28px;">Payment Confirmed!</h1>
            <p style="color: rgba(255, 255, 255, 0.95); font-size: 18px; margin: 0;">${credits} credits have been added to your account</p>
          </div>

          <!-- Main content -->
          <div style="background: white; border-radius: 12px; padding: 30px; margin-bottom: 30px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); border: 2px solid #10b981;">
            <p style="margin: 0 0 20px 0; color: #0f172a; font-size: 18px;">
              <strong>As-salamu alaykum ${payload.recipient_name},</strong>
            </p>
            <p style="margin: 0 0 20px 0; color: #334155; font-size: 16px; line-height: 1.6;">
              Thank you for your purchase! Your payment has been processed successfully and your credits are ready to use.
            </p>

            <!-- Purchase Details -->
            <div style="background: #ecfdf5; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 16px 0; color: #065f46; font-size: 18px;">📋 Purchase Details</h3>
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="padding: 8px 0; color: #047857; border-bottom: 1px solid #a7f3d0;">Pack Type:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #a7f3d0; text-transform: capitalize;">${pack_type}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #047857; border-bottom: 1px solid #a7f3d0;">Credits Added:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #a7f3d0;">${credits} credits</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #047857; border-bottom: 1px solid #a7f3d0;">Amount Paid:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 600; text-align: right; border-bottom: 1px solid #a7f3d0;">£${amount.toFixed(2)}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #047857;">New Balance:</td>
                  <td style="padding: 8px 0; color: #065f46; font-weight: 700; text-align: right; font-size: 18px;">${new_balance} credits</td>
                </tr>
              </table>
            </div>

            <!-- What's Next -->
            <div style="background: #dbeafe; border-radius: 8px; padding: 20px; margin: 20px 0;">
              <h3 style="margin: 0 0 12px 0; color: #1e40af; font-size: 16px;">🎓 What's Next?</h3>
              <p style="margin: 0; color: #1e3a8a; font-size: 14px; line-height: 1.6;">
                Your credits can be used to book lessons with any of our qualified teachers. Each credit equals one hour of learning.
              </p>
            </div>

            <!-- Refund Policy Note -->
            <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 0; color: #92400e; font-size: 13px; line-height: 1.6;">
                💡 <strong>Refund Policy:</strong> Unused credits can be refunded within 7 days of purchase. Contact support for assistance.
              </p>
            </div>
          </div>

          <!-- CTA -->
          <div style="text-align: center; margin: 30px 0;">
            <a href="https://talbiyah.ai/teachers" style="display: inline-block; background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
              Book a Lesson Now
            </a>
          </div>

          <!-- Footer -->
          <div style="text-align: center; padding: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 13px;">
            <p style="margin: 0;">Talbiyah.ai - At Your Service</p>
            <p style="margin: 5px 0 0 0;">Questions? Reply to this email for support</p>
          </div>

        </body>
      </html>
    `
  };
}
