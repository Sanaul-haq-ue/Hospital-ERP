import { useEffect, useRef, useState } from 'react'
import { toast } from 'react-toastify'
import api from '../../api/axios'
import '../../assets/css/ApplyForLeave.css'
import { hasPermission } from "../../utils/permissions";

const fetchLeaveApplications = () => api.get('/leave-apply')
const fetchLeaveApplicationYears = () => api.get('/leave-apply/years')

const validationFieldLabels = {
    submission_key: 'Submission',
    leave_type_id: 'Leave classification',
    duration_scheme: 'Duration scheme',
    start_date: 'Start date',
    end_date: 'End date',
    reason: 'Reason for leave',
    contact_phone: 'Contact number',
    alternate_address: 'Alternate address',
    acknowledged: 'Confirmation',
    attachments: 'Supporting documents',
}

const showValidationToasts = (errors) => {
    Object.entries(errors).forEach(([field, messages]) => {
        const fieldName = field.replace(/\.\d+$/, '')
        const fieldLabel = validationFieldLabels[fieldName]
            || fieldName.replace(/_/g, ' ')
        const messagesForField = Array.isArray(messages) ? messages : [messages]

        messagesForField.forEach((message) => toast.error(`${fieldLabel}: ${message}`))
    })
}

const normalizeValidationErrors = (errors) => Object.entries(errors).reduce((normalized, [field, messages]) => {
    const fieldName = field.replace(/\.\d+$/, '')
    const messagesForField = Array.isArray(messages) ? messages : [messages]
    normalized[fieldName] = [...(normalized[fieldName] || []), ...messagesForField]
    return normalized
}, {})

const formatDate = (value) => {
    if (!value) return '—'

    const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
    if (Number.isNaN(date.getTime())) return '—'

    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(date)
}

const formatDateTime = (value) => {
    if (!value) return '—'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '—'

    return new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(date)
}

const getLocalDateString = (date = new Date()) => [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
].join('-')

const getLeaveDayCount = (application) => {
    if (application.duration_scheme === 'first-half' || application.duration_scheme === 'last-half') {
        return 0.5
    }

    const start = new Date(`${application.start_date}T00:00:00Z`)
    const end = new Date(`${application.end_date}T00:00:00Z`)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null

    return Math.round((end.getTime() - start.getTime()) / 86400000) + 1
}

const getLeaveDayCountInYear = (application, year) => {
    if (application.duration_scheme === 'first-half' || application.duration_scheme === 'last-half') {
        return application.start_date?.startsWith(`${year}-`) ? 0.5 : 0
    }

    const start = new Date(`${application.start_date}T00:00:00Z`)
    const end = new Date(`${application.end_date}T00:00:00Z`)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null

    const yearStart = Date.UTC(year, 0, 1)
    const yearEnd = Date.UTC(year, 11, 31)
    const firstLeaveDay = Math.max(start.getTime(), yearStart)
    const lastLeaveDay = Math.min(end.getTime(), yearEnd)
    if (lastLeaveDay < firstLeaveDay) return 0

    return Math.floor((lastLeaveDay - firstLeaveDay) / 86400000) + 1
}

const formatDayCount = (days) => new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
}).format(days)

const formatLeaveDays = (application) => {
    const days = getLeaveDayCount(application)
    if (days === null) return '—'
    return `${days} ${days === 1 ? 'Day' : 'Days'}`
}

const getExpectedReturnDate = (application) => {
    const isFirstHalf = application.duration_scheme === 'first-half'
    const lastLeaveDate = application.duration_scheme === 'multiple-days'
        ? application.end_date
        : application.start_date

    if (!lastLeaveDate) return '—'

    const returnDate = new Date(`${lastLeaveDate}T00:00:00Z`)
    if (Number.isNaN(returnDate.getTime())) return '—'

    if (!isFirstHalf) returnDate.setUTCDate(returnDate.getUTCDate() + 1)

    return formatDate(returnDate.toISOString().slice(0, 10))
}

const getAttachmentCount = (application) => Number(
    application?.attachment_count ?? application?.attachments?.length ?? 0
)

const formatDurationScheme = (scheme) => ({
    'single-day': 'Single Day',
    'first-half': 'First Half',
    'last-half': 'Last Half',
    'multiple-days': 'Multiple Days',
}[scheme] || scheme || '—')

const durationBadgeClasses = {
    'single-day': 'badge-leave--annual',
    'first-half': 'badge-leave--casual',
    'last-half': 'badge-leave--sick',
    'multiple-days': 'badge-leave--hourly',
}

const statusPriority = {
    pending: 0,
    approved: 1,
    rejected: 2,
    'cancel-request': 3,
    cancelled: 4,
}
const statusBadgeStyles = {
    pending: { className: 'badge-status--pending', icon: 'schedule' },
    approved: { className: 'badge-status--approved', icon: 'check' },
    rejected: { className: 'badge-status--rejected', icon: 'close' },
    cancelled: { className: 'badge-status--cancelled', icon: 'block' },
    'cancel-request': { className: 'badge-status--cancel-requested', icon: 'pending_actions' },
}
const statusActivityDotClasses = {
    pending: 'activity-dot--amber',
    approved: 'activity-dot--emerald',
    rejected: 'activity-dot--rejected',
    cancelled: 'activity-dot--cancelled',
    'cancel-request': 'activity-dot--cancel-requested',
}
const APPLICATIONS_PER_PAGE = 10

const normalizeStatus = (status) => {
    const normalizedStatus = (status || 'pending')
        .trim()
        .toLowerCase()
        .replace(/[\s_]+/g, '-')

    return normalizedStatus === 'cancel-requested' ? 'cancel-request' : normalizedStatus
}

