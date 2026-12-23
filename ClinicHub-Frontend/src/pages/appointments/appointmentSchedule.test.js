import assert from "node:assert/strict"
import test from "node:test"
import {
  buildTimeSlots,
  getDateUnavailableReason,
  getShiftDayForDoctorDate,
} from "./appointmentSchedule.js"

const information = {
  employees: [
    { id: 12, shift_id: 4 },
    { id: 13, shift_id: 5 },
  ],
  leave_applications: [
    { employee_id: 12, start_date: "2026-12-24", end_date: "2026-12-26" },
  ],
  shift_days: [
    { shift_id: 4, day: "Monday", is_work_day: true, start_time: "08:00:00", end_time: "10:20:00" },
    { shift_id: 4, day: "Tuesday", is_work_day: false, start_time: "00:00:00", end_time: "00:00:00" },
    { shift_id: 5, day: "Monday", is_work_day: false, start_time: "00:00:00", end_time: "00:00:00" },
  ],
}

test("blocks only the selected doctor's approved leave dates inclusively", () => {
  assert.equal(getDateUnavailableReason("2026-12-24", 12, information), "leave")
  assert.equal(getDateUnavailableReason("2026-12-26", 12, information), "leave")
  assert.equal(getDateUnavailableReason("2026-12-24", 13, information), "off")
})

test("matches the selected doctor's shift and identifies weekly off days", () => {
  assert.equal(getShiftDayForDoctorDate(12, "2026-12-28", information)?.shift_id, 4)
  assert.equal(getDateUnavailableReason("2026-12-29", 12, information), "off")
  assert.equal(getDateUnavailableReason("2026-12-28", 13, information), "off")
  assert.equal(getDateUnavailableReason("2026-12-28", 12, information), "")
})

test("generates duration-based slots and includes a shorter final slot", () => {
  assert.deepEqual(buildTimeSlots(
    { start_time: "08:00:00", end_time: "10:20:00" },
    45,
  ), [
    { value: "08:00", time: "8:00 AM", endTime: "8:45 AM" },
    { value: "08:45", time: "8:45 AM", endTime: "9:30 AM" },
    { value: "09:30", time: "9:30 AM", endTime: "10:15 AM" },
    { value: "10:15", time: "10:15 AM", endTime: "10:20 AM" },
  ])
})
