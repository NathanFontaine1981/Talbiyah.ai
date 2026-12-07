import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getHMSManagementToken } from '../_shared/hms.ts'
import { getCorsHeaders, securityHeaders } from "../_shared/cors.ts"

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  const responseHeaders = {
    ...corsHeaders,
    ...securityHeaders,
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: responseHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      throw new Error('No authorization header')
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: authHeader },
        },
      }
    )

    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser()

    if (userError || !user) {
      throw new Error('Unauthorized')
    }

    // Service-role client for lookups the caller's own RLS can't reliably do
    // (e.g. resolving the target learner's parent auth email for an admin comp).
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Detect an admin caller. Case-insensitive to match mixed 'admin'/'Admin'.
    const { data: callerProfile } = await supabaseClient
      .from('profiles')
      .select('roles')
      .eq('id', user.id)
      .single()
    const isAdminCaller = Array.isArray(callerProfile?.roles) &&
      callerProfile!.roles.some((r: string) => (r ?? '').toLowerCase() === 'admin')

    const { cart_items, learner_id, promo_code, promo_code_id, promo_discount, payment_method, is_legacy_booking, comp } = await req.json()

    // Comp (free, no Stripe) ONLY when an admin EXPLICITLY requests it (the
    // impersonation checkout sends comp:true). Being an admin is not sufficient —
    // otherwise a normal admin booking via the cart/credits/legacy branches would
    // be silently comped and mis-recorded as free.
    const isAdminComp = isAdminCaller && comp === true
    if (isAdminComp) {
      console.log(`🛡️ Admin comp booking by ${user.id} for learner ${learner_id}`)
    }

    if (!cart_items || cart_items.length === 0) {
      throw new Error('No cart items provided')
    }

    if (!learner_id) {
      throw new Error('Learner ID is required')
    }

    // Check if paying with credits
    const isCreditsPayment = payment_method === 'credits'

    // Legacy billing: check if this learner has used their free insights trial
    let hasUsedFreeInsightsTrial = false
    if (is_legacy_booking) {
      const { data: trialData } = await supabaseClient
        .from('lessons')
        .select('id')
        .eq('learner_id', learner_id)
        .eq('free_insights_trial', true)
        .not('status', 'in', '("cancelled_by_teacher","cancelled_by_student")')
        .limit(1)
        .single()

      hasUsedFreeInsightsTrial = !!trialData
      console.log(`Legacy booking: learner ${learner_id}, hasUsedFreeInsightsTrial: ${hasUsedFreeInsightsTrial}`)
    }

    // Check if promo code provides 100% discount
    let isFree = false
    let promoCodeUsed = null
    let promoCodeIdToUse = promo_code_id || null
    let promoDiscountAmount = promo_discount || 0

    if (promo_code) {
      // Check legacy codes first for backward compatibility
      if (promo_code.toUpperCase() === '100HONOR' || promo_code.toUpperCase() === '100OWNER') {
        // First get learner IDs for this parent/user
        const { data: learners } = await supabaseClient
          .from('learners')
          .select('id')
          .eq('parent_id', user.id)

        const learnerIds = learners?.map(l => l.id) || []

        // Check if any learner has completed lessons
        let hasCompletedLessons = false
        if (learnerIds.length > 0) {
          const { count } = await supabaseClient
            .from('lessons')
            .select('id', { count: 'exact', head: true })
            .in('learner_id', learnerIds)
            .eq('status', 'completed')

          hasCompletedLessons = (count || 0) > 0
        }

        if (!hasCompletedLessons) {
          isFree = true
          promoCodeUsed = promo_code.toUpperCase()
          console.log(`✅ Promo code ${promoCodeUsed} applied - FREE lesson`)
        }
      } else if (promoDiscountAmount > 0) {
        // Use the discount already calculated on the frontend
        isFree = promoDiscountAmount >= cart_items.reduce((sum: number, item: any) => sum + item.price, 0)
        promoCodeUsed = promo_code.toUpperCase()
        console.log(`✅ Promo code ${promoCodeUsed} applied - £${promoDiscountAmount} discount`)
      }
    }

    // Create 100ms room for each booking
    const createdLessons = []
    const HMS_TEMPLATE_ID = Deno.env.get('HMS_TEMPLATE_ID')
    if (!HMS_TEMPLATE_ID) {
      console.error('HMS_TEMPLATE_ID environment variable not configured')
    }

    // Generate 100ms management token dynamically
    let HMS_MANAGEMENT_TOKEN: string | null = null
    try {
      HMS_MANAGEMENT_TOKEN = await getHMSManagementToken()
      console.log('✅ Generated fresh 100ms token automatically')
    } catch (tokenError) {
      console.error('❌ Failed to generate HMS token:', tokenError)
    }

    for (const item of cart_items) {
      // Hard booking gate: never create a lesson for a teacher who is not
      // approved or not accepting bookings. An approved-but-unsigned teacher has
      // is_accepting_bookings forced to false by the DB trigger
      // (enforce_teacher_booking_gate), so this rejects them too. This is the
      // server-side chokepoint — no direct link or stale client can bypass it.
      const { data: teacherGate, error: teacherGateError } = await supabaseClient
        .from('teacher_profiles')
        .select('status, is_accepting_bookings')
        .eq('id', item.teacher_id)
        .maybeSingle()

      if (teacherGateError) {
        throw new Error(`Could not verify teacher availability: ${teacherGateError.message}`)
      }
      // is_accepting_bookings is nullable; null means "accepting" (see the
      // `?? true` default used elsewhere), so only an explicit false blocks.
      if (!teacherGate || teacherGate.status !== 'approved' || teacherGate.is_accepting_bookings === false) {
        throw new Error('This teacher is not currently accepting bookings.')
      }

      // Create 100ms room
      let roomId = `room_${Date.now()}_${Math.random().toString(36).substring(7)}`
      let teacherRoomCode = null
      let studentRoomCode = null

      if (HMS_MANAGEMENT_TOKEN) {
        try {
          // Create room using management token
          const roomResponse = await fetch('https://api.100ms.live/v2/rooms', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${HMS_MANAGEMENT_TOKEN}`,
            },
            body: JSON.stringify({
              name: `Lesson-${item.teacher_id}-${item.subject_id}-${Date.now()}`,
              description: `${item.teacher_name} teaching ${item.subject_name}`,
              template_id: HMS_TEMPLATE_ID,
              region: 'eu',  // EU region for UK users - lowest latency
            }),
          })

          if (roomResponse.ok) {
            const roomData = await roomResponse.json()
            roomId = roomData.id
            console.log('✅ Room created:', roomId)

            // Wait for room initialization
            await new Promise(resolve => setTimeout(resolve, 2000))

            // Create room codes
            const roomCodesResponse = await fetch(`https://api.100ms.live/v2/room-codes/room/${roomId}`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${HMS_MANAGEMENT_TOKEN}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                enabled: true
              })
            })

            if (roomCodesResponse.ok) {
              const roomCodesData = await roomCodesResponse.json()
              console.log('✅ Room codes created:', roomCodesData)

              // Extract room codes
              if (roomCodesData.data && Array.isArray(roomCodesData.data)) {
                roomCodesData.data.forEach(codeObj => {
                  if (codeObj.role === 'host' || codeObj.role === 'teacher' || codeObj.role === 'moderator') {
                    teacherRoomCode = codeObj.code
                  } else if (codeObj.role === 'guest' || codeObj.role === 'student' || codeObj.role === 'participant') {
                    studentRoomCode = codeObj.code
                  }
                })

                // Fallback
                const allCodes = roomCodesData.data
                if (!teacherRoomCode && allCodes.length > 0) teacherRoomCode = allCodes[0].code
                if (!studentRoomCode && allCodes.length > 1) studentRoomCode = allCodes[1].code
                if (!studentRoomCode && allCodes.length === 1) studentRoomCode = allCodes[0].code
              }
            }
          }
        } catch (error) {
          console.error('Error creating 100ms room:', error)
        }
      }

      // Calculate price (0 if free promo code or admin comp)
      const price = (isAdminComp || isFree) ? 0 : (isCreditsPayment ? 0 : item.price)
      const originalPrice = item.price

      // Determine payment status - use standard values that pass database check constraint
      // Valid values: 'pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled'
      let paymentStatus = 'pending'
      let paymentMethod = 'stripe'
      if (isAdminComp) {
        paymentStatus = 'completed'  // Admin-comped lessons are free and confirmed
        paymentMethod = 'admin_comp'
      } else if (isFree) {
        paymentStatus = 'completed'  // Free lessons are considered completed
        paymentMethod = 'promo_code'
      } else if (isCreditsPayment) {
        paymentStatus = 'completed'  // Credit payments are considered completed
        paymentMethod = 'credits'
      } else if (is_legacy_booking) {
        paymentStatus = 'pending'  // Legacy lessons are paid at end of month
        paymentMethod = 'legacy_invoice'
      }

      // Determine lesson tier and free trial status
      const lessonTier = is_legacy_booking ? 'standard' : (item.lesson_tier || 'premium')
      // First legacy lesson gets free insights trial as FOMO hook
      const freeInsightsTrial = is_legacy_booking && !hasUsedFreeInsightsTrial

      // Create lesson with detailed payment tracking
      const { data: lesson, error: lessonError } = await supabaseClient
        .from('lessons')
        .insert({
          learner_id,
          teacher_id: item.teacher_id,
          subject_id: item.subject_id,
          scheduled_time: item.scheduled_time,
          duration_minutes: item.duration_minutes,
          status: 'booked',
          is_free_trial: isFree,
          teacher_rate_at_booking: originalPrice,
          platform_fee: 0,
          total_cost_paid: price,
          payment_id: isAdminComp ? `admin_comp_${Date.now()}` : (isFree ? `promo_${promoCodeUsed}_${Date.now()}` : (isCreditsPayment ? `credits_${Date.now()}_${Math.random().toString(36).substring(7)}` : (is_legacy_booking ? `legacy_${Date.now()}_${Math.random().toString(36).substring(7)}` : null))),
          payment_status: paymentStatus,
          '100ms_room_id': roomId,
          teacher_room_code: teacherRoomCode,
          student_room_code: studentRoomCode,
          lesson_tier: lessonTier,
          free_insights_trial: freeInsightsTrial,
          quran_focus: item.quran_focus || null,
        })
        .select()
        .single()

      if (lessonError) throw lessonError

      // Log the booking for audit trail
      console.log(`📝 Lesson created: ${lesson.id}`, {
        payment_method: paymentMethod,
        original_price: originalPrice,
        paid: price,
        promo_code: promoCodeUsed,
        is_credits: isCreditsPayment,
        is_legacy: is_legacy_booking || false,
        lesson_tier: lessonTier,
        free_insights_trial: freeInsightsTrial,
      })

      // Mark free trial as used for subsequent bookings in this batch
      if (freeInsightsTrial) {
        hasUsedFreeInsightsTrial = true
        console.log(`✨ FOMO trial activated for learner ${learner_id} - first legacy lesson gets FREE insights!`)
      }

      // Record promo code usage if applicable
      if (promoCodeIdToUse && promoDiscountAmount > 0) {
        try {
          await supabaseClient.rpc('use_promo_code', {
            p_promo_code_id: promoCodeIdToUse,
            p_user_id: user.id,
            p_lesson_id: lesson.id,
            p_discount_applied: promoDiscountAmount / cart_items.length // Split discount across items
          })
          console.log(`✅ Promo code usage recorded for lesson ${lesson.id}`)
        } catch (promoError) {
          // Don't fail the booking if promo tracking fails
          console.error('❌ Failed to record promo code usage:', promoError)
        }
      }

      createdLessons.push(lesson)

      // Send confirmation email to student/parent
      try {
        // Get learner info for name
        const { data: learnerData } = await supabaseClient
          .from('learners')
          .select('name, parent_id')
          .eq('id', learner_id)
          .single()

        // Normally the caller IS the student/parent, so their auth email is correct.
        // profiles.email is often empty, but user.email is always available.
        // For an admin comp booking the caller is the ADMIN — resolve the learner's
        // parent auth email instead so the confirmation reaches the actual student.
        let studentEmail = user.email
        if (isAdminComp && learnerData?.parent_id) {
          const { data: parentAuth } = await supabaseAdmin.auth.admin.getUserById(learnerData.parent_id)
          if (parentAuth?.user?.email) {
            studentEmail = parentAuth.user.email
          }
        }

        // Get student name from profiles
        const { data: parentProfile } = await supabaseClient
          .from('profiles')
          .select('full_name')
          .eq('id', learnerData?.parent_id || user.id)
          .single()

        const studentName = learnerData?.name || parentProfile?.full_name || 'Student'

        console.log(`📧 Sending booking confirmation to: ${studentEmail} (${studentName})`)

        if (studentEmail) {
          // Send using send-notification-email (more reliable)
          const emailResponse = await fetch(
            `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-notification-email`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
              },
              body: JSON.stringify({
                type: 'student_booking_confirmation',
                recipient_email: studentEmail,
                recipient_name: studentName,
                data: {
                  teacher_name: item.teacher_name,
                  subject: item.subject_name,
                  scheduled_time: item.scheduled_time,
                  duration_minutes: item.duration_minutes
                }
              }),
            }
          )

          if (emailResponse.ok) {
            console.log('✅ Confirmation email sent to', studentEmail)
          } else {
            console.error('❌ Failed to send confirmation email:', await emailResponse.text())
          }
        } else {
          console.error('❌ No email found for user:', user.id)
        }

        // Also notify the teacher about the new booking
        const { data: teacherProfile } = await supabaseClient
          .from('teacher_profiles')
          .select('user_id')
          .eq('id', item.teacher_id)
          .single()

        if (teacherProfile?.user_id) {
          const { data: teacherUser } = await supabaseClient
            .from('profiles')
            .select('email, full_name')
            .eq('id', teacherProfile.user_id)
            .single()

          if (teacherUser?.email) {
            // Send teacher notification email
            const teacherEmailPayload = {
              type: 'teacher_new_booking',
              recipient_email: teacherUser.email,
              recipient_name: teacherUser.full_name || 'Teacher',
              data: {
                student_name: learnerData?.name || 'Student',
                subject: item.subject_name,
                scheduled_time: item.scheduled_time,
                duration_minutes: item.duration_minutes,
              }
            }

            const teacherEmailResponse = await fetch(
              `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-notification-email`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
                },
                body: JSON.stringify(teacherEmailPayload),
              }
            )

            if (teacherEmailResponse.ok) {
              console.log('✅ Teacher notification email sent to', teacherUser.email)
            } else {
              console.error('❌ Failed to send teacher notification:', await teacherEmailResponse.text())
            }
          }
        }
      } catch (emailError) {
        // Don't fail the booking if email fails
        console.error('❌ Email notification error (non-blocking):', emailError)
      }
    }

    // Clear cart items for this user
    await supabaseClient
      .from('cart_items')
      .delete()
      .eq('user_id', user.id)

    return new Response(
      JSON.stringify({
        success: true,
        lessons: createdLessons,
        message: `${createdLessons.length} lesson(s) booked successfully`
      }),
      {
        headers: { ...responseHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...responseHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
