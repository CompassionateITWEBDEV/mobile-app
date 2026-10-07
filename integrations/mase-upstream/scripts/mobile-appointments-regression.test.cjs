const assert = require("node:assert/strict")
const test = require("node:test")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const ts = require("typescript")
const source = fs.readFileSync(path.resolve(__dirname, "../app/api/v1/mobile/appointments/route.ts"), "utf8")

function harness({ authStatus, missingPatient = false, error = false, row = null } = {}) {
  const calls = []
  const db = { from(table) {
    const query = {}
    for (const method of ["select", "eq", "gte", "in", "order", "limit"]) {
      query[method] = (...args) => { calls.push([table, method, ...args]); return query }
    }
    query.maybeSingle = async () => ({
      data: table === "patients" ? (missingPatient ? null : { id: "patient-own" }) : row,
      error: error ? { message: "internal private error" } : null,
    })
    return query
  } }
  const modules = {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200, headers: init.headers }) } },
    "@/lib/auth/mobile-request": { requireMobileActor: (request, actors) => {
      assert.deepEqual(actors, ["patient"])
      return authStatus ? { response: { status: authStatus } } : { claims: { sub: "patient-own", organizationId: "tenant-own" } }
    } },
    "@/lib/supabase/service-role": { createServiceClient: () => db },
    "@/lib/appointments/check-in-targeting": { CHECK_IN_ELIGIBLE_APPOINTMENT_STATUSES: ["scheduled", "confirmed", "rescheduled"], getCheckInTodayYmd: () => "2026-10-06" },
    "@/lib/appointments/wall-clock": {
      APPOINTMENT_TIME_ZONE: "America/Detroit",
      parseAppointmentWallClock: (row) => ({ date: row.appointment_date, time: row.appointment_time }),
      formatAppointmentDateLabel: (date) => date,
      formatAppointmentTimeLabel: (time) => time,
    },
    "@/lib/appointments/portal-appointment-view": { portalAppointmentTypeLabel: () => "Care appointment", portalModeLabel: (mode) => mode },
    "@/lib/appointments/telehealth": { isTelehealthMode: (mode) => mode === "telehealth", isTelehealthMeetingClosed: (status) => ["ended", "cancelled"].includes(status) },
  }
  const module = { exports: {} }
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInThisContext(`(function(require,module,exports){${output}\n})`)((name) => {
    assert.ok(modules[name], `Unexpected dependency ${name}`)
    return modules[name]
  }, module, module.exports)
  return { get: () => module.exports.GET({ nextUrl: new URL("https://example.test?patientId=other&organizationId=other") }), calls }
}

const row = { id: "server-assigned", appointment_type: "therapy", appointment_date: "2026-10-06", appointment_time: "10:30", mode: "telehealth", status: "scheduled", telehealth_join_url_patient: "https://meeting.zoho.com/private", telehealth_provider_status: "in-progress", telehealth_join_url_provider: "must-not-leak", notes: "must-not-leak" }

test("rejects unauthenticated and staff actors without touching data", async () => {
  for (const authStatus of [401, 403]) {
    const h = harness({ authStatus })
    assert.equal((await h.get()).status, authStatus)
    assert.equal(h.calls.length, 0)
  }
})
test("both patient and appointment queries enforce bearer tenant and identity", async () => {
  const h = harness({ row })
  const response = await h.get()
  assert.equal(response.status, 200)
  for (const [table, idField] of [["patients", "id"], ["appointments", "patient_id"]]) {
    assert.ok(h.calls.some((call) => JSON.stringify(call) === JSON.stringify([table, "eq", idField, "patient-own"])))
    assert.ok(h.calls.some((call) => JSON.stringify(call) === JSON.stringify([table, "eq", "organization_id", "tenant-own"])))
  }
  assert.equal(response.headers["Cache-Control"], "private, no-store")
  assert.deepEqual(Object.keys(response.body.appointment).sort(), ["dateLabel", "eligibleForCheckIn", "id", "locationLabel", "telehealthAvailable", "timeLabel", "title"].sort())
  assert.equal(response.body.appointment.id, "server-assigned")
  assert.equal(response.body.appointment.telehealthAvailable, true)
})
test("missing patient is not confused with no assignment", async () => {
  assert.equal((await harness({ missingPatient: true }).get()).status, 404)
  assert.deepEqual((await harness().get()).body, { appointment: null })
})
test("database failures fail explicitly without exposing private errors", async () => {
  const response = await harness({ error: true }).get()
  assert.equal(response.status, 500)
  assert.equal(JSON.stringify(response).includes("internal private error"), false)
})
test("query limits discovery to active, current-or-future assignments", async () => {
  const h = harness({ row })
  await h.get()
  assert.ok(h.calls.some((c) => JSON.stringify(c) === JSON.stringify(["appointments", "gte", "appointment_date", "2026-10-06"])))
  const statuses = h.calls.find((c) => c[1] === "in")[3]
  assert.ok(!statuses.includes("cancelled") && !statuses.includes("completed") && !statuses.includes("no_show"))
  assert.ok(h.calls.some((c) => c[1] === "limit" && c[2] === 1))
})
test("future appointments, ended meetings, and non-telehealth visits are not eligible", async () => {
  assert.equal((await harness({ row: { ...row, appointment_date: "2026-10-07" } }).get()).body.appointment.eligibleForCheckIn, false)
  for (const override of [{ mode: "in_person" }, { telehealth_provider_status: "ended" }, { telehealth_join_url_patient: null }]) {
    assert.equal((await harness({ row: { ...row, ...override } }).get()).body.appointment.telehealthAvailable, false)
  }
})
