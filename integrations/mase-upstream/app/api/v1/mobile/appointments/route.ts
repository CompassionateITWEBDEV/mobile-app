/**
 * GET /api/v1/mobile/appointments
 * Next active assignment, scoped exclusively by bearer-token identity.
 * No patient/organization selector or telehealth URL is accepted/exposed.
 */
import { NextRequest, NextResponse } from "next/server"
import { requireMobileActor } from "@/lib/auth/mobile-request"
import { createServiceClient } from "@/lib/supabase/service-role"
import { CHECK_IN_ELIGIBLE_APPOINTMENT_STATUSES, getCheckInTodayYmd } from "@/lib/appointments/check-in-targeting"
import { APPOINTMENT_TIME_ZONE, formatAppointmentDateLabel, formatAppointmentTimeLabel, parseAppointmentWallClock } from "@/lib/appointments/wall-clock"
import { portalAppointmentTypeLabel, portalModeLabel } from "@/lib/appointments/portal-appointment-view"
import { isTelehealthMeetingClosed, isTelehealthMode } from "@/lib/appointments/telehealth"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const auth = requireMobileActor(request, ["patient"])
  if (auth.response) return auth.response
  const { claims } = auth
  const headers = { "Cache-Control": "private, no-store" }

  try {
    const supabase = createServiceClient()
    const patient = await supabase.from("patients").select("id")
      .eq("id", claims.sub).eq("organization_id", claims.organizationId).maybeSingle()
    if (patient.error) throw patient.error
    if (!patient.data) {
      return NextResponse.json({ error: "Patient record not found" }, { status: 404, headers })
    }
    const today = getCheckInTodayYmd(APPOINTMENT_TIME_ZONE, new Date())
    const result = await supabase.from("appointments")
      .select("id, appointment_type, appointment_date, appointment_time, mode, status, telehealth_join_url_patient, telehealth_provider_status")
      .eq("patient_id", claims.sub)
      .eq("organization_id", claims.organizationId)
      .gte("appointment_date", today)
      .in("status", [...CHECK_IN_ELIGIBLE_APPOINTMENT_STATUSES, "checked_in", "in_progress"])
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle()
    if (result.error) throw result.error
    const row = result.data
    if (!row) return NextResponse.json({ appointment: null }, { headers })
    const wallClock = parseAppointmentWallClock(row)
    return NextResponse.json({
      appointment: {
        id: String(row.id),
        title: portalAppointmentTypeLabel(row.appointment_type),
        dateLabel: formatAppointmentDateLabel(wallClock.date),
        timeLabel: formatAppointmentTimeLabel(wallClock.time),
        locationLabel: portalModeLabel(row.mode),
        eligibleForCheckIn: wallClock.date === today &&
          (CHECK_IN_ELIGIBLE_APPOINTMENT_STATUSES as readonly string[]).includes(row.status),
        telehealthAvailable: isTelehealthMode(row.mode) &&
          Boolean(row.telehealth_join_url_patient) &&
          !isTelehealthMeetingClosed(row.telehealth_provider_status),
      },
    }, { headers })
  } catch {
    // Do not log database objects or patient identifiers.
    return NextResponse.json({ error: "Unable to load appointment assignment" }, { status: 500, headers })
  }
}
