const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export const getMinutesFromTime = (time) => {
  if (!time) return NaN

  const [hour, minute] = time.split(":").map(Number)
  return hour * 60 + minute
}

export const formatTimeValue = (minutes) => (
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
)

const formatTimeLabel = (minutes) => {
  const hour = Math.floor(minutes / 60)
  const minute = minutes % 60
  const period = hour < 12 ? "AM" : "PM"

  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${period}`
}

export const getShiftDayForDoctorDate = (doctorId, date, information) => {
  if (!doctorId || !date || !information) return null

  const employee = information.employees?.find(({ id }) => String(id) === String(doctorId))
  if (!employee?.shift_id) return null

  const [year, month, day] = date.split("-").map(Number)
  const weekday = weekdays[new Date(year, month - 1, day).getDay()]

  return information.shift_days?.find((shiftDay) => (
    String(shiftDay.shift_id) === String(employee.shift_id)
    && shiftDay.day === weekday
  )) || null
}

export const getDateUnavailableReason = (date, doctorId, information) => {
  if (!doctorId) return "doctor"
  if (!information) return "schedule"

  const isOnLeave = information.leave_applications?.some((leave) => (
    String(leave.employee_id) === String(doctorId)
    && date >= leave.start_date
    && date <= leave.end_date
  ))
  if (isOnLeave) return "leave"

  const shiftDay = getShiftDayForDoctorDate(doctorId, date, information)
  if (!shiftDay || !shiftDay.is_work_day) return "off"

  return ""
}

export const buildTimeSlots = (shiftDay, duration) => {
  const durationMinutes = Number(duration)
  const shiftStart = getMinutesFromTime(shiftDay?.start_time)
  const shiftEnd = getMinutesFromTime(shiftDay?.end_time)

  if (
    !Number.isInteger(durationMinutes)
    || durationMinutes <= 0
    || !Number.isFinite(shiftStart)
    || !Number.isFinite(shiftEnd)
    || shiftEnd <= shiftStart
  ) {
    return []
  }

  const slots = []
  for (let start = shiftStart; start < shiftEnd; start += durationMinutes) {
    const end = Math.min(start + durationMinutes, shiftEnd)
    slots.push({
      value: formatTimeValue(start),
      time: formatTimeLabel(start),
      endTime: formatTimeLabel(end),
    })
  }

  return slots
}
