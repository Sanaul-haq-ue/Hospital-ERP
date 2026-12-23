import "../../assets/css/AppointmentCreate.css"
import Avatar from "../../assets/img/Avatar.png";
import { useEffect, useRef, useState } from "react"
import { toast } from "react-toastify"
import api from "../../api/axios"
import {
  buildTimeSlots,
  formatTimeValue,
  getDateUnavailableReason,
  getMinutesFromTime,
  getShiftDayForDoctorDate,
} from "./appointmentSchedule"

const getTodayDate = () => {
  const today = new Date()

  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
}

const getUpcomingAppointmentDates = (startDate) => {
  const [year, month, day] = startDate.split("-").map(Number)
  const rangeStart = new Date(year, month - 1, day)

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(rangeStart)
    date.setDate(rangeStart.getDate() + index)

    const month = new Intl.DateTimeFormat("en-US", { month: "short" }).format(date)

    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      weekday: new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date),
      label: `${date.getDate()} ${month}`,
      monthYear: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(date),
    }
  })
}

export default function AppointmentCreate() {
  const [isAddingPatient, setIsAddingPatient] = useState(false)
  const [patientFormErrors, setPatientFormErrors] = useState({})
  const [isSavingPatient, setIsSavingPatient] = useState(false)
  const [selectedPatient, setSelectedPatient] = useState(null)
  const [patientSearch, setPatientSearch] = useState("")
  const [patientSearchResults, setPatientSearchResults] = useState([])
  const [isSearchingPatients, setIsSearchingPatients] = useState(false)
  const [patientSearchError, setPatientSearchError] = useState("")
  const [showPatientSearchResults, setShowPatientSearchResults] = useState(false)
  const [dateRangeStart, setDateRangeStart] = useState(getTodayDate)
  const [doctors, setDoctors] = useState([])
  const [appointmentTypes, setAppointmentTypes] = useState([])
  const [selectedAppointmentTypeId, setSelectedAppointmentTypeId] = useState("")
  const [selectedDoctorId, setSelectedDoctorId] = useState("")
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true)
  const [isLoadingAppointmentInformation, setIsLoadingAppointmentInformation] = useState(true)
  const [appointmentInformation, setAppointmentInformation] = useState(null)
  const [selectedAppointmentDate, setSelectedAppointmentDate] = useState(dateRangeStart)
  const [selectedTime, setSelectedTime] = useState("")
  const [customFromTime, setCustomFromTime] = useState("")
  const [customToTime, setCustomToTime] = useState("")
  const [isCustomFromTimeManuallySet, setIsCustomFromTimeManuallySet] = useState(false)
  const [isCustomToTimeManuallySet, setIsCustomToTimeManuallySet] = useState(false)
  const patientSearchInputRef = useRef(null)
  const customDateInputRef = useRef(null)
  const shouldFocusPatientSearchRef = useRef(false)
  const appointmentDates = getUpcomingAppointmentDates(dateRangeStart)
  const todayDate = getTodayDate()

  useEffect(() => {
    let isMounted = true

    api.get("/appointment/doctor/get")
      .then((response) => {
        if (isMounted) {
          const doctorOptions = response.data.doctors
          setDoctors(doctorOptions)
        }
      })
      .catch((error) => {
        if (isMounted) {
          toast.error(error.response?.data?.message || "Could not load doctors.")
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingDoctors(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    api.get("/appointment/information")
      .then((response) => {
        if (isMounted) {
          setAppointmentInformation(response.data)
          setAppointmentTypes(response.data.appointment_types)
        }
      })
      .catch((error) => {
        if (isMounted) {
          toast.error(error.response?.data?.message || "Could not load appointment information.")
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingAppointmentInformation(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    const query = patientSearch.trim()
    if (query.length < 2 || isAddingPatient) return undefined

    const controller = new AbortController()
    const timeoutId = setTimeout(async () => {
      try {
        const response = await api.get("/appointment/patients/search", {
          params: { query },
          signal: controller.signal,
        })
        if (!controller.signal.aborted) setPatientSearchResults(response.data.patients)
      } catch (error) {
        if (!controller.signal.aborted) {
          setPatientSearchError(error.response?.data?.message || "Could not search patients. Please try again.")
        }
      } finally {
        if (!controller.signal.aborted) setIsSearchingPatients(false)
      }
    }, 300)

    return () => {
      clearTimeout(timeoutId)
      controller.abort()
    }
  }, [patientSearch, isAddingPatient])

  useEffect(() => {
    if (!isAddingPatient && shouldFocusPatientSearchRef.current) {
      shouldFocusPatientSearchRef.current = false
      patientSearchInputRef.current?.focus()
    }
  }, [isAddingPatient])

  const handlePatientSearchChange = (event) => {
    const value = event.target.value
    const hasSearchQuery = value.trim().length >= 2
    setPatientSearch(value)
    setPatientSearchResults([])
    setPatientSearchError("")
    setIsSearchingPatients(hasSearchQuery)
    setShowPatientSearchResults(hasSearchQuery)
  }

  const selectPatient = (patient) => {
    setSelectedPatient(patient)
    setPatientSearch("")
    setPatientSearchResults([])
    setPatientSearchError("")
    setIsSearchingPatients(false)
    setShowPatientSearchResults(false)
  }

  const savePatient = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const patient = Object.fromEntries(formData.entries())
    setPatientFormErrors({})
    setIsSavingPatient(true)

    try {
      const response = await api.post("/appointment/patient-store", patient)
      selectPatient(response.data.patient)
      setIsAddingPatient(false)
      form.reset()
      toast.success(response.data.message || "Patient saved successfully.")
    } catch (error) {
      const validationErrors = error.response?.data?.errors
      if (error.response?.status === 422 && validationErrors) {
        setPatientFormErrors(validationErrors)
        return
      }

      toast.error(error.response?.data?.message || "Could not save patient. Please try again.")
    } finally {
      setIsSavingPatient(false)
    }
  }

  const patientFieldError = (field) => patientFormErrors[field]?.[0]
  const selectedDoctor = doctors.find((doctor) => String(doctor.employee_id) === selectedDoctorId)
  const selectedAppointmentType = appointmentTypes.find((type) => (
    String(type.id) === selectedAppointmentTypeId
  ))
  const availableAppointmentDates = appointmentDates.filter(({ value }) => (
    !getDateUnavailableReason(value, selectedDoctorId, appointmentInformation)
  ))
  const currentDateUnavailableReason = getDateUnavailableReason(
    selectedAppointmentDate,
    selectedDoctorId,
    appointmentInformation,
  )
  const effectiveSelectedAppointmentDate = selectedDoctorId && appointmentInformation && currentDateUnavailableReason
    ? availableAppointmentDates[0]?.value || ""
    : selectedAppointmentDate
  const selectedDateDetails = appointmentDates.find(({ value }) => value === effectiveSelectedAppointmentDate)
  const selectedDateUnavailableReason = getDateUnavailableReason(
    effectiveSelectedAppointmentDate,
    selectedDoctorId,
    appointmentInformation,
  )
  const selectedShiftDay = getShiftDayForDoctorDate(
    selectedDoctorId,
    effectiveSelectedAppointmentDate,
    appointmentInformation,
  )
  const selectedConfiguration = appointmentInformation?.configurations?.find((configuration) => (
    String(configuration.doctor_id) === selectedDoctorId
    && String(configuration.appointment_type_id) === selectedAppointmentTypeId
  ))
  const timeSlots = selectedDateUnavailableReason
    ? []
    : buildTimeSlots(selectedShiftDay, selectedConfiguration?.duration)
  const hasAppointmentSchedule = Boolean(
    !selectedDateUnavailableReason
    && selectedConfiguration
    && timeSlots.length,
  )
  const shiftStartTime = selectedShiftDay?.start_time?.slice(0, 5) || ""
  const shiftEndTime = selectedShiftDay?.end_time?.slice(0, 5) || ""

  const clearTimeSelection = () => {
    setSelectedTime("")
    setCustomFromTime("")
    setCustomToTime("")
    setIsCustomFromTimeManuallySet(false)
    setIsCustomToTimeManuallySet(false)
  }

  const getAvailabilityMessage = () => {
    if (!selectedDoctorId) return "Select a provider to view available times."
    if (!selectedAppointmentTypeId) return "Select a visit type to view available times."
    if (isLoadingAppointmentInformation) return "Loading the provider schedule..."
    if (!appointmentInformation) return "Provider schedule information is unavailable."
    if (!effectiveSelectedAppointmentDate) return "No available dates in this range. Choose a custom date."
    if (selectedDateUnavailableReason === "leave") return "This provider is on approved leave for this date."
    if (selectedDateUnavailableReason === "off") return "This provider does not work on this day."
    if (!selectedConfiguration) return "No active visit duration is configured for this provider and visit type."
    if (!timeSlots.length) return "No working time is configured for this date."
    return ""
  }

  const openCustomDatePicker = () => {
    const input = customDateInputRef.current
    if (typeof input?.showPicker === "function") input.showPicker()
    else input?.click()
  }

  return (
    <>
      {/* <header className="appointment-header">
        <div>
          <h1 className="appointment-title">Create appointment</h1>
          <p className="appointment-subtitle">
            Choose a patient, provider, and time, then add the visit details.
          </p>
        </div>
        <span className="appointment-header-icon material-symbols-outlined" aria-hidden="true">
          event_available
        </span>
      </header> */}

      <div className="appointment-form-layout">
        <section className="appointment-section">
          <div className="appointment-section-heading">
            <span className="appointment-step">01</span>
            <div>
              <h2>Patient and provider</h2>
              {/* <p>Select who the appointment is for and who they will see.</p> */}
            </div>
          </div>

          <div className="row g-4">
            <div className="col-12 col-lg-4">
              <label className="field-label" htmlFor="patientSearch">Patient <span className="required-mark">*</span></label>
              <div className="input-icon-wrap appointment-input-wrap">
                <span className="material-symbols-outlined icon-start" aria-hidden="true">search</span>
                <input
                  id="patientSearch"
                  ref={patientSearchInputRef}
                  type="search"
                  className="form-control has-icon-start"
                  placeholder="Search by patient ID, name, or phone"
                  value={patientSearch}
                  onChange={handlePatientSearchChange}
                  disabled={isAddingPatient}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showPatientSearchResults}
                  aria-controls="patientSearchResults"
                />
              </div>
              {showPatientSearchResults && patientSearch.trim().length >= 2 && !isAddingPatient && (
                <div id="patientSearchResults" className="patient-search-results" role="region" aria-label="Patient search results">
                  {isSearchingPatients ? (
                    <div className="patient-search-message" role="status">Searching patients...</div>
                  ) : patientSearchError ? (
                    <div className="patient-search-message" role="alert">{patientSearchError}</div>
                  ) : patientSearchResults.length > 0 ? (
                    patientSearchResults.map((patient) => (
                      <button
                        key={patient.id}
                        type="button"
                        className="patient-search-result"
                        onClick={() => selectPatient(patient)}
                        aria-label={`Select ${patient.name}, patient ID P-${String(patient.id).padStart(6, "0")}, phone ${patient.phone}`}
                      >
                        <span className="patient-search-result-name">{patient.name}</span>
                        <span className="patient-search-result-meta">
                          P-{String(patient.id).padStart(6, "0")} <span aria-hidden="true">·</span> {patient.phone}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="patient-search-message" role="status">No matching patients found.</div>
                  )}
                </div>
              )}
              {!isAddingPatient ? (
                <>
                  {selectedPatient && (
                    <div className="person-card">
                      <img className="person-avatar" alt="Patient avatar" src={Avatar} />
                      <div className="person-card-details">
                        <p className="person-name">
                          {selectedPatient.name}
                          <span className="person-id">P-{String(selectedPatient.id).padStart(6, "0")}</span>
                        </p>
                        <p className="person-meta">
                          {selectedPatient.gender || "Gender not specified"}
                          <span aria-hidden="true">·</span> {selectedPatient.phone}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn-change"
                        onClick={() => {
                          setSelectedPatient(null)
                          patientSearchInputRef.current?.focus()
                        }}
                      >
                        Change
                      </button>
                    </div>
                  )}
                  <div className="patient-add-prompt">
                    <button type="button" onClick={() => {
                      setPatientFormErrors({})
                      setPatientSearch("")
                      setPatientSearchResults([])
                      setPatientSearchError("")
                      setIsSearchingPatients(false)
                      setShowPatientSearchResults(false)
                      setIsAddingPatient(true)
                    }}>
                      <span className="material-symbols-outlined" aria-hidden="true">person_add</span>
                      Add new patient
                    </button>
                  </div>
                </>
              ) : (
                <div className="inline-patient-form">
                  <div className="inline-patient-form-heading">
                    <div>
                      <h3>New patient details</h3>
                      {/* <p>Add the basic information, then continue with this appointment.</p> */}
                    </div>
                    <button type="button" className="patient-back-link" onClick={() => {
                      setPatientFormErrors({})
                      shouldFocusPatientSearchRef.current = true
                      setIsAddingPatient(false)
                    }}>
                      Back to search
                    </button>
                  </div>
                  <form onSubmit={savePatient}>
                    <div className="row g-3">
                      <div className="col-12 col-md-6">
                        <label className="field-label" htmlFor="newPatientName">Full name <span className="required-mark">*</span></label>
                        <input
                          id="newPatientName"
                          name="name"
                          className="form-control"
                          type="text"
                          placeholder="Enter patient’s full name"
                          maxLength="255"
                          required
                          aria-invalid={Boolean(patientFieldError("name"))}
                          aria-describedby={patientFieldError("name") ? "newPatientNameError" : undefined}
                        />
                        {patientFieldError("name") && <small id="newPatientNameError" className="text-danger" role="alert">{patientFieldError("name")}</small>}
                      </div>
                      <div className="col-12 col-md-6">
                        <label className="field-label" htmlFor="newPatientPhone">Phone number <span className="required-mark">*</span></label>
                        <input
                          id="newPatientPhone"
                          name="phone"
                          className="form-control"
                          type="tel"
                          placeholder="01XXXXXXXXX"
                          inputMode="numeric"
                          pattern="01[3-9][0-9]{8}"
                          maxLength="11"
                          required
                          aria-invalid={Boolean(patientFieldError("phone"))}
                          aria-describedby={patientFieldError("phone") ? "newPatientPhoneError" : undefined}
                        />
                        {patientFieldError("phone") && <small id="newPatientPhoneError" className="text-danger" role="alert">{patientFieldError("phone")}</small>}
                      </div>
                      <div className="col-12 col-sm-6">
                        <label className="field-label" htmlFor="newPatientGender">Gender <span className="field-optional">(Optional)</span></label>
                        <select id="newPatientGender" name="gender" className="form-select" defaultValue="">
                          <option value="">Select gender</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div className="col-12 col-sm-6">
                        <label className="field-label" htmlFor="newPatientDob">Date of birth <span className="field-optional">(Optional)</span></label>
                        <input id="newPatientDob" name="date_of_birth" className="form-control" type="date" />
                      </div>
                      <div className="col-12">
                        <label className="field-label" htmlFor="newPatientEmail">Email <span className="field-optional">(Optional)</span></label>
                        <input
                          id="newPatientEmail"
                          name="email"
                          className="form-control"
                          type="email"
                          placeholder="patient@example.com"
                          maxLength="255"
                          aria-invalid={Boolean(patientFieldError("email"))}
                          aria-describedby={patientFieldError("email") ? "newPatientEmailError" : undefined}
                        />
                        {patientFieldError("email") && <small id="newPatientEmailError" className="text-danger" role="alert">{patientFieldError("email")}</small>}
                      </div>
                      <div className="col-12 inline-patient-actions">
                        <span className="inline-form-hint"><span className="required-mark">*</span> Required to register a patient</span>
                        <button type="submit" className="btn-brand d-inline-flex align-items-center gap-2" disabled={isSavingPatient}>
                          {isSavingPatient ? "Saving..." : "Save and select patient"}
                          <span className="material-symbols-outlined icon-18" aria-hidden="true">check</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}
            </div>

            <div className="col-12 col-lg-4">
              <label className="field-label" htmlFor="providerSelect">Provider</label>
              <div className="input-icon-wrap appointment-input-wrap">
                <select
                  className="form-select has-icon-end"
                  id="providerSelect"
                  value={selectedDoctorId}
                  onChange={(event) => {
                    setSelectedDoctorId(event.target.value)
                    clearTimeSelection()
                  }}
                  disabled={isLoadingDoctors || doctors.length === 0}
                >
                  <option value="">
                    {isLoadingDoctors ? "Loading doctors..." : doctors.length ? "Select a doctor" : "No doctors available"}
                  </option>
                  {doctors.map((doctor) => (
                    <option key={doctor.employee_id} value={doctor.employee_id}>{doctor.name}</option>
                  ))}
                </select>
                <span className="material-symbols-outlined icon-end" aria-hidden="true">expand_more</span>
              </div>
              {selectedDoctor && (
                <div className="person-card provider-card">
                  <span className="provider-avatar material-symbols-outlined" aria-hidden="true">stethoscope</span>
                  <div className="person-card-details">
                    <p className="person-name">{selectedDoctor.name}</p>
                    <p className="person-meta">
                      {selectedDoctor.qualification || "—"} <span aria-hidden="true">·</span> {selectedDoctor.department || "—"}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="col-12 col-lg-4">
              <label className="field-label" htmlFor="appointmentType">Visit type <span style={{ color: 'red' }}>*</span></label>
              <div className="input-icon-wrap appointment-input-wrap">
                <select
                  className="form-select has-icon-end"
                  id="appointmentType"
                  value={selectedAppointmentTypeId}
                  onChange={(event) => {
                    setSelectedAppointmentTypeId(event.target.value)
                    clearTimeSelection()
                  }}
                  required
                >
                  <option value="">
                    {isLoadingAppointmentInformation
                      ? "Loading appointment types..."
                      : appointmentTypes.length
                        ? "Select an appointment type"
                        : "No appointment types available"}
                  </option>
                  {appointmentTypes.map((type) => (
                    <option key={type.id} value={type.id}>{type.name}</option>
                  ))}
                </select>
                <span className="material-symbols-outlined icon-end" aria-hidden="true">expand_more</span>
              </div>
              {selectedAppointmentTypeId && (
                <div className="person-card provider-card">
                  <span className="provider-avatar material-symbols-outlined" aria-hidden="true">event_available</span>
                  <div className="person-card-details">
                    <p className="person-name">{selectedAppointmentType?.name || "Selected visit type"}</p>
                    <p className="person-meta">
                      {isLoadingAppointmentInformation
                        ? "Loading visit details..."
                        : !appointmentInformation
                          ? "Visit details are unavailable."
                          : !selectedDoctorId
                            ? "Select a provider to see duration and price."
                            : selectedConfiguration
                              ? `Duration: ${selectedConfiguration.duration} minutes · Price: ৳ ${Number(selectedConfiguration.price).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : "No active configuration for this provider and visit type."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="appointment-section">
          <div className="appointment-section-heading">
            <span className="appointment-step">02</span>
            <div>
              <h2>Date and time</h2>
              <p>Choose an appointment date and an available time slot.</p>
            </div>
          </div>

          <div className="appointment-schedule">
            <div className="schedule-date-heading">
              <span className="schedule-label">Schedule date</span>
              <div className="schedule-date-controls">
                <span className="schedule-month-badge">
                  <span className="material-symbols-outlined" aria-hidden="true">calendar_month</span>
                  {selectedDateDetails?.monthYear || appointmentDates[0].monthYear}
                </span>
                <button
                  type="button"
                  className="schedule-custom-date-button"
                  onClick={openCustomDatePicker}
                  disabled={!selectedDoctorId || isLoadingAppointmentInformation || !appointmentInformation}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">event</span>
                  Custom date
                </button>
                <input
                  ref={customDateInputRef}
                  className="schedule-custom-date-input"
                  type="date"
                  min={getTodayDate()}
                  value={effectiveSelectedAppointmentDate}
                  disabled={!selectedDoctorId || isLoadingAppointmentInformation || !appointmentInformation}
                  onChange={(event) => {
                    const date = event.target.value
                    if (!date) return
                    const unavailableReason = getDateUnavailableReason(date, selectedDoctorId, appointmentInformation)
                    if (unavailableReason) {
                      toast.info(unavailableReason === "leave"
                        ? "This provider is on approved leave for that date."
                        : "This provider is not available on that date.")
                      return
                    }

                    setDateRangeStart(date)
                    setSelectedAppointmentDate(date)
                    clearTimeSelection()
                  }}
                  aria-label="Choose a custom appointment date"
                  tabIndex={-1}
                />
              </div>
              <div className="schedule-time-legend" aria-label="Time slot status">
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-booked" aria-hidden="true" />
                  Today's date
                </span>
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-selected" aria-hidden="true" />
                  Selected
                </span>
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-selected" aria-hidden="true" />
                  Half-day schedule
                </span>
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-not-available" aria-hidden="true" />
                  Not available
                </span>
              </div>
            </div>

            <div className="schedule-date-grid" role="group" aria-label="Choose appointment date">
              {appointmentDates.map((date) => {
                const unavailableReason = getDateUnavailableReason(date.value, selectedDoctorId, appointmentInformation)
                const unavailableLabel = unavailableReason === "leave"
                  ? "Provider on approved leave"
                  : unavailableReason === "off"
                    ? "Provider off day"
                    : unavailableReason
                      ? "Provider schedule unavailable"
                      : ""
                const isBlockedDate = unavailableReason === "leave" || unavailableReason === "off"

                return (
                  <button
                    key={date.value}
                    type="button"
                    className={`schedule-date-card${effectiveSelectedAppointmentDate === date.value ? " is-selected" : ""}${date.value === todayDate ? " is-first-date" : ""}${isBlockedDate ? " is-unavailable" : ""}`}
                    onClick={() => {
                      setSelectedAppointmentDate(date.value)
                      clearTimeSelection()
                    }}
                    disabled={Boolean(unavailableReason)}
                    title={unavailableLabel}
                    aria-pressed={effectiveSelectedAppointmentDate === date.value}
                    aria-label={`${date.weekday}, ${date.label}${unavailableLabel ? `, ${unavailableLabel}` : ""}`}
                  >
                    <span className="schedule-date-weekday">{date.weekday}</span>
                    <span className="schedule-date-label">{date.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="schedule-time-heading">
              <span className="schedule-label">
                Available time{selectedDoctor ? ` (${selectedDoctor.shift || "No shift assigned"})` : ""}
              </span>
              <div className="schedule-time-legend" aria-label="Time slot status">
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-available" aria-hidden="true" />
                  Available
                </span>
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-selected" aria-hidden="true" />
                  Selected
                </span>
                <span className="schedule-legend-item">
                  <span className="schedule-legend-dot is-booked" aria-hidden="true" />
                  Booked
                </span>
              </div>
            </div>

            <div className="schedule-time-options">
              <div className="time-slot-grid">
                {timeSlots.length ? timeSlots.map(({ value, time, endTime }) => (
                  <button
                    key={value}
                    type="button"
                    className={`time-slot-btn${selectedTime === value ? " is-selected" : ""}`}
                    onClick={() => {
                      setCustomFromTime("")
                      setCustomToTime("")
                      setIsCustomFromTimeManuallySet(false)
                      setIsCustomToTimeManuallySet(false)
                      setSelectedTime(value)
                    }}
                    title={`${time} to ${endTime}`}
                    aria-pressed={selectedTime === value}
                    aria-label={`${time} to ${endTime}, ${selectedTime === value ? "Selected" : "Available"}`}
                  >
                    {time}
                  </button>
                )) : (
                  <p className="schedule-empty-message" role="status">{getAvailabilityMessage()}</p>
                )}
              </div>
              <div className="schedule-custom-time-panel">
                <span className="schedule-custom-time-title">Custom time range</span>
                <div className="schedule-custom-time-picker" role="group" aria-label="Custom time range">
                  <label className="schedule-custom-time-field" htmlFor="customTimeFrom">
                    <span>From</span>
                    <input
                      id="customTimeFrom"
                      className="schedule-custom-time-input"
                      type="time"
                      value={customFromTime}
                      min={shiftStartTime}
                      max={shiftEndTime}
                      disabled={!hasAppointmentSchedule}
                      onChange={(event) => {
                        const time = event.target.value
                        setCustomFromTime(time)
                        setIsCustomFromTimeManuallySet(Boolean(time))
                        if (!isCustomToTimeManuallySet) {
                          const suggestedEnd = Math.min(
                            getMinutesFromTime(time) + Number(selectedConfiguration.duration),
                            getMinutesFromTime(shiftEndTime),
                          )
                          setCustomToTime(formatTimeValue(suggestedEnd))
                        }
                        setSelectedTime("")
                      }}
                      aria-label="Custom range start time"
                    />
                  </label>
                  <label className="schedule-custom-time-field" htmlFor="customTimeTo">
                    <span>To</span>
                    <input
                      id="customTimeTo"
                      className="schedule-custom-time-input"
                      type="time"
                      value={customToTime}
                      min={customFromTime || shiftStartTime}
                      max={shiftEndTime}
                      disabled={!hasAppointmentSchedule}
                      onChange={(event) => {
                        const time = event.target.value
                        setCustomToTime(time)
                        setIsCustomToTimeManuallySet(Boolean(time))
                        if (!isCustomFromTimeManuallySet) {
                          const suggestedStart = Math.max(
                            getMinutesFromTime(time) - Number(selectedConfiguration.duration),
                            getMinutesFromTime(shiftStartTime),
                          )
                          setCustomFromTime(formatTimeValue(suggestedStart))
                        }
                        setSelectedTime("")
                      }}
                      aria-label="Custom range end time"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="appointment-section">
          <div className="appointment-section-heading">
            <span className="appointment-step">03</span>
            <div>
              <h2>Visit details</h2>
              <p>Add the reason for the visit and any helpful staff notes.</p>
            </div>
          </div>

          <div className="row g-4">
            <div className="col-12 col-lg-6">
              <label className="field-label" htmlFor="visitReason">Reason for visit</label>
              <textarea
                className="form-control"
                id="visitReason"
                rows="4"
                placeholder="Briefly describe the reason for this appointment"
              />
            </div>
            <div className="col-12 col-lg-6">
              <label className="field-label" htmlFor="internalNote">
                Staff note <span className="field-optional">Optional · visible to clinic staff</span>
              </label>
              <textarea
                className="form-control"
                id="internalNote"
                rows="4"
                placeholder="Add any details the clinic team should know"
              />
            </div>
          </div>
        </section>
      </div>

      <footer className="appointment-footer">
        <button type="button" className="btn-cancel-link">Cancel</button>
        <button type="button" className="btn-brand d-inline-flex align-items-center gap-2">
          Create appointment
          <span className="material-symbols-outlined icon-18" aria-hidden="true">arrow_forward</span>
        </button>
      </footer>
    </>
  )
}