const formatStatusLabel = (status) => {
    const normalizedStatus = normalizeStatus(status)
    if (normalizedStatus === 'cancel-request') return 'Cancel Request'

    return normalizedStatus.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const getLeaveApplicationEditStatusMessage = (status) => {
    const messages = {
        approved: 'This application has already been approved.',
        rejected: 'This application has already been rejected.',
        cancelled: 'This application has already been cancelled.',
        'cancel-request': 'A cancellation request has already been submitted for this application.',
    }

    return messages[normalizeStatus(status)]
        || `This application cannot be updated while its status is ${formatStatusLabel(status).toLowerCase()}.`
}

const getLeaveTypeBadgeClass = (name = '') => {
    if (/sick/i.test(name)) return 'badge-leave--sick'
    if (/study/i.test(name)) return 'badge-leave--study'
    if (/casual/i.test(name)) return 'badge-leave--casual'
    if (/hourly/i.test(name)) return 'badge-leave--hourly'
    return 'badge-leave--annual'
}

export default function ApplyForLeave() {
    const [employeeLinkStatus, setEmployeeLinkStatus] = useState('checking')
    const [employeeLinkError, setEmployeeLinkError] = useState('')
    const [leaveTypes, setLeaveTypes] = useState([])
    const [leaveTypesLoading, setLeaveTypesLoading] = useState(true)
    const [leaveTypesError, setLeaveTypesError] = useState('')
    const [leaveApplications, setLeaveApplications] = useState([])
    const [leaveApplicationsLoading, setLeaveApplicationsLoading] = useState(true)
    const [leaveApplicationsError, setLeaveApplicationsError] = useState('')
    const [leaveTypeFilter, setLeaveTypeFilter] = useState('')
    const [leaveStatusFilter, setLeaveStatusFilter] = useState('')
    const [leaveYearFilter, setLeaveYearFilter] = useState('')
    const [leaveYears, setLeaveYears] = useState([])
    const [applicationIdSearch, setApplicationIdSearch] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const [selectedLeaveApplication, setSelectedLeaveApplication] = useState(null)
    const [leaveApplicationToEdit, setLeaveApplicationToEdit] = useState(null)
    const [editForm, setEditForm] = useState(null)
    const [editAttachments, setEditAttachments] = useState([])
    const [removedEditAttachmentNumbers, setRemovedEditAttachmentNumbers] = useState([])
    const [editClientErrors, setEditClientErrors] = useState({})
    const [isUpdatingLeaveApplication, setIsUpdatingLeaveApplication] = useState(false)
    const [leaveApplicationToCancel, setLeaveApplicationToCancel] = useState(null)
    const [cancellationReason, setCancellationReason] = useState('')
    const [isRequestingCancellation, setIsRequestingCancellation] = useState(false)
    const [downloadingAttachmentNumber, setDownloadingAttachmentNumber] = useState(null)
    const [selectedLeaveTypeId, setSelectedLeaveTypeId] = useState('')
    const [durationScheme, setDurationScheme] = useState('single-day')
    const [singleDate, setSingleDate] = useState('')
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [leaveReason, setLeaveReason] = useState('')
    const [contactPhone, setContactPhone] = useState('')
    const [alternateAddress, setAlternateAddress] = useState('')
    const [acknowledged, setAcknowledged] = useState(false)
    const [attachments, setAttachments] = useState([])
    const [clientErrors, setClientErrors] = useState({})
    const [isSubmitting, setIsSubmitting] = useState(false)
    const nextAttachmentId = useRef(0)
    const submissionKeyRef = useRef('')

    const currentYear = String(new Date().getFullYear())
    const currentYearApplications = leaveApplications.filter((application) => (
        String(application.application_id || '').startsWith(`${currentYear}-`)
    ))
    const countApplicationsByStatus = (status) => currentYearApplications.filter(
        (application) => normalizeStatus(application.status) === status
    ).length
    const formatApplicationSummaryValue = (value) => (
        leaveApplicationsLoading ? '...' : leaveApplicationsError ? '—' : value
    )

    const normalizedApplicationIdSearch = applicationIdSearch.trim().toLowerCase()
    const filteredLeaveApplications = leaveApplications.filter((application) => {
        const applicationId = String(application.application_id || '').toLowerCase()
        const displayedApplicationId = `lv-${applicationId}`
        const matchesApplicationId = !normalizedApplicationIdSearch
            || applicationId.includes(normalizedApplicationIdSearch)
            || displayedApplicationId.includes(normalizedApplicationIdSearch)

        return matchesApplicationId
            && (!leaveTypeFilter || String(application.leave_type_id) === leaveTypeFilter)
            && (!leaveStatusFilter || normalizeStatus(application.status) === leaveStatusFilter)
            && (!leaveYearFilter || String(application.application_id).startsWith(`${leaveYearFilter}-`))
    })
    const sortedLeaveApplications = [...filteredLeaveApplications].sort((first, second) => {
        const priorityDifference = (statusPriority[normalizeStatus(first.status)] ?? 4)
            - (statusPriority[normalizeStatus(second.status)] ?? 4)
        if (priorityDifference !== 0) return priorityDifference

        return new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
    })
    const totalPages = Math.ceil(sortedLeaveApplications.length / APPLICATIONS_PER_PAGE)
    const pageStartIndex = (currentPage - 1) * APPLICATIONS_PER_PAGE
    const paginatedLeaveApplications = sortedLeaveApplications.slice(
        pageStartIndex,
        pageStartIndex + APPLICATIONS_PER_PAGE
    )
    const selectedApplicationStatus = selectedLeaveApplication
        ? normalizeStatus(selectedLeaveApplication.status)
        : ''
    const selectedApplicationStatusStyle = statusBadgeStyles[selectedApplicationStatus]
    const leaveApplicationEditStatus = leaveApplicationToEdit
        ? normalizeStatus(leaveApplicationToEdit.status)
        : ''
    const isEditApplicationPending = leaveApplicationEditStatus === 'pending'
    const existingEditAttachments = leaveApplicationToEdit?.attachment_files || []
    const retainedEditAttachmentCount = existingEditAttachments.filter(
        (attachment) => !removedEditAttachmentNumbers.includes(attachment.number)
    ).length
    const selectedApplicantName = selectedLeaveApplication?.employee?.full_name || [
        selectedLeaveApplication?.user?.first_name,
        selectedLeaveApplication?.user?.last_name,
    ].filter(Boolean).join(' ') || 'Applicant'
    const leaveCancellationStatus = leaveApplicationToCancel
        ? normalizeStatus(leaveApplicationToCancel.status)
        : ''
    const leaveCancellationStatusLabel = leaveApplicationToCancel
        ? formatStatusLabel(leaveApplicationToCancel.status)
        : ''
    const leaveCancellationStatusStyle = statusBadgeStyles[leaveCancellationStatus]
    const todayDate = getLocalDateString()
    const isApprovedLeaveOngoing = leaveCancellationStatus === 'approved'
        && Boolean(leaveApplicationToCancel?.start_date && leaveApplicationToCancel?.end_date)
        && leaveApplicationToCancel.start_date <= todayDate
        && leaveApplicationToCancel.end_date >= todayDate

    const downloadAttachment = async (attachmentNumber) => {
        if (!selectedLeaveApplication) return

        setDownloadingAttachmentNumber(attachmentNumber)
        try {
            const response = await api.get(
                `/leave-apply/${encodeURIComponent(selectedLeaveApplication.application_id)}/attachments/${attachmentNumber}`,
                { responseType: 'blob' }
            )
            const contentDisposition = response.headers['content-disposition'] || ''
            const filename = contentDisposition.match(/filename="?([^";]+)"?/i)?.[1]
                || `LV-${selectedLeaveApplication.application_id}-${String(attachmentNumber).padStart(2, '0')}`
            const objectUrl = window.URL.createObjectURL(response.data)
            const link = document.createElement('a')
            link.href = objectUrl
            link.download = filename
            document.body.appendChild(link)
            link.click()
            link.remove()
            window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000)
        } catch {
            toast.error('Could not download this supporting document. Please try again.')
        } finally {
            setDownloadingAttachmentNumber(null)
        }
    }

    const loadLeaveApplications = async () => {
        setLeaveApplicationsLoading(true)
        setLeaveApplicationsError('')

        try {
            const response = await fetchLeaveApplications()
            setLeaveApplications(response.data)
            setCurrentPage(1)
        } catch (error) {
            const message = error.response?.data?.message || 'Could not load leave applications.'
            setLeaveApplicationsError(message)
            toast.error(message)
        } finally {
            setLeaveApplicationsLoading(false)
        }
    }

    const loadLeaveApplicationYears = async () => {
        try {
            const response = await fetchLeaveApplicationYears()
            setLeaveYears(response.data.map(String))
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not load leave application years.')
        }
    }

    const handleRequestCancellation = async () => {
        if (!leaveApplicationToCancel || !['pending', 'approved'].includes(leaveCancellationStatus)) return
        if (isApprovedLeaveOngoing) return

        const reason = cancellationReason.trim()
        if (leaveCancellationStatus === 'approved' && !reason) {
            toast.error('Enter a reason for the cancellation request.')
            return
        }

        setIsRequestingCancellation(true)
        try {
            const response = await api.post(
                `/leave-apply/${encodeURIComponent(leaveApplicationToCancel.application_id)}/cancel-request`,
                leaveCancellationStatus === 'approved' ? { reason } : {}
            )
            const updatedApplication = response.data
            setLeaveApplications((applications) => applications.map((application) => (
                application.id === updatedApplication.id ? updatedApplication : application
            )))
            setLeaveApplicationToCancel(updatedApplication)
            setCancellationReason('')
            toast.success(updatedApplication.status === 'cancelled'
                ? 'Leave application cancelled.'
                : 'Cancellation request submitted.')
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not submit the cancellation request.')
        } finally {
            setIsRequestingCancellation(false)
        }
    }

    useEffect(() => {
        let isCurrent = true

        const loadPageData = async () => {
            try {
                const response = await api.get('/leave-apply/employee-link-status')
                const status = response.data.status
                if (!['linked', 'not_linked', 'multiple_employees'].includes(status)) {
                    throw new Error('Could not verify your employee profile. Refresh this page or contact HR.')
                }

                if (!isCurrent) return
                setEmployeeLinkStatus(status)
                if (status !== 'linked') return
            } catch (error) {
                if (isCurrent) {
                    setEmployeeLinkError(
                        error.response?.data?.message
                        || error.message
                        || 'Could not verify your employee profile. Refresh this page or contact HR.'
                    )
                    setEmployeeLinkStatus('error')
                }
                return
            }

            api.get('/leave-types')
                .then((response) => {
                    if (isCurrent) setLeaveTypes(response.data)
                })
                .catch((error) => {
                    if (isCurrent) {
                        setLeaveTypesError(error.response?.data?.message || 'Could not load active leave types.')
                    }
                })
                .finally(() => {
                    if (isCurrent) setLeaveTypesLoading(false)
                })

            fetchLeaveApplications()
                .then((response) => {
                    if (isCurrent) {
                        setLeaveApplications(response.data)
                        setCurrentPage(1)
                    }
                })
                .catch((error) => {
                    if (isCurrent) {
                        const message = error.response?.data?.message || 'Could not load leave applications.'
                        setLeaveApplicationsError(message)
                        toast.error(message)
                    }
                })
                .finally(() => {
                    if (isCurrent) setLeaveApplicationsLoading(false)
                })

            fetchLeaveApplicationYears()
                .then((response) => {
                    if (isCurrent) setLeaveYears(response.data.map(String))
                })
                .catch((error) => {
                    if (isCurrent) {
                        toast.error(error.response?.data?.message || 'Could not load leave application years.')
                    }
                })
        }

        loadPageData()

        return () => {
            isCurrent = false
        }
    }, [])

    useEffect(() => {
        const modalElement = document.getElementById('leaveApplicationDetailsModal')
        if (!modalElement) return undefined

        const clearSelectedApplication = () => setSelectedLeaveApplication(null)
        modalElement.addEventListener('hidden.bs.modal', clearSelectedApplication)

        return () => modalElement.removeEventListener('hidden.bs.modal', clearSelectedApplication)
    }, [])

    useEffect(() => {
        const modalElement = document.getElementById('editModal')
        if (!modalElement) return undefined

        const clearApplicationToEdit = () => {
            setLeaveApplicationToEdit(null)
            setEditForm(null)
            setEditAttachments([])
            setRemovedEditAttachmentNumbers([])
            setEditClientErrors({})
        }
        modalElement.addEventListener('hidden.bs.modal', clearApplicationToEdit)

        return () => modalElement.removeEventListener('hidden.bs.modal', clearApplicationToEdit)
    }, [])

    const showModal = (modalId, errorMessage) => {
        const modalElement = document.getElementById(modalId)
        const Modal = window.bootstrap?.Modal
        if (!modalElement || !Modal) {
            toast.error(`${errorMessage} Please refresh the page.`)
            return
        }

        Modal.getOrCreateInstance(modalElement).show()
    }

    const handleOpenLeaveApplicationDetails = (application) => {
        setSelectedLeaveApplication(application)
        showModal('leaveApplicationDetailsModal', 'Could not open application details.')
    }

    const addAttachments = (fileList, options = {}) => {
        const currentAttachments = options.currentAttachments || attachments
        const setTargetAttachments = options.setTargetAttachments || setAttachments
        const setTargetErrors = options.setTargetErrors || setClientErrors
        const errorField = options.errorField || 'attachments'
        const reservedCount = options.reservedCount || 0
        const files = Array.from(fileList)
        const maxFiles = 4
        const maxFileSize = 2 * 1024 * 1024
        const allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png']
        const remainingSlots = maxFiles - reservedCount - currentAttachments.length
        const acceptedFiles = []
        const errors = []

        files.forEach((file) => {
            const hasAllowedExtension = /\.(pdf|jpe?g|png)$/i.test(file.name)
            const hasAllowedMimeType = !file.type || allowedMimeTypes.includes(file.type)

            if (!hasAllowedExtension || !hasAllowedMimeType) {
                errors.push(`${file.name}: only PDF, JPG, and PNG files are allowed.`)
            } else if (file.size > maxFileSize) {
                errors.push(`${file.name}: files must be 2 MB or smaller.`)
            } else if (acceptedFiles.length >= remainingSlots) {
                errors.push(`You can attach up to ${maxFiles} files.`)
            } else {
                acceptedFiles.push({
                    id: ++nextAttachmentId.current,
                    file,
                    status: 'loading',
                    progress: 0,
                })
            }
        })

        if (errors.length > 0) {
            setTargetErrors((currentErrors) => ({ ...currentErrors, [errorField]: errors }))
        } else {
            setTargetErrors((currentErrors) => {
                const nextErrors = { ...currentErrors }
                delete nextErrors[errorField]
                return nextErrors
            })
        }
        if (errors.length > 0) toast.error(errors.join(' '))
        if (acceptedFiles.length === 0) return

        setTargetAttachments((currentItems) => [...currentItems, ...acceptedFiles])

        acceptedFiles.forEach((attachment) => {
            const reader = new FileReader()

            reader.onprogress = (event) => {
                if (!event.lengthComputable) return
                const progress = Math.round((event.loaded / event.total) * 100)
                setTargetAttachments((currentItems) => currentItems.map((currentAttachment) =>
                    currentAttachment.id === attachment.id
                        ? { ...currentAttachment, progress }
                        : currentAttachment
                ))
            }
            reader.onload = () => {
                setTargetAttachments((currentItems) => currentItems.map((currentAttachment) =>
                    currentAttachment.id === attachment.id
                        ? { ...currentAttachment, status: 'ready', progress: 100 }
                        : currentAttachment
                ))
            }
            reader.onerror = () => {
                setTargetAttachments((currentItems) => currentItems.filter(
                    (currentAttachment) => currentAttachment.id !== attachment.id
                ))
                const errorMessage = `Could not read ${attachment.file.name}. Please select it again.`
                setTargetErrors((currentErrors) => ({
                    ...currentErrors,
                    [errorField]: [...(currentErrors[errorField] || []), errorMessage],
                }))
                toast.error(errorMessage)
            }
            reader.readAsArrayBuffer(attachment.file)
        })
    }

    const formatFileSize = (size) => size >= 1024 * 1024
        ? `${(size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(size / 1024))} KB`

    const clearFieldErrors = (...fields) => {
        setClientErrors((currentErrors) => {
            const nextErrors = { ...currentErrors }
            fields.forEach((field) => delete nextErrors[field])
            return nextErrors
        })
    }

    const fieldHasErrors = (field) => Boolean(clientErrors[field]?.length)

    const renderFieldErrors = (field) => {
        const errors = clientErrors[field]
        if (!errors?.length) return null

        return (
            <div id={`${field}-errors`} className="text-danger small mt-2" role="alert">
                {errors.map((message, index) => <div key={`${field}-${index}`}>{message}</div>)}
            </div>
        )
    }

    const editFieldHasErrors = (field) => Boolean(editClientErrors[field]?.length)

    const renderEditFieldErrors = (field) => {
        const errors = editClientErrors[field]
        if (!errors?.length) return null

        return (
            <div id={`edit-${field}-errors`} className="text-danger small mt-2" role="alert">
                {errors.map((message, index) => <div key={`edit-${field}-${index}`}>{message}</div>)}
            </div>
        )
    }

    const handleOpenEditApplication = (application) => {
        setLeaveApplicationToEdit(application)
        setEditForm({
            leave_type_id: String(application.leave_type_id),
            duration_scheme: application.duration_scheme,
            single_date: application.start_date?.slice(0, 10) || '',
            start_date: application.start_date?.slice(0, 10) || '',
            end_date: application.end_date?.slice(0, 10) || '',
            reason: application.reason || '',
            contact_phone: application.contact_phone || '',
            alternate_address: application.alternate_address || '',
        })
        setEditAttachments([])
        setRemovedEditAttachmentNumbers([])
        setEditClientErrors({})
        showModal('editModal', 'Could not open this leave application.')
    }

    const validateEditForm = () => {
        const errors = {}
        const addError = (field, message) => {
            errors[field] = [...(errors[field] || []), message]
        }
        const isValidDate = (value) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
            const date = new Date(`${value}T00:00:00.000Z`)
            return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
        }

        if (!editForm?.leave_type_id) {
            addError('leave_type_id', 'Select a leave classification.')
        } else if (leaveTypesLoading) {
            addError('leave_type_id', 'Wait until active leave classifications finish loading.')
        } else if (leaveTypesError) {
            addError('leave_type_id', 'Active leave classifications could not be verified.')
        } else if (!leaveTypes.some((leaveType) => String(leaveType.id) === String(editForm.leave_type_id))) {
            addError('leave_type_id', 'Select an active leave classification.')
        }
        if (!['single-day', 'first-half', 'last-half', 'multiple-days'].includes(editForm?.duration_scheme)) {
            addError('duration_scheme', 'Select a valid duration scheme.')
        }

        const isMultipleDays = editForm?.duration_scheme === 'multiple-days'
        const requestedStartDate = isMultipleDays ? editForm?.start_date : editForm?.single_date
        const requestedEndDate = isMultipleDays ? editForm?.end_date : requestedStartDate
        if (!requestedStartDate || !isValidDate(requestedStartDate)) {
            addError('start_date', 'Enter a valid start date.')
        }
        if (!requestedEndDate || !isValidDate(requestedEndDate)) {
            addError('end_date', 'Enter a valid end date.')
        } else if (isValidDate(requestedStartDate) && requestedEndDate < requestedStartDate) {
            addError('end_date', 'End date cannot be before start date.')
        }
        if (!editForm?.reason.trim()) addError('reason', 'Enter a reason for leave.')
        if (editForm?.reason.length > 500) addError('reason', 'Reason must be 500 characters or fewer.')
        if (editForm?.contact_phone.length > 30) {
            addError('contact_phone', 'Contact number must be 30 characters or fewer.')
        }
        if (editForm?.alternate_address.length > 1000) {
            addError('alternate_address', 'Alternate address must be 1000 characters or fewer.')
        }
        if (retainedEditAttachmentCount + editAttachments.length > 4) {
            addError('attachments', 'You can attach up to 4 files.')
        }
        if (editAttachments.some((attachment) => attachment.status !== 'ready')) {
            addError('attachments', 'Wait until all supporting documents are ready.')
        }

        setEditClientErrors(errors)
        if (Object.keys(errors).length > 0) {
            showValidationToasts(errors)
            return false
        }

        return true
    }

    const handleUpdateLeaveApplication = async (event) => {
        event.preventDefault()
        if (!leaveApplicationToEdit || !isEditApplicationPending || !validateEditForm()) return

        setIsUpdatingLeaveApplication(true)
        try {
            const formData = new FormData()
            const isMultipleDays = editForm.duration_scheme === 'multiple-days'
            const requestedStartDate = isMultipleDays ? editForm.start_date : editForm.single_date
            const requestedEndDate = isMultipleDays ? editForm.end_date : requestedStartDate

            formData.append('leave_type_id', editForm.leave_type_id)
            formData.append('duration_scheme', editForm.duration_scheme)
            formData.append('start_date', requestedStartDate)
            formData.append('end_date', requestedEndDate)
            formData.append('reason', editForm.reason)
            formData.append('contact_phone', editForm.contact_phone)
            formData.append('alternate_address', editForm.alternate_address)
            existingEditAttachments
                .filter((attachment) => removedEditAttachmentNumbers.includes(attachment.number))
                .forEach((attachment) => {
                    formData.append('remove_attachments[]', attachment.name)
            })
            editAttachments.forEach((attachment) => {
                formData.append('attachments[]', attachment.file)
            })

            const response = await api.post(
                `/leave-apply/${encodeURIComponent(leaveApplicationToEdit.application_id)}/update`,
                formData
            )
            const updatedApplication = response.data
            setLeaveApplications((applications) => applications.map((application) => (
                application.id === updatedApplication.id ? updatedApplication : application
            )))
            setLeaveApplicationToEdit(updatedApplication)
            toast.success(`Application ${updatedApplication.application_id} was updated successfully.`)

            const modalElement = document.getElementById('editModal')
            const Modal = window.bootstrap?.Modal
            if (modalElement && Modal) Modal.getOrCreateInstance(modalElement).hide()
        } catch (error) {
            const validationErrors = error.response?.data?.errors
            if (validationErrors && Object.keys(validationErrors).length > 0) {
                setEditClientErrors(normalizeValidationErrors(validationErrors))
                showValidationToasts(validationErrors)
            } else {
                toast.error(error.response?.data?.message || 'Could not update this leave application. Please try again.')
            }
        } finally {
            setIsUpdatingLeaveApplication(false)
        }
    }

    const validateForm = () => {
        const errors = {}
        const addError = (field, message) => {
            errors[field] = [...(errors[field] || []), message]
        }
        const isValidDate = (value) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
            const date = new Date(`${value}T00:00:00.000Z`)
            return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
        }

        if (!selectedLeaveTypeId) addError('leave_type_id', 'Select a leave classification.')
        if (!['single-day', 'first-half', 'last-half', 'multiple-days'].includes(durationScheme)) {
            addError('duration_scheme', 'Select a valid duration scheme.')
        }

        const isMultipleDays = durationScheme === 'multiple-days'
        const requestedStartDate = isMultipleDays ? startDate : singleDate
        const requestedEndDate = isMultipleDays ? endDate : singleDate
        if (!requestedStartDate) {
            addError('start_date', 'Select a date.')
        } else if (!isValidDate(requestedStartDate)) {
            addError('start_date', 'Enter a valid date.')
        }

        if (isMultipleDays) {
            if (!requestedEndDate) {
                addError('end_date', 'Select an end date.')
            } else if (!isValidDate(requestedEndDate)) {
                addError('end_date', 'Enter a valid end date.')
            } else if (isValidDate(requestedStartDate) && requestedEndDate < requestedStartDate) {
                addError('end_date', 'End date cannot be before start date.')
            }
        }

        if (!leaveReason.trim()) addError('reason', 'Enter a reason for leave.')
        if (leaveReason.length > 500) addError('reason', 'Reason must be 500 characters or fewer.')
        if (contactPhone.length > 30) addError('contact_phone', 'Contact number must be 30 characters or fewer.')
        if (alternateAddress.length > 1000) {
            addError('alternate_address', 'Alternate address must be 1000 characters or fewer.')
        }
        if (!acknowledged) addError('acknowledged', 'Confirm the declaration before submitting.')
        if (clientErrors.attachments?.length) {
            errors.attachments = [...clientErrors.attachments]
        }
        if (attachments.length > 4) addError('attachments', 'You can attach up to 4 files.')
        if (attachments.some((attachment) => attachment.status !== 'ready')) {
            addError('attachments', 'Wait until all supporting documents are ready.')
        }

        setClientErrors(errors)
        if (Object.keys(errors).length > 0) {
            showValidationToasts(errors)
            return false
        }

        return true
    }

    const resetForm = () => {
        setSelectedLeaveTypeId('')
        setDurationScheme('single-day')
        setSingleDate('')
        setStartDate('')
        setEndDate('')
        setLeaveReason('')
        setContactPhone('')
        setAlternateAddress('')
        setAcknowledged(false)
        setAttachments([])
        setClientErrors({})
        submissionKeyRef.current = ''
    }

    const handleSubmit = async (event) => {
        event.preventDefault()
        if (!validateForm()) return

        setIsSubmitting(true)

        try {
            const submissionKey = submissionKeyRef.current || window.crypto.randomUUID()
            submissionKeyRef.current = submissionKey

            const formData = new FormData()
            const requestedStartDate = durationScheme === 'multiple-days' ? startDate : singleDate
            const requestedEndDate = durationScheme === 'multiple-days' ? endDate : singleDate
            formData.append('submission_key', submissionKey)
            formData.append('leave_type_id', selectedLeaveTypeId)
            formData.append('duration_scheme', durationScheme)
            formData.append('start_date', requestedStartDate)
            formData.append('end_date', requestedEndDate)
            formData.append('reason', leaveReason)
            formData.append('contact_phone', contactPhone)
            formData.append('alternate_address', alternateAddress)
            formData.append('acknowledged', acknowledged ? '1' : '0')
            attachments.forEach((attachment) => formData.append('attachments[]', attachment.file))

            const response = await api.post('/leave-apply/store', formData)
            const selectedLeaveType = leaveTypes.find(
                (leaveType) => String(leaveType.id) === String(response.data.leave_type_id)
            )
            setLeaveApplications((currentApplications) => [
                {
                    ...response.data,
                    leave_type: selectedLeaveType
                        ? { id: selectedLeaveType.id, name: selectedLeaveType.name }
                        : null,
                },
                ...currentApplications.filter((application) => application.id !== response.data.id),
            ])
            setCurrentPage(1)
            loadLeaveApplicationYears()
            resetForm()
            toast.success(`Application ${response.data.application_id} was submitted successfully.`)
        } catch (error) {
            const validationErrors = error.response?.data?.errors
            if (validationErrors && Object.keys(validationErrors).length > 0) {
                setClientErrors(normalizeValidationErrors(validationErrors))
                showValidationToasts(validationErrors)
            } else {
                toast.error(
                    error.response?.data?.message
                    || (!error.response
                        ? 'Network error. Retry this submission to safely check whether it was received.'
                        : 'Could not submit your leave application. Please try again.')
                )
            }
        } finally {
            setIsSubmitting(false)
        }
    }


    if (employeeLinkStatus !== 'linked') {
        const linkStatusCopy = {
            checking: {
                title: 'Checking employee profile',
                message: 'We are confirming that your account is linked to an employee record.',
            },
            not_linked: {
                title: 'Employee profile not linked',
                message: 'This account is not linked to an employee record. Contact HR to link your account before submitting a leave application.',
            },
            multiple_employees: {
                title: 'Employee profile needs correction',
                message: 'More than one employee record is linked to your account. Contact HR or IT to correct the duplicate links before submitting a leave application.',
            },
            error: {
                title: 'Could not verify employee profile',
                message: employeeLinkError || 'Refresh this page or contact HR if the problem continues.',
            },
        }[employeeLinkStatus]

        return (
            <section className="card al-card shadow-sm mb-4" aria-live="polite">
                <div className="card-body p-4">
                    <h1 className="page-title">{linkStatusCopy.title}</h1>
                    <p className="page-subtitle mb-0">{linkStatusCopy.message}</p>
                </div>
            </section>
        )
    }

    return (
        <>


            {/* <!-- 1. BREADCRUMB & PAGE HEADER --> */}
            <section className="mb-4">
                <div className="row align-items-center gy-3">
                    <div className="col-12 col-md">

                        <h1 className="page-title">My Leave Requests</h1>
                        <p className="page-subtitle">View, track, and manage your leave applications and departmental rota clearance.</p>
                    </div>
                    <div className="col-12 col-md-auto">
                        <div className="d-flex align-items-center gap-2">
                            <button className="btn-outline-surface" onclick="exportHistoryCSV()">
                                <span className="material-symbols-outlined">file_download</span>
                                <span>Export History</span>
                            </button>
                            {hasPermission("leaveApply.create") && (
                                <button className="btn-primary-action" data-bs-toggle="modal" data-bs-target="#addModal">
                                    <span className="material-symbols-outlined">add</span>
                                    <span>Apply for Leave</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            {/* <!-- 2. KPI METRIC CARDS --> */}
            <section aria-label="Leave Metrics Summary" className="mb-4">
                <div className="row g-3">

                    {/* <!-- Total Requests --> */}
                    <div className="col-6 col-md-4 col-lg">
                        <div className="metric-card">
                            <div className="d-flex align-items-center justify-content-between mb-3">
                                <span className="metric-label">Total Requests</span>
                                <div className="metric-icon-box metric-icon--primary">
                                    <span className="material-symbols-outlined">description</span>
                                </div>
                            </div>
                            <p className="metric-value">{formatApplicationSummaryValue(currentYearApplications.length)}</p>
                            <p className="metric-sub mb-0">Applications in {currentYear}</p>
                        </div>
                    </div>

                    {/* <!-- Pending Review --> */}
                    <div className="col-6 col-md-4 col-lg">
                        <div className="metric-card">
                            <div className="d-flex align-items-center justify-content-between mb-3">
                                <span className="metric-label">Pending Review</span>
                                <div className="metric-icon-box metric-icon--amber">
                                    <span className="material-symbols-outlined">hourglass_top</span>
                                </div>
                            </div>
                            <div className="d-flex align-items-baseline gap-2">
                                <p className="metric-value mb-0">{formatApplicationSummaryValue(countApplicationsByStatus('pending'))}</p>
                                <span className="badge-metric badge-metric--amber">In Review</span>
                            </div>
                            <p className="metric-sub mt-1 mb-0">Awaiting HOD / HR approval</p>
                        </div>
                    </div>

                    {/* <!-- Approved --> */}
                    <div className="col-6 col-md-4 col-lg">
                        <div className="metric-card">
                            <div className="d-flex align-items-center justify-content-between mb-3">
                                <span className="metric-label">Approved</span>
                                <div className="metric-icon-box metric-icon--emerald">
                                    <span className="material-symbols-outlined">check_circle</span>
                                </div>
                            </div>
                            <div className="d-flex align-items-baseline gap-2">
                                <p className="metric-value mb-0">{formatApplicationSummaryValue(countApplicationsByStatus('approved'))}</p>
                                <span className="badge-metric badge-metric--emerald">Confirmed</span>
                            </div>
                            <p className="metric-sub mt-1 mb-0">Active on clinical rota</p>
                        </div>
                    </div>

                    {/* <!-- Rejected --> */}
                    <div className="col-6 col-md-4 col-lg">
                        <div className="metric-card">
                            <div className="d-flex align-items-center justify-content-between mb-3">
                                <span className="metric-label">Rejected</span>
                                <div className="metric-icon-box metric-icon--rose">
                                    <span className="material-symbols-outlined">cancel</span>
                                </div>
                            </div>
                            <div className="d-flex align-items-baseline gap-2">
                                <p className="metric-value mb-0">{formatApplicationSummaryValue(countApplicationsByStatus('rejected'))}</p>
                                <span className="badge-metric badge-metric--rose">Declined</span>
                            </div>
                            <p className="metric-sub mt-1 mb-0">View notes to re-apply</p>
                        </div>
                    </div>

                    {/* <!-- Cancelled --> */}
                    <div className="col-6 col-md-4 col-lg">
                        <div className="metric-card">
                            <div className="d-flex align-items-center justify-content-between mb-3">
                                <span className="metric-label">Cancelled</span>
                                <div className="metric-icon-box metric-icon--slate">
                                    <span className="material-symbols-outlined">do_not_disturb_on</span>
                                </div>
                            </div>
                            <div className="d-flex align-items-baseline gap-2">
                                <p className="metric-value mb-0">{formatApplicationSummaryValue(countApplicationsByStatus('cancelled'))}</p>
                                <span className="badge-metric badge-metric--slate">Withdrawn</span>
                            </div>
                            <p className="metric-sub mt-1 mb-0">Voluntarily cancelled</p>
                        </div>
                    </div>

                </div>
            </section>

            <section aria-label="Annual leave entitlement" className="mb-4">
                <h2 className="table-section-title mb-3">Annual leave entitlement</h2>
                <p className="page-subtitle">
                    Pending and approved leave days are counted against this year’s entitlement.
                </p>
                {leaveApplicationsLoading || leaveTypesLoading ? (
                    <p className="page-subtitle">Loading your leave summaries...</p>
                ) : leaveApplicationsError ? (
                    <p className="text-danger" role="alert">{leaveApplicationsError}</p>
                ) : leaveTypesError ? (
                    <p className="text-danger" role="alert">{leaveTypesError}</p>
                ) : leaveTypes.length === 0 ? (
                    <p className="page-subtitle">No leave types are available.</p>
                ) : (
                    <div className="row row-cols-1 row-cols-sm-2 row-cols-xl-4 g-3">
                        {leaveTypes.map((leaveType) => {
                            const entitlement = leaveType.annual_entitlement
                            const entitlementValue = Number(entitlement)
                            const hasEntitlement = entitlement !== null
                                && entitlement !== undefined
                                && entitlement !== ''
                                && Number.isFinite(entitlementValue)
                            const usedDays = leaveApplications.reduce((total, application) => {
                                const status = normalizeStatus(application.status)
                                if (
                                    String(application.leave_type_id) !== String(leaveType.id)
                                    || !['pending', 'approved'].includes(status)
                                ) {
                                    return total
                                }

                                const leaveDays = getLeaveDayCountInYear(application, Number(currentYear))
                                return leaveDays === null ? total : total + leaveDays
                            }, 0)
                            const remainingDays = hasEntitlement
                                ? Math.max(0, entitlementValue - usedDays)
                                : null

                            return (
                                <div className="col" key={leaveType.id}>
                                    <div className="card al-card al-card-hover shadow-sm h-100">
                                        <div className="card-body">
                                            <span className={`badge-leave ${getLeaveTypeBadgeClass(leaveType.name)}`}>
                                                {leaveType.name}
                                            </span>
                                            {hasEntitlement ? (
                                                <>
                                                    <p className="metric-value mt-3 mb-1">{formatDayCount(remainingDays)}</p>
                                                    <p className="metric-sub mb-0">Days remaining in {currentYear}</p>
                                                    <p className="metric-sub mb-0">
                                                        {formatDayCount(usedDays)} of {formatDayCount(entitlementValue)} days used
                                                    </p>
                                                </>
                                            ) : (
                                                <p className="metric-sub mt-3 mb-0">
                                                    Annual entitlement not set. Ask HR to configure it.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </section>

            {/* <!-- 3. GUIDELINES BANNER --> */}
            <section className="guidelines-banner mb-4">
                <div className="row align-items-center gy-3">
                    <div className="col-12 col-sm">
                        <div className="d-flex align-items-start gap-3">
                            <div className="guidelines-icon mt-1">
                                <span className="material-symbols-outlined">info</span>
                            </div>
                            <div>
                                <p className="guidelines-title">Cardiology Department Shift Coverage Note</p>
                                <p className="guidelines-text mb-0">All leave applications exceeding 2 consecutive days require a
                                    designated locum endorsement (Ward 4B / Coronary Care Unit). Approved requests
                                    automatically sync with your Hospital Epic rota.</p>
                            </div>
                        </div>
                    </div>
                    <div className="col-12 col-sm-auto">
                        <a className="link-policy" href="#">
                            <span>Hospital Leave Policy</span>
                            <span className="material-symbols-outlined">arrow_outward</span>
                        </a>
                    </div>
                </div>
            </section>

            {/* <!-- 4. DATA TABLE --> */}
            <section className="table-card mb-4">

                {/* <!-- Table header & filter bar --> */}
                <div className="table-header-bar">
                    {/* <!-- Title row --> */}
                    <div className="row align-items-center gy-2 mb-3">
                        <div className="col">
                            <div className="d-flex align-items-center gap-2">
                                <h2 className="table-section-title">My Leave History</h2>
                            </div>
                        </div>
                        <div className="col-auto">
                            <button
                                className="btn-reset-filters"
                                type="button"
                                onClick={() => {
                                    setLeaveTypeFilter('')
                                    setLeaveStatusFilter('')
                                    setLeaveYearFilter('')
                                    setApplicationIdSearch('')
                                    setCurrentPage(1)
                                }}
                            >
                                <span className="material-symbols-outlined">restart_alt</span>
                                <span>Reset Filters</span>
                            </button>
                        </div>
                    </div>

                    {/* <!-- Filter inputs --> */}
                    <div className="row g-2">
                        {/* <!-- Search --> */}
                        <div className="col-12 col-sm-6 col-lg-4">
                            <div className="filter-input-wrap">
                                <span className="material-symbols-outlined filter-icon">search</span>
                                <input
                                    className="filter-input filter-input--icon"
                                    id="searchInput"
                                    placeholder="Search by ID"
                                    type="text"
                                    aria-label="Search leave records"
                                    value={applicationIdSearch}
                                    onChange={(event) => {
                                        setApplicationIdSearch(event.target.value)
                                        setCurrentPage(1)
                                    }}
                                />
                            </div>
                        </div>
                        {/* <!-- Leave Type --> */}
                        <div className="col-12 col-sm-6 col-lg-2">
                            <select
                                className="filter-select"
                                aria-label="Filter by leave type"
                                value={leaveTypeFilter}
                                onChange={(event) => {
                                    setLeaveTypeFilter(event.target.value)
                                    setCurrentPage(1)
                                }}
                            >
                                <option value="">All Types</option>
                                {leaveTypes.map((leaveType) => (
                                    <option key={leaveType.id} value={leaveType.id}>
                                        {leaveType.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {/* <!-- Status --> */}
                        <div className="col-12 col-sm-6 col-lg-2">
                            <select
                                className="filter-select"
                                aria-label="Filter by status"
                                value={leaveStatusFilter}
                                onChange={(event) => {
                                    setLeaveStatusFilter(event.target.value)
                                    setCurrentPage(1)
                                }}
                            >
                                <option value="">All Statuses</option>
                                <option value="pending">Pending</option>
                                <option value="approved">Approved</option>
                                <option value="rejected">Rejected</option>
                                <option value="cancelled">Cancelled</option>
                                <option value="cancel-request">Cancel Request</option>
                            </select>
                        </div>
                        {/* <!-- Year --> */}
                        <div className="col-12 col-sm-6 col-lg-2">
                            <select
                                className="filter-select"
                                aria-label="Filter by year"
                                value={leaveYearFilter}
                                onChange={(event) => {
                                    setLeaveYearFilter(event.target.value)
                                    setCurrentPage(1)
                                }}
                            >
                                <option value="">All Years</option>
                                {leaveYears.map((year) => (
                                    <option key={year} value={year}>
                                        Year {year}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="col-auto">
                            <button
                                className="btn-reset-filters btn-load-table"
                                type="button"
                                onClick={() => loadLeaveApplications()}
                                disabled={leaveApplicationsLoading}
                                aria-label="Reload leave application table"
                            >
                                <span className="material-symbols-outlined">refresh</span>
                                <span>{leaveApplicationsLoading ? 'Loading...' : 'Load'}</span>
                            </button>
                        </div>
                    </div>
                </div>


                {/* <!-- Scrollable table --> */}
                <div className="table-responsive-custom">
                    <table className="data-table" aria-label="Leave application history">
                        <thead>
                            <tr>
                                <th scope="col">Application ID</th>
                                <th scope="col">Leave Type</th>
                                <th scope="col">Applied Date</th>
                                <th scope="col">From Date</th>
                                <th scope="col">To Date</th>
                                <th scope="col">Duration Type</th>
                                <th scope="col" className="text-end">Leave Days</th>
                                <th scope="col" className="text-center">Status</th>
                                <th scope="col" className="text-end">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {leaveApplicationsLoading ? (
                                <tr>
                                    <td colSpan="9" className="text-center py-4">Loading leave types...</td>
                                </tr>
                            ) : leaveApplicationsError ? (
                                <tr>
                                    <td colSpan="9" className="text-center py-4 text-danger" role="alert">
                                        {leaveApplicationsError}
                                    </td>
                                </tr>
                            ) : leaveApplications.length === 0 ? (
                                <tr>
                                    <td colSpan="9" className="text-center py-4">No leave types found.</td>
                                </tr>
                            ) : filteredLeaveApplications.length === 0 ? (
                                <tr>
                                    <td colSpan="9" className="text-center py-4">No leave applications match the selected filters.</td>
                                </tr>
                            ) : paginatedLeaveApplications.map((application) => {
                                const status = normalizeStatus(application.status)
                                const statusStyle = statusBadgeStyles[status]
                                const statusLabel = formatStatusLabel(status)

                                return (
                                    <tr key={application.id}>
                                        <td>
                                            <button className="td-app-id-btn" type="button" disabled>
                                                LV-{application.application_id}
                                            </button>
                                        </td>
                                        <td>
                                            <span className={`badge-leave ${getLeaveTypeBadgeClass(application.leave_type?.name)}`}>
                                                <span className="badge-leave-dot"></span>
                                                {application.leave_type?.name || 'Unknown leave type'}
                                            </span>
                                        </td>
                                        <td className="td-date">{formatDate(application.created_at)}</td>
                                        <td className="td-date-bold">{formatDate(application.start_date)}</td>
                                        <td className="td-date-bold">{formatDate(application.end_date)}</td>
                                        <td>
                                            <span className={`badge-leave ${durationBadgeClasses[application.duration_scheme] || 'badge-leave--annual'}`}>
                                                <span className="badge-leave-dot"></span>
                                                {formatDurationScheme(application.duration_scheme)}
                                            </span>
                                        </td>
                                        <td className="td-days text-end">{formatLeaveDays(application)}</td>
                                        <td className="text-center">
                                            <span className={`badge-status ${statusStyle?.className || ''}`}>
                                                {statusStyle && <span className="material-symbols-outlined">{statusStyle.icon}</span>}
                                                {statusLabel}
                                            </span>
                                        </td>
                                        <td className="text-end">
                                            <div className="d-flex align-items-center justify-content-end gap-1">
                                                {hasPermission("leaveApply.edit") && (
                                                    <button
                                                        className="btn-tbl-view btn-tbl-edit"
                                                        type="button"
                                                        title="View leave application"
                                                        onClick={() => handleOpenEditApplication(application)}
                                                    >
                                                        <span className="material-symbols-outlined">edit</span>Edit
                                                    </button>
                                                )}
                                                <button
                                                    className="btn-tbl-view"
                                                    type="button"
                                                    title="View application details"
                                                    onClick={() => handleOpenLeaveApplicationDetails(application)}
                                                >
                                                    <span className="material-symbols-outlined">visibility</span>Details
                                                </button>
                                                <button
                                                    className="btn-tbl-cancel"
                                                    type="button"
                                                    data-bs-toggle="modal"
                                                    data-bs-target="#leaveApplicationCancelModal"
                                                    onClick={() => {
                                                        setLeaveApplicationToCancel(application)
                                                        setCancellationReason('')
                                                    }}
                                                    title="Cancel leave application"
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>

                {/* <!-- Pagination --> */}
                <div className="table-pagination">
                    <div className="row align-items-center gy-2">
                        <div className="col-12 col-sm">
                            <p className="pagination-info mb-0">
                                Showing <strong>{sortedLeaveApplications.length > 0 ? pageStartIndex + 1 : 0}</strong> to <strong>{Math.min(pageStartIndex + APPLICATIONS_PER_PAGE, sortedLeaveApplications.length)}</strong> of <strong>{sortedLeaveApplications.length}</strong> records
                            </p>
                        </div>
                        <div className="col-12 col-sm-auto">
                            <div className="d-flex align-items-center gap-1">
                                <button
                                    className="btn-page"
                                    type="button"
                                    disabled={currentPage === 1}
                                    onClick={() => setCurrentPage((page) => page - 1)}
                                >
                                    Previous
                                </button>
                                {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                                    <button
                                        key={page}
                                        className={`btn-page-num ${page === currentPage ? 'active' : ''}`}
                                        type="button"
                                        aria-current={page === currentPage ? 'page' : undefined}
                                        onClick={() => setCurrentPage(page)}
                                    >
                                        {page}
                                    </button>
                                ))}
                                <button
                                    className="btn-page"
                                    type="button"
                                    disabled={currentPage >= totalPages}
                                    onClick={() => setCurrentPage((page) => page + 1)}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

            </section>


            {/* apply for leave */}
            <div className="modal fade" id="addModal" tabindex="-1" aria-labelledby="addModalTitle" aria-hidden="true">
                <div className="modal-dialog modal-dialog-centered modal-xl">
                    <div className="modal-content modal-content-tok" style={{ maxHeight: "90vh" }}>
                        <div className="modal-header-tok">
                            <h3 className="text-headline-md text-on-surface-tok mb-0" id="addModalTitle">Apply for Leave</h3>
                            <button type="button" className="modal-close-btn" data-bs-dismiss="modal" aria-label="Close">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>

                        <div className="modal-body-tok">
                            <form className="d-flex flex-column gap-xl mx-auto" style={{ maxWidth: "960px" }} id="doctorForm" onSubmit={handleSubmit} noValidate>
                                {/* <!-- Section 1 --> */}
                                <section className="card al-card shadow-sm">
                                    <div className="card-body p-3 p-md-4">
                                        <div className="al-card-section-head d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-4">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="al-step font-mono">1</span>
                                                <h3 className="h6 fw-semibold m-0 al-text-strong">Leave Specifications</h3>
                                            </div>
                                            <span className="al-pill al-pill-primary border-0">Primary Details</span>
                                        </div>

                                        <div className="row g-3">
                                            <div className="col-12 col-sm-6">
                                                <label className="al-label" htmlFor="leaveTypeSelect">Leave Classification <span className="al-text-error">*</span></label>
                                                <select
                                                    className={`form-select ${fieldHasErrors('leave_type_id') ? 'is-invalid' : ''}`}
                                                    id="leaveTypeSelect"
                                                    value={selectedLeaveTypeId}
                                                    onChange={(event) => {
                                                        setSelectedLeaveTypeId(event.target.value)
                                                        clearFieldErrors('leave_type_id')
                                                    }}
                                                    disabled={leaveTypesLoading || Boolean(leaveTypesError) || leaveTypes.length === 0}
                                                    aria-invalid={fieldHasErrors('leave_type_id')}
                                                    aria-describedby={fieldHasErrors('leave_type_id') ? 'leave_type_id-errors' : undefined}
                                                    required
                                                >
                                                    <option value="">
                                                        {leaveTypesLoading
                                                            ? 'Loading leave classifications...'
                                                            : leaveTypesError
                                                                ? 'Leave classifications unavailable'
                                                                : leaveTypes.length === 0
                                                                    ? 'No active leave classifications'
                                                                    : 'Select a leave classification'}
                                                    </option>
                                                    {leaveTypes.map((leaveType) => (
                                                        <option key={leaveType.id} value={leaveType.id}>
                                                            {leaveType.name}
                                                        </option>
                                                    ))}
                                                </select>
                                                {renderFieldErrors('leave_type_id')}
                                                {leaveTypesError && <div className="text-danger small mt-2" role="alert">{leaveTypesError}</div>}
                                            </div>

                                            <div className="col-12 col-sm-6">
                                                <label className="al-label" htmlFor="durationSchemeSelect">Duration Scheme <span className="al-text-error">*</span></label>
                                                <select
                                                    className={`form-select ${fieldHasErrors('duration_scheme') ? 'is-invalid' : ''}`}
                                                    id="durationSchemeSelect"
                                                    value={durationScheme}
                                                    onChange={(event) => {
                                                        setDurationScheme(event.target.value)
                                                        clearFieldErrors('duration_scheme', 'start_date', 'end_date')
                                                    }}
                                                    aria-invalid={fieldHasErrors('duration_scheme')}
                                                    aria-describedby={fieldHasErrors('duration_scheme') ? 'duration_scheme-errors' : undefined}
                                                    required
                                                >
                                                    <option value="single-day">Single Day</option>
                                                    <option value="first-half">First Half</option>
                                                    <option value="last-half">Last Half</option>
                                                    <option value="multiple-days">Multiple Day(s)</option>
                                                </select>
                                                {renderFieldErrors('duration_scheme')}
                                            </div>

                                            {durationScheme === 'multiple-days' ? (
                                                <>
                                                    <div className="col-12 col-sm-6">
                                                        <label className="al-label" htmlFor="startDateInput">Start Date <span className="al-text-error">*</span></label>
                                                        <input
                                                            className={`form-control font-mono ${fieldHasErrors('start_date') ? 'is-invalid' : ''}`}
                                                            id="startDateInput"
                                                            type="date"
                                                            value={startDate}
                                                            onChange={(event) => {
                                                                const nextStartDate = event.target.value
                                                                setStartDate(nextStartDate)
                                                                clearFieldErrors('start_date', 'end_date')
                                                                if (endDate && nextStartDate > endDate) {
                                                                    setEndDate('')
                                                                }
                                                            }}
                                                            aria-invalid={fieldHasErrors('start_date')}
                                                            aria-describedby={fieldHasErrors('start_date') ? 'start_date-errors' : undefined}
                                                            required
                                                        />
                                                        {renderFieldErrors('start_date')}
                                                    </div>

                                                    <div className="col-12 col-sm-6">
                                                        <label className="al-label" htmlFor="endDateInput">End Date <span className="al-text-error">*</span></label>
                                                        <input
                                                            className={`form-control font-mono ${fieldHasErrors('end_date') ? 'is-invalid' : ''}`}
                                                            id="endDateInput"
                                                            type="date"
                                                            min={startDate}
                                                            value={endDate}
                                                            onChange={(event) => {
                                                                setEndDate(event.target.value)
                                                                clearFieldErrors('end_date')
                                                            }}
                                                            aria-invalid={fieldHasErrors('end_date')}
                                                            aria-describedby={fieldHasErrors('end_date') ? 'end_date-errors' : undefined}
                                                            required
                                                        />
                                                        {renderFieldErrors('end_date')}
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="col-12 col-sm-6">
                                                    <label className="al-label" htmlFor="singleDateInput">Date <span className="al-text-error">*</span></label>
                                                    <input
                                                        className={`form-control font-mono ${fieldHasErrors('start_date') ? 'is-invalid' : ''}`}
                                                        id="singleDateInput"
                                                        type="date"
                                                        value={singleDate}
                                                        onChange={(event) => {
                                                            setSingleDate(event.target.value)
                                                            clearFieldErrors('start_date')
                                                        }}
                                                        aria-invalid={fieldHasErrors('start_date')}
                                                        aria-describedby={fieldHasErrors('start_date') ? 'start_date-errors' : undefined}
                                                        required
                                                    />
                                                    {renderFieldErrors('start_date')}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </section>

                                {/* <!-- Section 2 --> */}
                                <section className="card al-card shadow-sm">
                                    <div className="card-body p-3 p-md-4">
                                        <div className="al-card-section-head d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-4">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="al-step font-mono">2</span>
                                                <h3 className="h6 fw-semibold m-0 al-text-strong">Justification &amp; Emergency Contacts</h3>
                                            </div>
                                            <span className="small fw-medium al-text-outline">Clinical Coverage</span>
                                        </div>

                                        <div className="row g-3">
                                            <div className="col-12">
                                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-1">
                                                    <label className="al-label m-0" htmlFor="leaveReason">Reason for Leave / Clinical Handover Context <span className="al-text-error">*</span></label>
                                                    <span className="al-text-2xs al-text-outline">{leaveReason.length} / 500 characters</span>
                                                </div>
                                                <textarea
                                                    className={`form-control ${fieldHasErrors('reason') ? 'is-invalid' : ''}`}
                                                    id="leaveReason"
                                                    rows="3"
                                                    maxLength={500}
                                                    placeholder="Specify the reason for leave, designated handover physician for acute wards, and locum coverage arrangements..."
                                                    value={leaveReason}
                                                    onChange={(event) => {
                                                        setLeaveReason(event.target.value)
                                                        clearFieldErrors('reason')
                                                    }}
                                                    aria-invalid={fieldHasErrors('reason')}
                                                    aria-describedby={fieldHasErrors('reason') ? 'reason-errors' : undefined}
                                                    required
                                                />
                                                {renderFieldErrors('reason')}
                                            </div>

                                            <div className="col-12 col-md-6">
                                                <label className="al-label" htmlFor="contactPhone">Contact Number During Absence<span className="al-label-muted fw-normal">(Optional)</span></label>
                                                <div className="input-group">
                                                    <span className="input-group-text"><span className="material-symbols-outlined al-icon-lg">call</span></span>
                                                    <input
                                                        className={`form-control font-mono ${fieldHasErrors('contact_phone') ? 'is-invalid' : ''}`}
                                                        id="contactPhone"
                                                        type="tel"
                                                        value={contactPhone}
                                                        onChange={(event) => {
                                                            setContactPhone(event.target.value)
                                                            clearFieldErrors('contact_phone')
                                                        }}
                                                        placeholder="010 0000 0000"
                                                        maxLength={30}
                                                        aria-invalid={fieldHasErrors('contact_phone')}
                                                        aria-describedby={fieldHasErrors('contact_phone') ? 'contact_phone-errors' : undefined}
                                                    />
                                                </div>
                                                {renderFieldErrors('contact_phone')}
                                            </div>

                                            <div className="col-12 col-md-6">
                                                <label className="al-label" htmlFor="contactAlt">Alternate Communication / Travel Address <span className="al-label-muted fw-normal">(Optional)</span></label>
                                                <div className="input-group">
                                                    <span className="input-group-text"><span className="material-symbols-outlined al-icon-lg">home_pin</span></span>
                                                    <input
                                                        className={`form-control ${fieldHasErrors('alternate_address') ? 'is-invalid' : ''}`}
                                                        id="contactAlt"
                                                        type="text"
                                                        placeholder="City, country"
                                                        value={alternateAddress}
                                                        onChange={(event) => {
                                                            setAlternateAddress(event.target.value)
                                                            clearFieldErrors('alternate_address')
                                                        }}
                                                        maxLength={1000}
                                                        aria-invalid={fieldHasErrors('alternate_address')}
                                                        aria-describedby={fieldHasErrors('alternate_address') ? 'alternate_address-errors' : undefined}
                                                    />
                                                </div>
                                                {renderFieldErrors('alternate_address')}
                                            </div>

                                            <div className="col-12">
                                                <span className={`al-label ${fieldHasErrors('attachments') ? 'text-danger' : ''}`}>Supporting Documents </span>
                                                <label
                                                    className={`al-dropzone ${fieldHasErrors('attachments') ? 'border border-danger' : ''}`}
                                                    htmlFor="supportingDoc"
                                                    onDragOver={(event) => event.preventDefault()}
                                                    onDrop={(event) => {
                                                        event.preventDefault()
                                                        addAttachments(event.dataTransfer.files)
                                                    }}
                                                >
                                                    <input
                                                        type="file"
                                                        id="supportingDoc"
                                                        className="visually-hidden"
                                                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                                        multiple
                                                        aria-invalid={fieldHasErrors('attachments')}
                                                        aria-describedby={fieldHasErrors('attachments') ? 'attachments-errors' : undefined}
                                                        onChange={(event) => {
                                                            addAttachments(event.target.files)
                                                            event.target.value = ''
                                                        }}
                                                    />
                                                    <span className="al-dropzone-icon"><span className="material-symbols-outlined">cloud_upload</span></span>
                                                    <span className="d-block small fw-medium al-text-strong">
                                                        <span className="al-link">Click to upload document</span> or drag &amp; drop file here
                                                    </span>
                                                    <span className="d-block text-label-md al-text-outline mt-1">PDF, JPG, or PNG files up to 2 MB each. Maximum 4 files.</span>
                                                </label>

                                                {renderFieldErrors('attachments')}

                                                {attachments.map((attachment) => (
                                                    <div className="al-file-row mt-2" key={attachment.id}>
                                                        <div className="d-flex flex-column gap-1 al-min-w-0 flex-grow-1">
                                                            <div className="d-flex flex-wrap align-items-center gap-2">
                                                                <span className="material-symbols-outlined al-icon-lg al-text-primary">description</span>
                                                                <span className="fw-medium al-text-strong text-break">{attachment.file.name}</span>
                                                                <span className="al-text-outline font-mono">({formatFileSize(attachment.file.size)})</span>
                                                                <span className="small al-text-outline">
                                                                    {attachment.status === 'loading' ? `Loading ${attachment.progress}%` : 'Ready'}
                                                                </span>
                                                            </div>
                                                            {attachment.status === 'loading' && (
                                                                <div
                                                                    className="al-file-progress"
                                                                    role="progressbar"
                                                                    aria-label={`Loading ${attachment.file.name}`}
                                                                    aria-valuemin="0"
                                                                    aria-valuemax="100"
                                                                    aria-valuenow={attachment.progress}
                                                                >
                                                                    <span style={{ width: `${attachment.progress}%` }} />
                                                                </div>
                                                            )}
                                                        </div>
                                                        {attachment.status === 'ready' && (
                                                            <button
                                                                type="button"
                                                                className="al-icon-remove flex-shrink-0"
                                                                title="Remove attachment"
                                                                aria-label={`Remove ${attachment.file.name}`}
                                                                onClick={() => setAttachments((currentAttachments) =>
                                                                    currentAttachments.filter((currentAttachment) => currentAttachment.id !== attachment.id)
                                                                )}
                                                            >
                                                                <span className="material-symbols-outlined al-icon-md">close</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                <div className="al-ack">
                                    <div className="form-check d-flex align-items-start gap-2 ps-0">
                                        <input
                                            className={`form-check-input mt-1 ms-0 flex-shrink-0 ${fieldHasErrors('acknowledged') ? 'is-invalid' : ''}`}
                                            type="checkbox"
                                            id="ackCheck"
                                            checked={acknowledged}
                                            onChange={(event) => {
                                                setAcknowledged(event.target.checked)
                                                clearFieldErrors('acknowledged')
                                            }}
                                            aria-invalid={fieldHasErrors('acknowledged')}
                                            aria-describedby={fieldHasErrors('acknowledged') ? 'acknowledged-errors' : undefined}
                                            required
                                        />
                                        <label className="form-check-label small al-text-strong" htmlFor="ackCheck">
                                            I hereby confirm that all information provided is accurate and complies strictly with the hospital clinical staff regulations. I have coordinated emergency patient handover with my departmental locum supervisor and ensure continuous cell contact readiness for acute alerts.
                                        </label>
                                    </div>
                                    {renderFieldErrors('acknowledged')}
                                </div>

                            </form>
                        </div>

                        <div className="modal-footer-tok d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-lg-between gap-3">
                            <div className="d-flex flex-column flex-sm-row gap-2">
                                <button type="button" className="btn al-btn-light" onClick={resetForm}>Reset Form</button>
                            </div>
                            <div className="d-flex flex-column flex-sm-row gap-2">
                                <button type="submit" form="doctorForm" className="btn btn-brand-primary d-inline-flex align-items-center justify-content-center gap-2 fw-semibold px-4" disabled={isSubmitting}>
                                    <span className="material-symbols-outlined al-icon-lg">send</span><span>{isSubmitting ? 'Submitting...' : 'Submit Application'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Leave Application Details */}
            <div className="modal fade" id="leaveApplicationDetailsModal" tabIndex="-1" aria-labelledby="leaveApplicationDetailsLabel" aria-hidden="true">
                <div className="modal-dialog modal-dialog-centered modal-xl">
                    <div className="modal-content modal-content-tok" style={{ maxHeight: "90vh" }}>
                        <div className="modal-header-tok">
                            <div>
                                <p className="leave-details-eyebrow mb-1">Leave application</p>
                            </div>
                            <button type="button" className="modal-close-btn" data-bs-dismiss="modal" aria-label="Close">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>

                        <div className="modal-body-tok">
                            {selectedLeaveApplication && (
                                <article className="leave-letter">
                                    <header className="leave-letter-header">
                                        <div>
                                            <p className="leave-details-eyebrow mb-1">Leave request</p>
                                            <h3 className="leave-letter-title">
                                                {selectedLeaveApplication.leave_type?.name || 'Leave'} application
                                            </h3>
                                        </div>
                                        <div className="leave-letter-reference">
                                            <span>Application ID</span>
                                            <strong>LV-{selectedLeaveApplication.application_id}</strong>
                                            <span className={`badge-status ${selectedApplicationStatusStyle?.className || ''}`}>
                                                {selectedApplicationStatusStyle && (
                                                    <span className="material-symbols-outlined">
                                                        {selectedApplicationStatusStyle.icon}
                                                    </span>
                                                )}
                                                {formatStatusLabel(selectedApplicationStatus)}
                                            </span>
                                        </div>
                                    </header>

                                    <div className="leave-letter-recipient">
                                        <div>
                                            <span className="leave-letter-label">To</span>
                                            <p>The Leave Approving Authority</p>
                                        </div>
                                        <p className="leave-letter-date">
                                            <strong>Date:</strong> {formatDate(selectedLeaveApplication.created_at)}
                                        </p>
                                    </div>

                                    <p className="leave-letter-subject">
                                        <strong>Subject:</strong> Request for {selectedLeaveApplication.leave_type?.name || 'leave'}
                                    </p>
                                    <p>Dear Sir/Madam,</p>
                                    <p>
                                        I respectfully request leave from <strong>{formatDate(selectedLeaveApplication.start_date)}</strong> to{' '}
                                        <strong>{formatDate(selectedLeaveApplication.end_date)}</strong>, for a total of{' '}
                                        <strong>{formatLeaveDays(selectedLeaveApplication)}</strong>.
                                    </p>
                                    <p className="leave-letter-label">Reason for request</p>
                                    <blockquote className="leave-letter-reason">
                                        {selectedLeaveApplication.reason || 'No reason was provided.'}
                                    </blockquote>

                                    <section className="leave-letter-attachments" aria-label="Supporting documents">
                                        <h4 className="leave-letter-section-title">Supporting documents</h4>
                                        {getAttachmentCount(selectedLeaveApplication) > 0 ? (
                                            <div className="d-flex flex-wrap gap-2">
                                                {Array.from(
                                                    { length: getAttachmentCount(selectedLeaveApplication) },
                                                    (_, index) => index + 1
                                                ).map((attachmentNumber) => (
                                                    <button
                                                        key={attachmentNumber}
                                                        type="button"
                                                        className="btn btn-outline-primary"
                                                        disabled={downloadingAttachmentNumber === attachmentNumber}
                                                        onClick={() => downloadAttachment(attachmentNumber)}
                                                    >
                                                        <span className="material-symbols-outlined me-1">download</span>
                                                        {downloadingAttachmentNumber === attachmentNumber
                                                            ? 'Downloading...'
                                                            : `Download document ${attachmentNumber}`}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="mb-0">No supporting documents were attached.</p>
                                        )}
                                    </section>

                                    <p className="leave-letter-closing">
                                        Thank you for considering my application.
                                    </p>
                                    <div className="leave-letter-signature">
                                        <p className="mb-1">Yours sincerely,</p>
                                        <strong>{selectedApplicantName}</strong>
                                        {selectedLeaveApplication.user?.email && (
                                            <span>{selectedLeaveApplication.user.email}</span>
                                        )}
                                        {selectedLeaveApplication.employee?.phone && (
                                            <span>Phone: {selectedLeaveApplication.employee.phone}</span>
                                        )}
                                    </div>
                                    <p className="leave-letter-confirmation">
                                        Declaration confirmed on {formatDate(selectedLeaveApplication.acknowledged_at)}.
                                        {' '}Expected to rejoin {selectedLeaveApplication.duration_scheme === 'first-half'
                                            ? 'after the first half on'
                                            : 'on'} <strong>{getExpectedReturnDate(selectedLeaveApplication)}</strong>.
                                    </p>
                                </article>
                            )}
                            {selectedLeaveApplication && (
                                <section className="workflow-card leave-status-activity" aria-label="Application status activity">
                                    <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                                        <p className="workflow-card-title mb-0">Recent Status Updates</p>
                                        <span className={`badge-status ${selectedApplicationStatusStyle?.className || ''}`}>
                                            {selectedApplicationStatusStyle && (
                                                <span className="material-symbols-outlined">
                                                    {selectedApplicationStatusStyle.icon}
                                                </span>
                                            )}
                                            {formatStatusLabel(selectedApplicationStatus)}
                                        </span>
                                    </div>
                                    <div className="leave-status-activity__creator">
                                        <span className="material-symbols-outlined leave-status-activity__creator-icon">person</span>
                                        <div>
                                            <span className="leave-status-activity__creator-label">Created by</span> <strong className="leave-status-activity__creator-name">{selectedApplicantName}</strong>
                                            <time
                                                className="activity-event-time"
                                                dateTime={selectedLeaveApplication.created_at}
                                            >
                                                {formatDateTime(selectedLeaveApplication.created_at)}
                                            </time>
                                        </div>
                                    </div>
                                    {selectedLeaveApplication.status_histories?.length ? (
                                        <div className="leave-status-activity__timeline">
                                            {selectedLeaveApplication.status_histories.map((history) => {
                                                const historyStatus = normalizeStatus(history.status)
                                                const historyStatusStyle = statusBadgeStyles[historyStatus]
                                                const actorName = [
                                                    history.actor?.first_name,
                                                    history.actor?.last_name,
                                                ].filter(Boolean).join(' ')
                                                const actorLabel = actorName
                                                    || (history.changed_by ? 'Account unavailable' : 'System')
                                                const historyStatusLabel = formatStatusLabel(historyStatus)

                                                return (
                                                    <div className="leave-status-event" key={history.id}>
                                                        <span className={`activity-dot ${statusActivityDotClasses[historyStatus] || ''}`}></span>
                                                        <div className="activity-event-text">
                                                            <div className="leave-status-event__header">
                                                                <span className={`badge-status ${historyStatusStyle?.className || ''}`}>
                                                                    {historyStatusStyle && (
                                                                        <span className="material-symbols-outlined">
                                                                            {historyStatusStyle.icon}
                                                                        </span>
                                                                    )}
                                                                    {historyStatusLabel}
                                                                </span>
                                                                <p className="leave-status-event__actor mb-0">
                                                                    Status recorded by <strong>{actorLabel}</strong>
                                                                </p>
                                                            </div>
                                                            <time className="activity-event-time" dateTime={history.changed_at}>
                                                                {formatDateTime(history.changed_at)}
                                                            </time>
                                                            {history.note && (
                                                                <p className="leave-status-event__note mb-0">{history.note}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    ) : (
                                        <p className="workflow-card-body mb-0">
                                            No status history was recorded for this application.
                                        </p>
                                    )}
                                </section>
                            )}
                        </div>

                        <div className="modal-footer-tok d-flex align-items-center justify-content-between gap-3">
                            <div className="d-flex flex-column flex-sm-row gap-2">
                                <button type="button" className="btn btn-brand-primary" data-bs-dismiss="modal">
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Leave Application Cancel */}
            <div className="modal fade" id="leaveApplicationCancelModal" tabIndex="-1" aria-labelledby="leaveApplicationCancelLabel" aria-hidden="true">
                <div className="modal-dialog modal-dialog-centered modal-sm">
                    <div className="modal-content modal-content-brand text-center p-2">
                        <div className="modal-body">
                            <div className="warning-icon-wrap">
                                <span className="material-symbols-outlined" aria-hidden="true">warning</span>
                            </div>
                            <h2 className="text-headline-sm mb-2 text-on-background-tok" id="leaveApplicationCancelLabel">
                                {isApprovedLeaveOngoing
                                    ? 'Leave In Progress'
                                    : leaveCancellationStatus === 'approved'
                                        ? 'Request Leave Cancellation?'
                                        : leaveCancellationStatus === 'cancel-request'
                                            ? 'Cancellation Request Submitted'
                                            : leaveCancellationStatus === 'cancelled'
                                                ? 'Application Cancelled'
                                                : 'Cancel Leave Application?'}
                            </h2>
                            <div className="d-flex justify-content-between align-items-center gap-3 mb-3">
                                <span className="text-on-surface-variant-tok">Application ID</span>
                                <strong>LV-{leaveApplicationToCancel?.application_id || '—'}</strong>
                            </div>
                            <div className="d-flex justify-content-between align-items-center gap-3 mb-3">
                                <span className="text-on-surface-variant-tok">Status</span>
                                <span className={`badge-status ${leaveCancellationStatusStyle?.className || ''}`}>
                                    {leaveCancellationStatusStyle && (
                                        <span className="material-symbols-outlined">{leaveCancellationStatusStyle.icon}</span>
                                    )}
                                    {leaveCancellationStatusLabel || '—'}
                                </span>
                            </div>
                            <p className="text-on-surface-variant-tok mb-4">
                                {isApprovedLeaveOngoing
                                    ? 'This approved leave is currently ongoing and cannot be cancelled or have a cancellation request submitted.'
                                    : leaveCancellationStatus === 'pending'
                                        ? 'Do you want to cancel this leave application?'
                                        : leaveCancellationStatus === 'approved'
                                            ? 'This leave application is approved. Enter a reason to submit a cancellation request.'
                                            : leaveCancellationStatus === 'cancel-request'
                                                ? 'A cancellation request has already been submitted for this leave application.'
                                                : leaveCancellationStatus === 'cancelled'
                                                    ? 'This leave application has been cancelled.'
                                                    : `This leave application is ${leaveCancellationStatusLabel.toLowerCase() || 'unavailable'} and cannot be cancelled.`}
                            </p>
                            {leaveCancellationStatus === 'approved' && !isApprovedLeaveOngoing && (
                                <div className="text-start mb-4">
                                    <label className="form-label" htmlFor="leaveCancellationReason">
                                        Reason for cancellation <span className="text-danger">*</span>
                                    </label>
                                    <textarea
                                        className="form-control"
                                        id="leaveCancellationReason"
                                        rows="3"
                                        maxLength="1000"
                                        value={cancellationReason}
                                        onChange={(event) => setCancellationReason(event.target.value)}
                                        disabled={isRequestingCancellation}
                                        required
                                    />
                                </div>
                            )}
                            <div className="d-flex gap-2">
                                <button type="button" className="btn btn-brand-outline flex-fill" data-bs-dismiss="modal">Close</button>
                                <button
                                    type="button"
                                    className="btn btn-brand-danger flex-fill"
                                    onClick={handleRequestCancellation}
                                    disabled={
                                        isApprovedLeaveOngoing
                                        || !['pending', 'approved'].includes(leaveCancellationStatus)
                                        || (leaveCancellationStatus === 'approved' && !cancellationReason.trim())
                                        || isRequestingCancellation
                                    }
                                >
                                    {isRequestingCancellation
                                        ? 'Submitting...'
                                        : isApprovedLeaveOngoing
                                            ? 'Leave in progress'
                                            : leaveCancellationStatus === 'approved'
                                                ? 'Cancel request'
                                                : leaveCancellationStatus === 'pending'
                                                    ? 'Cancel application'
                                                    : leaveCancellationStatus === 'cancel-request'
                                                        ? 'Request submitted'
                                                        : leaveCancellationStatus === 'cancelled'
                                                            ? 'Cancelled'
                                                            : 'Cancel application'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Edit apply for leave */}
            <div className="modal fade" id="editModal" tabIndex="-1" aria-labelledby="editModalTitle" aria-hidden="true">
                <div className="modal-dialog modal-dialog-centered modal-xl">
                    <div className="modal-content modal-content-tok" style={{ maxHeight: "90vh" }}>
                        <div className="modal-header-tok">
                            <div>
                                <h3 className="text-headline-md text-on-surface-tok mb-1" id="editModalTitle">Edit Leave Application</h3>
                                {leaveApplicationToEdit && (
                                    <div className="d-flex flex-wrap align-items-center gap-2">
                                        <span className="small text-on-surface-variant-tok">
                                            LV-{leaveApplicationToEdit.application_id}
                                        </span>
                                        <span className={`badge-status ${statusBadgeStyles[normalizeStatus(leaveApplicationToEdit.status)]?.className || ''}`}>
                                            {formatStatusLabel(leaveApplicationToEdit.status)}
                                        </span>
                                        <span className="small text-on-surface-variant-tok">
                                            Applied {formatDate(leaveApplicationToEdit.created_at)}
                                        </span>
                                    </div>
                                )}
                            </div>
                            <button type="button" className="modal-close-btn" data-bs-dismiss="modal" aria-label="Close">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>

                        <div className="modal-body-tok">
                            <form
                                className="d-flex flex-column gap-xl mx-auto"
                                style={{ maxWidth: "960px" }}
                                id="editDoctorForm"
                                onSubmit={handleUpdateLeaveApplication}
                                noValidate
                            >
                                {/* <!-- Section 1 --> */}
                                <section className="card al-card shadow-sm">
                                    <div className="card-body p-3 p-md-4">
                                        <div className="al-card-section-head d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-4">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="al-step font-mono">1</span>
                                                <h3 className="h6 fw-semibold m-0 al-text-strong">Leave Specifications</h3>
                                            </div>
                                            <span className="al-pill al-pill-primary border-0">Primary Details</span>
                                        </div>

                                        <div className="row g-3">
                                            <div className="col-12 col-sm-6">
                                                <label className="al-label" htmlFor="editLeaveTypeSelect">Leave Classification <span className="al-text-error">*</span></label>
                                                <select
                                                    className={`form-select ${editFieldHasErrors('leave_type_id') ? 'is-invalid' : ''}`}
                                                    id="editLeaveTypeSelect"
                                                    value={editForm?.leave_type_id || ''}
                                                    onChange={(event) => {
                                                        setEditForm((currentForm) => ({ ...currentForm, leave_type_id: event.target.value }))
                                                        setEditClientErrors((currentErrors) => {
                                                            const nextErrors = { ...currentErrors }
                                                            delete nextErrors.leave_type_id
                                                            return nextErrors
                                                        })
                                                    }}
                                                    disabled={!isEditApplicationPending || isUpdatingLeaveApplication || leaveTypesLoading || Boolean(leaveTypesError)}
                                                    aria-invalid={editFieldHasErrors('leave_type_id')}
                                                    aria-describedby={editFieldHasErrors('leave_type_id') ? 'edit-leave_type_id-errors' : undefined}
                                                    required
                                                >
                                                    {leaveTypes.map((leaveType) => (
                                                        <option key={leaveType.id} value={leaveType.id}>
                                                            {leaveType.name}
                                                        </option>
                                                    ))}
                                                    {leaveApplicationToEdit
                                                        && !leaveTypes.some((leaveType) => String(leaveType.id) === String(leaveApplicationToEdit.leave_type_id))
                                                        && (
                                                            <option value={leaveApplicationToEdit.leave_type_id}>
                                                                {leaveApplicationToEdit.leave_type?.name || 'Unknown leave type'}
                                                            </option>
                                                        )}
                                                </select>
                                                {renderEditFieldErrors('leave_type_id')}
                                            </div>

                                            <div className="col-12 col-sm-6">
                                                <label className="al-label" htmlFor="editDurationSchemeSelect">Duration Scheme <span className="al-text-error">*</span></label>
                                                <select
                                                    className={`form-select ${editFieldHasErrors('duration_scheme') ? 'is-invalid' : ''}`}
                                                    id="editDurationSchemeSelect"
                                                    value={editForm?.duration_scheme || 'single-day'}
                                                    onChange={(event) => {
                                                        const nextDurationScheme = event.target.value
                                                        setEditForm((currentForm) => ({
                                                            ...currentForm,
                                                            duration_scheme: nextDurationScheme,
                                                            start_date: nextDurationScheme === 'multiple-days'
                                                                ? currentForm.single_date || currentForm.start_date
                                                                : currentForm.start_date,
                                                            end_date: nextDurationScheme === 'multiple-days'
                                                                ? currentForm.end_date || currentForm.single_date
                                                                : currentForm.end_date,
                                                        }))
                                                        setEditClientErrors((currentErrors) => {
                                                            const nextErrors = { ...currentErrors }
                                                            delete nextErrors.duration_scheme
                                                            delete nextErrors.start_date
                                                            delete nextErrors.end_date
                                                            return nextErrors
                                                        })
                                                    }}
                                                    disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                    aria-invalid={editFieldHasErrors('duration_scheme')}
                                                    aria-describedby={editFieldHasErrors('duration_scheme') ? 'edit-duration_scheme-errors' : undefined}
                                                    required
                                                >
                                                    <option value="single-day">Single Day</option>
                                                    <option value="first-half">First Half</option>
                                                    <option value="last-half">Last Half</option>
                                                    <option value="multiple-days">Multiple Day(s)</option>
                                                </select>
                                                {renderEditFieldErrors('duration_scheme')}
                                            </div>

                                            {editForm?.duration_scheme === 'multiple-days' ? (
                                                <>
                                                    <div className="col-12 col-sm-6">
                                                        <label className="al-label" htmlFor="editStartDateInput">Start Date <span className="al-text-error">*</span></label>
                                                        <input
                                                            className={`form-control font-mono ${editFieldHasErrors('start_date') ? 'is-invalid' : ''}`}
                                                            id="editStartDateInput"
                                                            type="date"
                                                            value={editForm?.start_date || ''}
                                                            onChange={(event) => {
                                                                setEditForm((currentForm) => ({
                                                                    ...currentForm,
                                                                    start_date: event.target.value,
                                                                    single_date: event.target.value,
                                                                }))
                                                                setEditClientErrors((currentErrors) => {
                                                                    const nextErrors = { ...currentErrors }
                                                                    delete nextErrors.start_date
                                                                    return nextErrors
                                                                })
                                                            }}
                                                            disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                            aria-invalid={editFieldHasErrors('start_date')}
                                                            aria-describedby={editFieldHasErrors('start_date') ? 'edit-start_date-errors' : undefined}
                                                            required
                                                        />
                                                        {renderEditFieldErrors('start_date')}
                                                    </div>

                                                    <div className="col-12 col-sm-6">
                                                        <label className="al-label" htmlFor="editEndDateInput">End Date <span className="al-text-error">*</span></label>
                                                        <input
                                                            className={`form-control font-mono ${editFieldHasErrors('end_date') ? 'is-invalid' : ''}`}
                                                            id="editEndDateInput"
                                                            type="date"
                                                            min={editForm?.start_date || ''}
                                                            value={editForm?.end_date || ''}
                                                            onChange={(event) => {
                                                                setEditForm((currentForm) => ({ ...currentForm, end_date: event.target.value }))
                                                                setEditClientErrors((currentErrors) => {
                                                                    const nextErrors = { ...currentErrors }
                                                                    delete nextErrors.end_date
                                                                    return nextErrors
                                                                })
                                                            }}
                                                            disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                            aria-invalid={editFieldHasErrors('end_date')}
                                                            aria-describedby={editFieldHasErrors('end_date') ? 'edit-end_date-errors' : undefined}
                                                            required
                                                        />
                                                        {renderEditFieldErrors('end_date')}
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="col-12 col-sm-6">
                                                    <label className="al-label" htmlFor="editSingleDateInput">Date <span className="al-text-error">*</span></label>
                                                    <input
                                                        className={`form-control font-mono ${editFieldHasErrors('start_date') ? 'is-invalid' : ''}`}
                                                        id="editSingleDateInput"
                                                        type="date"
                                                        value={editForm?.single_date || ''}
                                                        onChange={(event) => {
                                                            setEditForm((currentForm) => ({
                                                                ...currentForm,
                                                                single_date: event.target.value,
                                                                start_date: event.target.value,
                                                                end_date: event.target.value,
                                                            }))
                                                            setEditClientErrors((currentErrors) => {
                                                                const nextErrors = { ...currentErrors }
                                                                delete nextErrors.start_date
                                                                delete nextErrors.end_date
                                                                return nextErrors
                                                            })
                                                        }}
                                                        disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                        aria-invalid={editFieldHasErrors('start_date')}
                                                        aria-describedby={editFieldHasErrors('start_date') ? 'edit-start_date-errors' : undefined}
                                                        required
                                                    />
                                                    {renderEditFieldErrors('start_date')}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </section>

                                {/* <!-- Section 2 --> */}
                                <section className="card al-card shadow-sm">
                                    <div className="card-body p-3 p-md-4">
                                        <div className="al-card-section-head d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 mb-4">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="al-step font-mono">2</span>
                                                <h3 className="h6 fw-semibold m-0 al-text-strong">Justification &amp; Emergency Contacts</h3>
                                            </div>
                                            <span className="small fw-medium al-text-outline">Clinical Coverage</span>
                                        </div>

                                        <div className="row g-3">
                                            <div className="col-12">
                                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-1">
                                                    <label className="al-label m-0" htmlFor="editLeaveReason">Reason for Leave / Clinical Handover Context <span className="al-text-error">*</span></label>
                                                    <span className="al-text-2xs al-text-outline">{editForm?.reason.length || 0} / 500 characters</span>
                                                </div>
                                                <textarea
                                                    className={`form-control ${editFieldHasErrors('reason') ? 'is-invalid' : ''}`}
                                                    id="editLeaveReason"
                                                    rows="3"
                                                    maxLength={500}
                                                    value={editForm?.reason || ''}
                                                    onChange={(event) => {
                                                        setEditForm((currentForm) => ({ ...currentForm, reason: event.target.value }))
                                                        setEditClientErrors((currentErrors) => {
                                                            const nextErrors = { ...currentErrors }
                                                            delete nextErrors.reason
                                                            return nextErrors
                                                        })
                                                    }}
                                                    disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                    aria-invalid={editFieldHasErrors('reason')}
                                                    aria-describedby={editFieldHasErrors('reason') ? 'edit-reason-errors' : undefined}
                                                    required
                                                />
                                                {renderEditFieldErrors('reason')}
                                            </div>

                                            <div className="col-12 col-md-6">
                                                <label className="al-label" htmlFor="editContactPhone">Contact Number During Absence<span className="al-label-muted fw-normal">(Optional)</span></label>
                                                <div className="input-group">
                                                    <span className="input-group-text"><span className="material-symbols-outlined al-icon-lg">call</span></span>
                                                    <input
                                                        className={`form-control font-mono ${editFieldHasErrors('contact_phone') ? 'is-invalid' : ''}`}
                                                        id="editContactPhone"
                                                        type="tel"
                                                        value={editForm?.contact_phone || ''}
                                                        onChange={(event) => {
                                                            setEditForm((currentForm) => ({ ...currentForm, contact_phone: event.target.value }))
                                                            setEditClientErrors((currentErrors) => {
                                                                const nextErrors = { ...currentErrors }
                                                                delete nextErrors.contact_phone
                                                                return nextErrors
                                                            })
                                                        }}
                                                        maxLength={30}
                                                        disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                        aria-invalid={editFieldHasErrors('contact_phone')}
                                                        aria-describedby={editFieldHasErrors('contact_phone') ? 'edit-contact_phone-errors' : undefined}
                                                    />
                                                </div>
                                                {renderEditFieldErrors('contact_phone')}
                                            </div>

                                            <div className="col-12 col-md-6">
                                                <label className="al-label" htmlFor="editContactAlt">Alternate Communication / Travel Address <span className="al-label-muted fw-normal">(Optional)</span></label>
                                                <div className="input-group">
                                                    <span className="input-group-text"><span className="material-symbols-outlined al-icon-lg">home_pin</span></span>
                                                    <input
                                                        className={`form-control ${editFieldHasErrors('alternate_address') ? 'is-invalid' : ''}`}
                                                        id="editContactAlt"
                                                        type="text"
                                                        value={editForm?.alternate_address || ''}
                                                        onChange={(event) => {
                                                            setEditForm((currentForm) => ({ ...currentForm, alternate_address: event.target.value }))
                                                            setEditClientErrors((currentErrors) => {
                                                                const nextErrors = { ...currentErrors }
                                                                delete nextErrors.alternate_address
                                                                return nextErrors
                                                            })
                                                        }}
                                                        maxLength={1000}
                                                        disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                        aria-invalid={editFieldHasErrors('alternate_address')}
                                                        aria-describedby={editFieldHasErrors('alternate_address') ? 'edit-alternate_address-errors' : undefined}
                                                    />
                                                </div>
                                                {renderEditFieldErrors('alternate_address')}
                                            </div>

                                            <div className="col-12">
                                                <span className={`al-label ${editFieldHasErrors('attachments') ? 'text-danger' : ''}`}>Supporting Documents</span>
                                                {existingEditAttachments.length > 0 ? (
                                                    <div className="d-flex flex-column gap-2 mb-3">
                                                        {existingEditAttachments.map((attachment) => {
                                                            const isRemoved = removedEditAttachmentNumbers.includes(attachment.number)

                                                            return (
                                                                <div
                                                                    className={`al-file-row ${isRemoved ? 'opacity-50' : ''}`}
                                                                    key={attachment.number}
                                                                >
                                                                    <div className="d-flex align-items-center gap-2 al-min-w-0 flex-grow-1">
                                                                        <span className="material-symbols-outlined al-icon-lg al-text-primary">description</span>
                                                                        <span className="fw-medium al-text-strong text-break">{attachment.name}</span>
                                                                        {isRemoved && <span className="small text-danger">Will be removed</span>}
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-sm btn-brand-outline flex-shrink-0"
                                                                        disabled={!isEditApplicationPending || isUpdatingLeaveApplication}
                                                                        aria-pressed={isRemoved}
                                                                        onClick={() => setRemovedEditAttachmentNumbers((numbers) => (
                                                                            isRemoved
                                                                                ? numbers.filter((number) => number !== attachment.number)
                                                                                : [...numbers, attachment.number]
                                                                        ))}
                                                                    >
                                                                        {isRemoved ? 'Keep' : 'Remove'}
                                                                    </button>
                                                                </div>
                                                            )
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className="small text-on-surface-variant-tok">No supporting documents are attached.</p>
                                                )}

                                                {isEditApplicationPending && (
                                                    <>
                                                        <label
                                                            className={`al-dropzone ${editFieldHasErrors('attachments') ? 'border border-danger' : ''}`}
                                                            htmlFor="editSupportingDoc"
                                                            onDragOver={(event) => event.preventDefault()}
                                                            onDrop={(event) => {
                                                                event.preventDefault()
                                                                addAttachments(event.dataTransfer.files, {
                                                                    currentAttachments: editAttachments,
                                                                    setTargetAttachments: setEditAttachments,
                                                                    setTargetErrors: setEditClientErrors,
                                                                    reservedCount: retainedEditAttachmentCount,
                                                                })
                                                            }}
                                                        >
                                                            <input
                                                                type="file"
                                                                id="editSupportingDoc"
                                                                className="visually-hidden"
                                                                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                                                multiple
                                                                disabled={isUpdatingLeaveApplication}
                                                                aria-invalid={editFieldHasErrors('attachments')}
                                                                aria-describedby={editFieldHasErrors('attachments') ? 'edit-attachments-errors' : undefined}
                                                                onChange={(event) => {
                                                                    addAttachments(event.target.files, {
                                                                        currentAttachments: editAttachments,
                                                                        setTargetAttachments: setEditAttachments,
                                                                        setTargetErrors: setEditClientErrors,
                                                                        reservedCount: retainedEditAttachmentCount,
                                                                    })
                                                                    event.target.value = ''
                                                                }}
                                                            />
                                                            <span className="al-dropzone-icon"><span className="material-symbols-outlined">cloud_upload</span></span>
                                                            <span className="d-block small fw-medium al-text-strong">
                                                                <span className="al-link">Click to upload documents</span> or drag and drop files here
                                                            </span>
                                                            <span className="d-block text-label-md al-text-outline mt-1">
                                                                PDF, JPG, or PNG files up to 2 MB each. Maximum 4 documents total.
                                                            </span>
                                                        </label>
                                                        {renderEditFieldErrors('attachments')}

                                                        {editAttachments.map((attachment) => (
                                                            <div className="al-file-row mt-2" key={attachment.id}>
                                                                <div className="d-flex flex-column gap-1 al-min-w-0 flex-grow-1">
                                                                    <div className="d-flex flex-wrap align-items-center gap-2">
                                                                        <span className="material-symbols-outlined al-icon-lg al-text-primary">description</span>
                                                                        <span className="fw-medium al-text-strong text-break">{attachment.file.name}</span>
                                                                        <span className="al-text-outline font-mono">({formatFileSize(attachment.file.size)})</span>
                                                                        <span className="small al-text-outline">
                                                                            {attachment.status === 'loading' ? `Loading ${attachment.progress}%` : 'Ready'}
                                                                        </span>
                                                                    </div>
                                                                    {attachment.status === 'loading' && (
                                                                        <div
                                                                            className="al-file-progress"
                                                                            role="progressbar"
                                                                            aria-label={`Loading ${attachment.file.name}`}
                                                                            aria-valuemin="0"
                                                                            aria-valuemax="100"
                                                                            aria-valuenow={attachment.progress}
                                                                        >
                                                                            <span style={{ width: `${attachment.progress}%` }} />
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    className="al-icon-remove flex-shrink-0"
                                                                    title="Remove attachment"
                                                                    aria-label={`Remove ${attachment.file.name}`}
                                                                    disabled={isUpdatingLeaveApplication}
                                                                    onClick={() => setEditAttachments((currentAttachments) =>
                                                                        currentAttachments.filter((currentAttachment) => currentAttachment.id !== attachment.id)
                                                                    )}
                                                                >
                                                                    <span className="material-symbols-outlined al-icon-md">close</span>
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                <div className="al-ack">
                                    <div className="form-check d-flex align-items-start gap-2 ps-0">
                                        <input
                                            className="form-check-input mt-1 ms-0 flex-shrink-0"
                                            type="checkbox"
                                            id="editAckCheck"
                                            checked={Boolean(leaveApplicationToEdit?.acknowledged_at)}
                                            disabled
                                        />
                                        <label className="form-check-label small al-text-strong" htmlFor="editAckCheck">
                                            I hereby confirm that all information provided is accurate and complies strictly with the hospital clinical staff regulations. I have coordinated emergency patient handover with my departmental locum supervisor and ensure continuous cell contact readiness for acute alerts.
                                        </label>
                                    </div>
                                </div>

                            </form>
                        </div>

                        <div className="modal-footer-tok d-flex flex-wrap align-items-center justify-content-between gap-3">
                            {leaveApplicationEditStatus === 'pending' ? (
                                <span className="small text-on-surface-variant-tok">
                                    This application is pending and can be updated.
                                </span>
                            ) : leaveApplicationToEdit ? (
                                <p className="small text-on-surface-variant-tok mb-0" role="status">
                                    {getLeaveApplicationEditStatusMessage(leaveApplicationToEdit.status)}
                                </p>
                            ) : <span />}
                            <div className="d-flex align-items-center gap-2 ms-auto">
                                {leaveApplicationEditStatus === 'pending' && (
                                    <button
                                        type="submit"
                                        form="editDoctorForm"
                                        className="btn btn-brand-primary"
                                        disabled={isUpdatingLeaveApplication}
                                    >
                                        {isUpdatingLeaveApplication ? 'Updating...' : 'Update'}
                                    </button>
                                )}
                                <button type="button" className="btn btn-brand-outline" data-bs-dismiss="modal">Close</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

        </>
    )
}
