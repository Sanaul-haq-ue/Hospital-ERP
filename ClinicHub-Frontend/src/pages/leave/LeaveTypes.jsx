import { useCallback, useEffect, useState } from 'react'
import { toast } from 'react-toastify'
import api from '../../api/axios'
import '../../assets/css/LeaveTypes.css'
import { hasPermission } from "../../utils/permissions";

const emptyLeaveType = {
    name: '',
    code: '',
    status: true,
    description: '',
    paid_type: 'paid',
    annual_entitlement: '',
    max_consecutive_days: '',
    min_advance_notice_days: '',
    carry_forward_allowed: true,
    max_carry_forward_days: '',
    expiry_period: '',
}

const validationMessage = (errors) => (
    errors ? Object.values(errors).flat()[0] : null
)

export default function LeaveTypes() {
    const [leaveTypes, setLeaveTypes] = useState([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [categoryFilter, setCategoryFilter] = useState('all')
    const [statusFilter, setStatusFilter] = useState('all')
    const [selectedLeaveType, setSelectedLeaveType] = useState(null)
    const [editingLeaveType, setEditingLeaveType] = useState(null)
    const [form, setForm] = useState(emptyLeaveType)
    const [errors, setErrors] = useState({})
    const [saving, setSaving] = useState(false)

    const loadLeaveTypes = useCallback(async () => {
        setLoading(true)
        try {
            const response = await api.get('/leave-types')
            setLeaveTypes(response.data)
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not load leave types.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        let isCurrent = true

        api.get('/leave-types')
            .then((response) => {
                if (isCurrent) setLeaveTypes(response.data)
            })
            .catch((error) => {
                if (isCurrent) {
                    toast.error(error.response?.data?.message || 'Could not load leave types.')
                }
            })
            .finally(() => {
                if (isCurrent) setLoading(false)
            })

        return () => {
            isCurrent = false
        }
    }, [])

    const normalizedSearch = search.trim().toLowerCase()
    const filteredLeaveTypes = leaveTypes.filter((leaveType) => {
        const matchesSearch = !normalizedSearch
            || leaveType.name.toLowerCase().includes(normalizedSearch)
            || leaveType.code.toLowerCase().includes(normalizedSearch)
        const matchesCategory = categoryFilter === 'all' || leaveType.paid_type === categoryFilter
        const matchesStatus = statusFilter === 'all'
            || (statusFilter === 'active' ? leaveType.status : !leaveType.status)

        return matchesSearch && matchesCategory && matchesStatus
    })

    const resetForm = () => {
        setForm(emptyLeaveType)
        setErrors({})
    }

    const startEditingLeaveType = (leaveType) => {
        setEditingLeaveType(leaveType)
        setForm({
            name: leaveType.name ?? '',
            code: leaveType.code ?? '',
            status: Boolean(leaveType.status),
            description: leaveType.description ?? '',
            paid_type: leaveType.paid_type ?? 'paid',
            annual_entitlement: leaveType.annual_entitlement ?? '',
            max_consecutive_days: leaveType.max_consecutive_days ?? '',
            min_advance_notice_days: leaveType.min_advance_notice_days ?? '',
            carry_forward_allowed: Boolean(leaveType.carry_forward_allowed),
            max_carry_forward_days: leaveType.max_carry_forward_days ?? '',
            expiry_period: leaveType.expiry_period ?? '',
        })
        setErrors({})
    }

    const updateField = (field, value) => {
        setForm((current) => ({ ...current, [field]: value }))
        setErrors((current) => {
            const next = { ...current }
            delete next[field]
            return next
        })
    }

    const getFieldError = (field) => {
        const error = errors[field]
        return Array.isArray(error) ? error[0] : error
    }

    const handleCreate = async (event) => {
        event.preventDefault()
        setSaving(true)
        setErrors({})

        const nullableNumber = (value) => value === '' ? null : Number(value)

        try {
            const response = await api.post('/leave-types/store', {
                ...form,
                name: form.name.trim(),
                code: form.code.trim(),
                description: form.description.trim() || null,
                annual_entitlement: nullableNumber(form.annual_entitlement),
                max_consecutive_days: nullableNumber(form.max_consecutive_days),
                min_advance_notice_days: nullableNumber(form.min_advance_notice_days),
                max_carry_forward_days: nullableNumber(form.max_carry_forward_days),
                expiry_period: form.expiry_period.trim() || null,
            })

            setLeaveTypes((current) => [response.data, ...current])
            window.bootstrap?.Modal.getInstance(document.getElementById('leave-type-addModal'))?.hide()
            resetForm()
            toast.success(`"${response.data.name}" leave type created successfully.`)
        } catch (error) {
            const validationErrors = error.response?.data?.errors
            if (validationErrors) setErrors(validationErrors)
            toast.error(validationMessage(validationErrors) || error.response?.data?.message || 'Could not create leave type.')
        } finally {
            setSaving(false)
        }
    }

    const handleUpdate = async (event) => {
        event.preventDefault()
        if (!editingLeaveType) return

        setSaving(true)
        setErrors({})
        const nullableNumber = (value) => value === '' ? null : Number(value)

        try {
            const response = await api.put(`/leave-types/update/${editingLeaveType.id}`, {
                ...form,
                name: form.name.trim(),
                code: form.code.trim(),
                description: form.description.trim() || null,
                annual_entitlement: nullableNumber(form.annual_entitlement),
                max_consecutive_days: nullableNumber(form.max_consecutive_days),
                min_advance_notice_days: nullableNumber(form.min_advance_notice_days),
                max_carry_forward_days: nullableNumber(form.max_carry_forward_days),
                expiry_period: form.expiry_period.trim() || null,
            })

            setLeaveTypes((current) => current.map((leaveType) => (
                leaveType.id === response.data.id ? response.data : leaveType
            )))
            setSelectedLeaveType((current) => (
                current?.id === response.data.id ? response.data : current
            ))
            window.bootstrap?.Modal.getInstance(document.getElementById('leave-type-editModal'))?.hide()
            setEditingLeaveType(null)
            toast.success(`"${response.data.name}" leave type updated successfully.`)
        } catch (error) {
            const validationErrors = error.response?.data?.errors
            if (validationErrors) setErrors(validationErrors)
            toast.error(validationMessage(validationErrors) || error.response?.data?.message || 'Could not update leave type.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <>


            <div className="lt-content d-flex flex-column gap-4">

                {/* <!-- ================= PAGE HEADER ================= --> */}
                <section className="row g-3 align-items-xl-center">
                    <div className="col-12 col-xl">
                        <h1 className="text-headline-md lt-title m-0">Leave Types &amp; Policies</h1>
                        <p className="text-body-md text-on-surface-variant-tok lt-max-prose mt-1 mb-0">
                            Configure standardized hospital leave classifications, entitlement quotas, accrual rules, and compliance policies across medical cadres.
                        </p>
                    </div>

                    <div className="col-12 col-xl-auto">
                        <div className="d-flex flex-column flex-sm-row flex-wrap gap-2">
                            {hasPermission("leavePolicy.create") && (
                                <button type="button" className="btn lt-btn-outline-primary justify-content-center" id="btnNewPolicy" data-bs-toggle="offcanvas" data-bs-target="#policy-drawer">
                                    <span className="material-symbols-outlined lt-icon-sm">policy</span><span>+ New Policy</span>
                                </button>
                            )}
                            {hasPermission("leaveType.create") && (
                                <button type="button" className="btn btn-brand-primary d-inline-flex align-items-center justify-content-center gap-2 text-label-md" data-bs-toggle="modal" data-bs-target="#leave-type-addModal" onClick={resetForm}>
                                    <span className="material-symbols-outlined lt-icon-sm">add</span><span>+ Add Leave Type</span>
                                </button>
                            )}
                        </div>
                    </div>
                </section>

                {/* <!-- ================= TABS ================= --> */}
                <ul className="nav nav-tabs lt-tabs" id="ltTabs" role="tablist">
                    {hasPermission("leaveType.view") && (
                        <li className="nav-item" role="presentation">
                            <button className="nav-link active" id="tab-btn-types" data-bs-toggle="tab" data-bs-target="#tab-types" type="button" role="tab" aria-controls="tab-types" aria-selected="true">
                                <span className="material-symbols-outlined lt-icon-md">category</span>
                                <span>Leave Types</span>
                            </button>
                        </li>
                    )}
                    {hasPermission("leavePolicy.view") && (
                        <li className="nav-item" role="presentation">
                            <button className="nav-link" id="tab-btn-policies" data-bs-toggle="tab" data-bs-target="#tab-policies" type="button" role="tab" aria-controls="tab-policies" aria-selected="false">
                                <span className="material-symbols-outlined lt-icon-md">gavel</span>
                                <span>Leave Policies</span>
                            </button>
                        </li>
                    )}
                </ul>

                <div className="tab-content">

                    {/* <!-- ================= TAB 1: LEAVE TYPES ================= --> */}
                    <section className="tab-pane fade show active" id="tab-types" role="tabpanel" aria-labelledby="tab-btn-types" tabindex="0">
                        <div className="d-flex flex-column gap-4">

                            {/* <!-- KPI cards --> */}
                            <div className="row row-cols-1 row-cols-sm-2 row-cols-xl-4 g-3">
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Total Leave Types</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">{leaveTypes.length}</h3>
                                                    <span className="lt-text-xs fw-semibold text-tertiary-tok">All Rosters</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Regular, statutory, and clinical</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-neutral text-primary-tok"><span className="material-symbols-outlined lt-icon-lg">medical_services</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Active Leave Types</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">{leaveTypes.filter((leaveType) => leaveType.status).length}</h3>
                                                    <span className="lt-text-xs fw-semibold text-secondary-tok">Active</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Open for roster allocations</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-secondary-soft"><span className="material-symbols-outlined lt-icon-lg">check_circle</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Paid Leave Types</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">{leaveTypes.filter((leaveType) => leaveType.paid_type === 'paid').length}</h3>
                                                    <span className="lt-text-xs fw-semibold text-primary-tok">Funded</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Clinical &amp; administrative leave</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-primary"><span className="material-symbols-outlined lt-icon-lg">payments</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Unpaid Leave Types</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">{leaveTypes.filter((leaveType) => leaveType.paid_type === 'unpaid').length}</h3>
                                                    <span className="lt-text-xs fw-semibold text-outline-tok">Exclusions</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Loss of pay &amp; study sabbaticals</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-variant"><span className="material-symbols-outlined lt-icon-lg">money_off</span></span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* <!-- Filters --> */}
                            <div className="card lt-card shadow-sm">
                                <div className="card-body">
                                    <div className="row g-2 align-items-center">
                                        <div className="col-12 col-md-6 col-xl-4">
                                            <div className="input-group input-group-sm">
                                                <span className="input-group-text"><span className="material-symbols-outlined lt-icon-sm">search</span></span>
                                                <input type="text" className="form-control" placeholder="Filter name or code (e.g. AL, SL)..." aria-label="Filter leave types" value={search} onChange={(event) => setSearch(event.target.value)} />
                                            </div>
                                        </div>
                                        <div className="col-6 col-md-3 col-xl-auto">
                                            <div className="input-group input-group-sm">
                                                <span className="input-group-text">Category</span>
                                                <select className="form-select" aria-label="Paid type filter" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                                                    <option value="all">All Types</option>
                                                    <option value="paid">Paid</option>
                                                    <option value="unpaid">Unpaid</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div className="col-6 col-md-3 col-xl-auto">
                                            <div className="input-group input-group-sm">
                                                <span className="input-group-text">Status</span>
                                                <select className="form-select" aria-label="Status filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                                                    <option value="all">All Status</option>
                                                    <option value="active">Active Only</option>
                                                    <option value="inactive">Inactive Only</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div className="col-12 col-xl d-flex align-items-center justify-content-end gap-2">
                                            <span className="text-label-md text-outline-tok">Showing {filteredLeaveTypes.length} entries</span>
                                            <button type="button" className="btn btn-sm lt-btn-light px-2" title="Refresh" aria-label="Refresh" onClick={loadLeaveTypes} disabled={loading}>
                                                <span className="material-symbols-outlined lt-icon-sm">refresh</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* <!-- Types table --> */}
                            <div className="card lt-card shadow-sm overflow-hidden">
                                <div className="table-responsive">
                                    <table className="table table-hover lt-table lt-table-types">
                                        <thead>
                                            <tr>
                                                <th scope="col">ID</th>
                                                <th scope="col">Leave Type &amp; Category</th>
                                                <th scope="col" className="text-center">Code</th>
                                                <th scope="col">Medical Classification</th>
                                                <th scope="col" className="text-center">Paid Status</th>
                                                <th scope="col" className="text-end">Annual Entitlement</th>
                                                <th scope="col" className="text-end">Max Consecutive</th>
                                                <th scope="col" className="text-center">Status</th>
                                                <th scope="col" className="text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {loading ? (
                                                <tr><td colSpan="9" className="text-center py-4">Loading leave types...</td></tr>
                                            ) : filteredLeaveTypes.length === 0 ? (
                                                <tr><td colSpan="9" className="text-center py-4">No leave types found.</td></tr>
                                            ) : filteredLeaveTypes.map((leaveType) => (
                                                <tr key={leaveType.id}>
                                                    <td className="lt-mono fw-medium text-outline-tok">LT-{String(leaveType.id).padStart(2, '0')}</td>
                                                    <td><span className="fw-semibold lt-text-strong">{leaveType.name}</span></td>
                                                    <td className="text-center"><span className="lt-code">{leaveType.code}</span></td>
                                                    <td className="lt-col-desc text-on-surface-variant-tok">{leaveType.description || '—'}</td>
                                                    <td className="text-center"><span className={`lt-badge-box ${leaveType.paid_type === 'paid' ? 'lt-tone-emerald' : 'lt-tone-slate'}`}>{leaveType.paid_type === 'paid' ? 'Paid' : 'Unpaid'}</span></td>
                                                    <td className="text-end lt-mono fw-semibold lt-text-strong">{leaveType.annual_entitlement == null ? '—' : `${leaveType.annual_entitlement} Days`}</td>
                                                    <td className="text-end lt-mono lt-text-strong">{leaveType.max_consecutive_days == null ? '—' : `${leaveType.max_consecutive_days} Days`}</td>
                                                    <td className="text-center">
                                                        <span className={`lt-pill lt-pill-bordered ${leaveType.status ? 'lt-tone-teal' : 'lt-tone-slate'}`}><span className="lt-dot"></span> {leaveType.status ? 'Active' : 'Inactive'}</span>
                                                    </td>
                                                    <td className="text-end">
                                                        <div className="d-inline-flex gap-1">
                                                            {hasPermission("leaveType.edit") && (
                                                                <button type="button" className="icon-btn lt-icon-btn-sm" data-bs-toggle="modal" data-bs-target="#leave-type-editModal" title="Edit" aria-label={`Edit ${leaveType.name}`} onClick={() => startEditingLeaveType(leaveType)}>
                                                                    <span className="material-symbols-outlined lt-icon-sm">edit</span>
                                                                </button>
                                                            )}
                                                            <button type="button" className="icon-btn lt-icon-btn-sm" data-bs-toggle="offcanvas" data-bs-target="#leave-type-drawer" title="View Policy Rules" aria-label={`View ${leaveType.name} policy rules`} onClick={() => setSelectedLeaveType(leaveType)}>
                                                                <span className="material-symbols-outlined lt-icon-sm">rule</span>
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="card-footer px-3 px-md-4 py-3 d-flex flex-column flex-sm-row align-items-center justify-content-between gap-2 text-body-sm text-on-surface-variant-tok">
                                    <span>Showing {filteredLeaveTypes.length} of {leaveTypes.length} classifications</span>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* <!-- ================= TAB 2: LEAVE POLICIES ================= --> */}
                    <section className="tab-pane fade" id="tab-policies" role="tabpanel" aria-labelledby="tab-btn-policies" tabindex="0">
                        <div className="d-flex flex-column gap-4">

                            <div className="row row-cols-1 row-cols-sm-2 row-cols-xl-4 g-3">
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Total Policies</p>
                                                <div className="d-flex flex-wrap align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">12</h3>
                                                    <span className="lt-text-xs fw-semibold text-primary-tok">Hospital Standards</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Clinical, Nursing, Admin</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-neutral text-primary-tok"><span className="material-symbols-outlined lt-icon-lg">policy</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Active Policies</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">10</h3>
                                                    <span className="lt-text-xs fw-semibold text-secondary-tok">In Force</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Enforced in shift rosters</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-secondary-soft"><span className="material-symbols-outlined lt-icon-lg">task_alt</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Employees Covered</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value lt-text-strong m-0">248</h3>
                                                    <span className="lt-text-xs fw-semibold text-tertiary-tok">100% Roster</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Medical &amp; non-medical staff</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-tertiary"><span className="material-symbols-outlined lt-icon-lg">groups</span></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="col">
                                    <div className="card lt-card shadow-sm h-100">
                                        <div className="card-body d-flex align-items-center justify-content-between gap-2">
                                            <div>
                                                <p className="text-label-md text-on-surface-variant-tok m-0">Policies Pending Review</p>
                                                <div className="d-flex align-items-baseline gap-2 mt-1">
                                                    <h3 className="text-headline-md lt-kpi-value text-error-tok m-0">2</h3>
                                                    <span className="lt-text-xs fw-semibold text-error-tok">Q3 Audit</span>
                                                </div>
                                                <p className="lt-text-xs text-on-surface-variant-tok mt-1 mb-0">Due for Medical Board review</p>
                                            </div>
                                            <span className="lt-icon-chip lt-tone-error"><span className="material-symbols-outlined lt-icon-lg">pending_actions</span></span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="card lt-card shadow-sm overflow-hidden">
                                <div className="table-responsive">
                                    <table className="table table-hover lt-table lt-table-policies">
                                        <thead>
                                            <tr>
                                                <th scope="col">Policy ID</th>
                                                <th scope="col">Policy Governance Title</th>
                                                <th scope="col">Leave Type</th>
                                                <th scope="col">Applicable Cadre</th>
                                                <th scope="col">Department Scope</th>
                                                <th scope="col">Effective Validity</th>
                                                <th scope="col" className="text-center">Status</th>
                                                <th scope="col" className="text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td className="lt-mono fw-medium text-outline-tok">POL-2025-01</td>
                                                <td className="lt-col-title"><div className="fw-semibold lt-text-strong">Senior Consultant Annual Recess Policy 2025</div><div className="lt-text-xs text-on-surface-variant-tok">Accrual at 2.0 days/mo with 5-day carry forward max</div></td>
                                                <td><span className="lt-code lt-code-lg">Annual Leave (AL)</span></td>
                                                <td><div className="d-flex flex-wrap gap-1"><span className="lt-pill lt-tone-primary">Senior Doctors</span><span className="lt-pill lt-tone-primary">Surgeons</span></div></td>
                                                <td className="text-on-surface-variant-tok">Clinical Only</td>
                                                <td className="lt-mono lt-text-xs">01 Jan 2025 – 31 Dec 2025</td>
                                                <td className="text-center"><span className="lt-pill lt-pill-bordered lt-tone-teal"><span className="lt-dot"></span> Active</span></td>
                                                <td className="text-end">
                                                    <div className="d-inline-flex gap-1">
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" data-bs-toggle="offcanvas" data-bs-target="#policy-drawer" title="View Details" aria-label="View details"><span className="material-symbols-outlined lt-icon-sm">visibility</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Edit" aria-label="Edit"><span className="material-symbols-outlined lt-icon-sm">edit</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Duplicate" aria-label="Duplicate"><span className="material-symbols-outlined lt-icon-sm">content_copy</span></button>
                                                    </div>
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="lt-mono fw-medium text-outline-tok">POL-2025-02</td>
                                                <td className="lt-col-title"><div className="fw-semibold lt-text-strong">Critical Care &amp; ICU Shift Locum Policy</div><div className="lt-text-xs text-on-surface-variant-tok">Strict mandatory replacement officer assignment required</div></td>
                                                <td><span className="lt-code lt-code-lg">Emergency Leave (EL)</span></td>
                                                <td><div className="d-flex flex-wrap gap-1"><span className="lt-pill lt-tone-primary">ICU Specialists</span><span className="lt-pill lt-tone-primary">ER Nurses</span></div></td>
                                                <td className="text-on-surface-variant-tok">Emergency Dept</td>
                                                <td className="lt-mono lt-text-xs">01 Jan 2025 – 31 Dec 2025</td>
                                                <td className="text-center"><span className="lt-pill lt-pill-bordered lt-tone-teal"><span className="lt-dot"></span> Active</span></td>
                                                <td className="text-end">
                                                    <div className="d-inline-flex gap-1">
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" data-bs-toggle="offcanvas" data-bs-target="#policy-drawer" title="View Details" aria-label="View details"><span className="material-symbols-outlined lt-icon-sm">visibility</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Edit" aria-label="Edit"><span className="material-symbols-outlined lt-icon-sm">edit</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Duplicate" aria-label="Duplicate"><span className="material-symbols-outlined lt-icon-sm">content_copy</span></button>
                                                    </div>
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="lt-mono fw-medium text-outline-tok">POL-2025-03</td>
                                                <td className="lt-col-title"><div className="fw-semibold lt-text-strong">Junior Resident Mandatory Study &amp; Sick Protocol</div><div className="lt-text-xs text-on-surface-variant-tok">Requires Academic Supervisor &amp; Head of Department co-signature</div></td>
                                                <td><span className="lt-code lt-code-lg">Sick Leave (SL)</span></td>
                                                <td><div className="d-flex flex-wrap gap-1"><span className="lt-pill lt-tone-primary">Junior Residents</span><span className="lt-pill lt-tone-primary">Interns</span></div></td>
                                                <td className="text-on-surface-variant-tok">All Clinical Depts</td>
                                                <td className="lt-mono lt-text-xs">15 Feb 2025 – 15 Feb 2026</td>
                                                <td className="text-center"><span className="lt-pill lt-pill-bordered lt-tone-amber"><span className="lt-dot"></span> Pending Review</span></td>
                                                <td className="text-end">
                                                    <div className="d-inline-flex gap-1">
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" data-bs-toggle="offcanvas" data-bs-target="#policy-drawer" title="View Details" aria-label="View details"><span className="material-symbols-outlined lt-icon-sm">visibility</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Edit" aria-label="Edit"><span className="material-symbols-outlined lt-icon-sm">edit</span></button>
                                                        <button type="button" className="icon-btn lt-icon-btn-sm" title="Duplicate" aria-label="Duplicate"><span className="material-symbols-outlined lt-icon-sm">content_copy</span></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </section>
                </div>

            </div>

            {/* <!-- MODAL: ADD Leave Types --> */}
            <div className="modal fade lt-scope lt-modal" id="leave-type-addModal" tabindex="-1" aria-labelledby="leave-type-label" aria-hidden="true">
                <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable modal-fullscreen-sm-down">
                    <div className="modal-content shadow">
                        <div className="modal-header px-3 px-md-4 py-3">
                            <div className="d-flex align-items-center gap-2">
                                <span className="lt-icon-chip lt-icon-chip-sm lt-tone-primary"><span className="material-symbols-outlined lt-icon-md">library_add</span></span>
                                <div>
                                    <h2 className="modal-title text-headline-sm lh-sm" id="leave-type-label">Configure Leave Type</h2>
                                    <p className="text-label-md text-on-surface-variant-tok m-0">Define categorization, entitlement quota, and attachment rules</p>
                                </div>
                            </div>
                            <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>

                        <div className="modal-body px-3 px-md-4 py-4">
                            <form id="leave-type-add-form" onSubmit={handleCreate}>

                                {/* <!-- 1. Basic --> */}
                                <h3 className="lt-section-title"><span className="lt-step">1</span> Basic Classification</h3>
                                <div className="row g-3">
                                    <div className="col-12 col-sm-6">
                                        <label className="lt-label" htmlFor="ltName">Leave Type Name *</label>
                                        <input id="ltName" type="text" className="form-control" value={form.name} onChange={(event) => updateField('name', event.target.value)} maxLength="100" required aria-invalid={Boolean(getFieldError('name'))} />
                                        {getFieldError('name') && <small className="text-danger" role="alert">{getFieldError('name')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6">
                                        <label className="lt-label" htmlFor="ltCode">Leave Code (Unique) *</label>
                                        <input id="ltCode" type="text" className="form-control lt-mono fw-medium" value={form.code} onChange={(event) => updateField('code', event.target.value)} maxLength="20" required aria-invalid={Boolean(getFieldError('code'))} />
                                        {getFieldError('code') && <small className="text-danger" role="alert">{getFieldError('code')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6">
                                        <span className="lt-label">Status</span>
                                        <div className="form-check form-switch d-flex align-items-center gap-3 ps-0 pt-1">
                                            <input className="form-check-input ms-0 mt-0" type="checkbox" role="switch" id="ltStatus" checked={form.status} onChange={(event) => updateField('status', event.target.checked)} />
                                            <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="ltStatus">Active for allocations</label>
                                        </div>
                                    </div>
                                    <div className="col-12">
                                        <label className="lt-label" htmlFor="ltDesc">Description</label>
                                        <textarea id="ltDesc" className="form-control" rows="2" value={form.description} onChange={(event) => updateField('description', event.target.value)} maxLength="1000" />
                                        {getFieldError('description') && <small className="text-danger" role="alert">{getFieldError('description')}</small>}
                                    </div>
                                </div>

                                <hr className="lt-section-rule" />

                                {/* <!-- 2. Entitlement --> */}
                                <h3 className="lt-section-title"><span className="lt-step">2</span> Entitlement &amp; Quotas</h3>
                                <div className="row g-3">
                                    <div className="col-12">
                                        <span className="lt-label">Payment Compensation Type</span>
                                        <div className="d-flex flex-column flex-md-row gap-2 gap-md-4">
                                            <div className="form-check">
                                                <input className="form-check-input" type="radio" name="paid_type" id="paidYes" value="paid" checked={form.paid_type === 'paid'} onChange={(event) => updateField('paid_type', event.target.value)} />
                                                <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="paidYes">Paid Leave (100% Base Remuneration)</label>
                                            </div>
                                            <div className="form-check">
                                                <input className="form-check-input" type="radio" name="paid_type" id="paidNo" value="unpaid" checked={form.paid_type === 'unpaid'} onChange={(event) => updateField('paid_type', event.target.value)} />
                                                <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="paidNo">Unpaid Leave (Loss of Pay)</label>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltEntitle">Annual Entitlement (Days)</label>
                                        <input id="ltEntitle" type="number" min="0" step="0.01" className="form-control lt-mono" value={form.annual_entitlement} onChange={(event) => updateField('annual_entitlement', event.target.value)} />
                                        {getFieldError('annual_entitlement') && <small className="text-danger" role="alert">{getFieldError('annual_entitlement')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltConsec">Max Consecutive Days</label>
                                        <input id="ltConsec" type="number" min="1" className="form-control lt-mono" value={form.max_consecutive_days} onChange={(event) => updateField('max_consecutive_days', event.target.value)} />
                                        {getFieldError('max_consecutive_days') && <small className="text-danger" role="alert">{getFieldError('max_consecutive_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltNotice">Min Advance Notice (Days)</label>
                                        <input id="ltNotice" type="number" min="0" className="form-control lt-mono" value={form.min_advance_notice_days} onChange={(event) => updateField('min_advance_notice_days', event.target.value)} />
                                        {getFieldError('min_advance_notice_days') && <small className="text-danger" role="alert">{getFieldError('min_advance_notice_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltCarry">Carry Forward Allowed?</label>
                                        <select id="ltCarry" className="form-select" value={form.carry_forward_allowed ? 'yes' : 'no'} onChange={(event) => updateField('carry_forward_allowed', event.target.value === 'yes')}>
                                            <option value="yes">Yes</option>
                                            <option value="no">No</option>
                                        </select>
                                        {getFieldError('carry_forward_allowed') && <small className="text-danger" role="alert">{getFieldError('carry_forward_allowed')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltCarryMax">Max Carry Forward (Days)</label>
                                        <input id="ltCarryMax" type="number" min="0" className="form-control lt-mono" value={form.max_carry_forward_days} onChange={(event) => updateField('max_carry_forward_days', event.target.value)} />
                                        {getFieldError('max_carry_forward_days') && <small className="text-danger" role="alert">{getFieldError('max_carry_forward_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="ltExpiry">Expiry Period</label>
                                        <input id="ltExpiry" type="text" className="form-control" value={form.expiry_period} onChange={(event) => updateField('expiry_period', event.target.value)} maxLength="100" />
                                        {getFieldError('expiry_period') && <small className="text-danger" role="alert">{getFieldError('expiry_period')}</small>}
                                    </div>
                                </div>
                            </form>
                        </div>

                        <div className="modal-footer px-3 px-md-4 py-3 d-flex flex-column-reverse flex-sm-row justify-content-sm-between">
                            <button type="button" className="btn btn-sm btn-outline-secondary-custom" data-bs-dismiss="modal">Cancel</button>
                            <button type="submit" form="leave-type-add-form" className="btn btn-sm btn-brand-primary px-4" disabled={saving}>{saving ? 'Saving...' : 'Save Leave Type'}</button>
                        </div>
                    </div>
                </div>
            </div>

            {/* <!-- MODAL: Edit Leave Types --> */}
            <div className="modal fade lt-scope lt-modal" id="leave-type-editModal" tabindex="-1" aria-labelledby="leave-type-edit-label" aria-hidden="true">
                <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable modal-fullscreen-sm-down">
                    <div className="modal-content shadow">
                        <div className="modal-header px-3 px-md-4 py-3">
                            <div className="d-flex align-items-center gap-2">
                                <span className="lt-icon-chip lt-icon-chip-sm lt-tone-primary"><span className="material-symbols-outlined lt-icon-md">library_add</span></span>
                                <div>
                                    <h2 className="modal-title text-headline-sm lh-sm" id="leave-type-edit-label">Edit Leave Type</h2>
                                    <p className="text-label-md text-on-surface-variant-tok m-0">Define categorization, entitlement quota, and attachment rules</p>
                                </div>
                            </div>
                            <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>

                        <div className="modal-body px-3 px-md-4 py-4">
                            <form id="leave-type-edit-form" onSubmit={handleUpdate}>
                                <h3 className="lt-section-title"><span className="lt-step">1</span> Basic Classification</h3>
                                <div className="row g-3">
                                    <div className="col-12 col-sm-6">
                                        <label className="lt-label" htmlFor="editLtName">Leave Type Name *</label>
                                        <input id="editLtName" type="text" className="form-control" value={form.name} onChange={(event) => updateField('name', event.target.value)} maxLength="100" required aria-invalid={Boolean(getFieldError('name'))} />
                                        {getFieldError('name') && <small className="text-danger" role="alert">{getFieldError('name')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6">
                                        <label className="lt-label" htmlFor="editLtCode">Leave Code (Unique) *</label>
                                        <input id="editLtCode" type="text" className="form-control lt-mono fw-medium" value={form.code} onChange={(event) => updateField('code', event.target.value)} maxLength="20" required aria-invalid={Boolean(getFieldError('code'))} />
                                        {getFieldError('code') && <small className="text-danger" role="alert">{getFieldError('code')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6">
                                        <span className="lt-label">Status</span>
                                        <div className="form-check form-switch d-flex align-items-center gap-3 ps-0 pt-1">
                                            <input className="form-check-input ms-0 mt-0" type="checkbox" role="switch" id="editLtStatus" checked={form.status} onChange={(event) => updateField('status', event.target.checked)} />
                                            <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="editLtStatus">Active for allocations</label>
                                        </div>
                                    </div>
                                    <div className="col-12">
                                        <label className="lt-label" htmlFor="editLtDesc">Description</label>
                                        <textarea id="editLtDesc" className="form-control" rows="2" value={form.description} onChange={(event) => updateField('description', event.target.value)} maxLength="1000" />
                                        {getFieldError('description') && <small className="text-danger" role="alert">{getFieldError('description')}</small>}
                                    </div>
                                </div>

                                <hr className="lt-section-rule" />
                                <h3 className="lt-section-title"><span className="lt-step">2</span> Entitlement &amp; Quotas</h3>
                                <div className="row g-3">
                                    <div className="col-12">
                                        <span className="lt-label">Payment Compensation Type</span>
                                        <div className="d-flex flex-column flex-md-row gap-2 gap-md-4">
                                            <div className="form-check">
                                                <input className="form-check-input" type="radio" name="edit_paid_type" id="editPaidYes" value="paid" checked={form.paid_type === 'paid'} onChange={(event) => updateField('paid_type', event.target.value)} />
                                                <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="editPaidYes">Paid Leave (100% Base Remuneration)</label>
                                            </div>
                                            <div className="form-check">
                                                <input className="form-check-input" type="radio" name="edit_paid_type" id="editPaidNo" value="unpaid" checked={form.paid_type === 'unpaid'} onChange={(event) => updateField('paid_type', event.target.value)} />
                                                <label className="form-check-label text-body-sm fw-medium lt-text-strong" htmlFor="editPaidNo">Unpaid Leave (Loss of Pay)</label>
                                            </div>
                                        </div>
                                        {getFieldError('paid_type') && <small className="text-danger" role="alert">{getFieldError('paid_type')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtEntitlement">Annual Entitlement (Days)</label>
                                        <input id="editLtEntitlement" type="number" min="0" step="0.01" className="form-control lt-mono" value={form.annual_entitlement} onChange={(event) => updateField('annual_entitlement', event.target.value)} />
                                        {getFieldError('annual_entitlement') && <small className="text-danger" role="alert">{getFieldError('annual_entitlement')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtConsecutive">Max Consecutive Days</label>
                                        <input id="editLtConsecutive" type="number" min="1" className="form-control lt-mono" value={form.max_consecutive_days} onChange={(event) => updateField('max_consecutive_days', event.target.value)} />
                                        {getFieldError('max_consecutive_days') && <small className="text-danger" role="alert">{getFieldError('max_consecutive_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtNotice">Min Advance Notice (Days)</label>
                                        <input id="editLtNotice" type="number" min="0" className="form-control lt-mono" value={form.min_advance_notice_days} onChange={(event) => updateField('min_advance_notice_days', event.target.value)} />
                                        {getFieldError('min_advance_notice_days') && <small className="text-danger" role="alert">{getFieldError('min_advance_notice_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtCarry">Carry Forward Allowed?</label>
                                        <select id="editLtCarry" className="form-select" value={form.carry_forward_allowed ? 'yes' : 'no'} onChange={(event) => updateField('carry_forward_allowed', event.target.value === 'yes')}>
                                            <option value="yes">Yes</option>
                                            <option value="no">No</option>
                                        </select>
                                        {getFieldError('carry_forward_allowed') && <small className="text-danger" role="alert">{getFieldError('carry_forward_allowed')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtCarryMax">Max Carry Forward (Days)</label>
                                        <input id="editLtCarryMax" type="number" min="0" className="form-control lt-mono" value={form.max_carry_forward_days} onChange={(event) => updateField('max_carry_forward_days', event.target.value)} />
                                        {getFieldError('max_carry_forward_days') && <small className="text-danger" role="alert">{getFieldError('max_carry_forward_days')}</small>}
                                    </div>
                                    <div className="col-12 col-sm-6 col-md-4">
                                        <label className="lt-label" htmlFor="editLtExpiry">Expiry Period</label>
                                        <input id="editLtExpiry" type="text" className="form-control" value={form.expiry_period} onChange={(event) => updateField('expiry_period', event.target.value)} maxLength="100" />
                                        {getFieldError('expiry_period') && <small className="text-danger" role="alert">{getFieldError('expiry_period')}</small>}
                                    </div>
                                </div>
                            </form>
                        </div>

                        <div className="modal-footer px-3 px-md-4 py-3 d-flex flex-column-reverse flex-sm-row justify-content-sm-between">
                            <button type="button" className="btn btn-sm btn-outline-secondary-custom" data-bs-dismiss="modal">Cancel</button>
                            <button type="submit" form="leave-type-edit-form" className="btn btn-sm btn-brand-primary px-4" disabled={saving || !editingLeaveType}>{saving ? 'Saving...' : 'Save Changes'}</button>
                        </div>
                    </div>
                </div>
            </div>

            {/* <!-- OFFCANVAS: Leave Types DETAILS--> */}
            <div className="offcanvas offcanvas-end lt-scope lt-offcanvas" tabindex="-1" id="leave-type-drawer" aria-labelledby="leave-type-drawer-label">
                <div className="offcanvas-header p-3 p-md-4">
                    <div className="d-flex align-items-center gap-2">
                        <span className="lt-icon-chip lt-icon-chip-md lt-tone-secondary-soft"><span className="material-symbols-outlined lt-icon-md">verified_user</span></span>
                        <div>
                            <span className="text-label-md text-outline-tok lt-mono d-block">{selectedLeaveType ? `LT-${String(selectedLeaveType.id).padStart(2, '0')}` : 'Leave Type'}</span>
                            <h2 className="text-headline-sm lh-sm m-0" id="leave-type-drawer-label">Leave Type Details</h2>
                        </div>
                    </div>
                    <button type="button" className="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
                </div>

                <div className="offcanvas-body p-3 p-md-4 d-flex flex-column gap-4">

                    {selectedLeaveType && (
                        <>
                            <div className="lt-panel">
                                <span className="text-label-md fw-semibold text-primary-tok lt-uppercase d-block">Leave Type Name</span>
                                <h3 className="h6 fw-semibold lt-text-strong mt-1 mb-0">{selectedLeaveType.name} <span className="lt-code ms-1">{selectedLeaveType.code}</span></h3>
                                <p className="text-body-sm text-on-surface-variant-tok mt-2 mb-0">{selectedLeaveType.description || 'No description provided.'}</p>
                                <span className={`lt-pill lt-pill-bordered mt-2 ${selectedLeaveType.status ? 'lt-tone-teal' : 'lt-tone-slate'}`}>
                                    <span className="lt-dot"></span> {selectedLeaveType.status ? 'Active' : 'Inactive'}
                                </span>
                            </div>

                            <div>
                                <h3 className="text-body-md fw-semibold lt-text-strong mb-2">Accrual &amp; Entitlement Method</h3>
                                <div className="row g-2 text-body-sm">
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Paid Status</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.paid_type === 'paid' ? 'Paid' : 'Unpaid'}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Annual Entitlement</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.annual_entitlement == null ? '—' : `${selectedLeaveType.annual_entitlement} Days`}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Max Consecutive Days</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.max_consecutive_days ?? '—'}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Min Advance Notice</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.min_advance_notice_days == null ? '—' : `${selectedLeaveType.min_advance_notice_days} Days`}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Carry Forward Allowed</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.carry_forward_allowed ? 'Yes' : 'No'}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Max Carry Forward</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.max_carry_forward_days == null ? '—' : `${selectedLeaveType.max_carry_forward_days} Days`}</span></div></div>
                                    <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Expiry Period</span><span className="fw-semibold lt-text-strong lt-mono">{selectedLeaveType.expiry_period || '—'}</span></div></div>
                                </div>
                            </div>

                            <div className="lt-divider-top pt-3 lt-text-xs text-on-surface-variant-tok d-flex flex-column gap-1">
                                <div className="d-flex justify-content-between gap-2"><span>Created By:</span><span className="fw-medium lt-text-strong">{selectedLeaveType.creator ? `${selectedLeaveType.creator.first_name} ${selectedLeaveType.creator.last_name}` : `User #${selectedLeaveType.create_by}`}</span></div>
                                {selectedLeaveType.edited_by && <div className="d-flex justify-content-between gap-2"><span>Edited By:</span><span className="lt-text-strong">{selectedLeaveType.editor ? `${selectedLeaveType.editor.first_name} ${selectedLeaveType.editor.last_name}` : `User #${selectedLeaveType.edited_by}`}</span></div>}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* <!-- ======================================================== --> */}
            {/* <!-- OFFCANVAS: Policies DETAILS                                --> */}
            {/* <!-- ======================================================== --> */}
            <div className="offcanvas offcanvas-end lt-scope lt-offcanvas" tabindex="-1" id="policy-drawer" aria-labelledby="policy-drawer-label">
                <div className="offcanvas-header p-3 p-md-4">
                    <div className="d-flex align-items-center gap-2">
                        <span className="lt-icon-chip lt-icon-chip-md lt-tone-secondary-soft"><span className="material-symbols-outlined lt-icon-md">verified_user</span></span>
                        <div>
                            <span className="text-label-md text-outline-tok lt-mono d-block">LT-01</span>
                            <h2 className="text-headline-sm lh-sm m-0" id="policy-drawer-label">Policy Details</h2>
                        </div>
                    </div>
                    <button type="button" className="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
                </div>

                <div className="offcanvas-body p-3 p-md-4 d-flex flex-column gap-4">

                    <div className="lt-panel">
                        <span className="text-label-md fw-semibold text-primary-tok lt-uppercase d-block">Policy Name</span>
                        <h3 className="h6 fw-semibold lt-text-strong mt-1 mb-0">Annual Leave Policy</h3>
                        <p className="text-body-sm text-on-surface-variant-tok mt-2 mb-0">
                            Standard annual leave policy for all employees.
                        </p>
                    </div>

                    <div>
                        <h3 className="text-body-md fw-semibold lt-text-strong mb-2">Applicable Personnel &amp; Roster</h3>
                        <div className="d-flex flex-column gap-2 text-body-sm">
                            <div className="lt-row-panel d-flex flex-wrap justify-content-between gap-1">
                                <span className="lt-text-strong fw-medium">Cadres Covered</span><span className="text-primary-tok fw-medium">Senior Doctors, Head Surgeons</span>
                            </div>
                            <div className="lt-row-panel d-flex flex-wrap justify-content-between gap-1">
                                <span className="lt-text-strong fw-medium">Department Scope</span><span className="lt-text-strong">Clinical Departments Only</span>
                            </div>
                            <div className="lt-row-panel d-flex flex-wrap justify-content-between gap-1">
                                <span className="lt-text-strong fw-medium">Associated Leave Type</span><span className="lt-mono text-secondary-tok fw-semibold">Annual Leave (AL)</span>
                            </div>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-body-md fw-semibold lt-text-strong mb-2">Accrual &amp; Entitlement Method</h3>
                        <div className="row g-2 text-body-sm">
                            <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Accrual Frequency</span><span className="fw-semibold lt-text-strong lt-mono">2.0 Days / Month</span></div></div>
                            <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Annual Cap</span><span className="fw-semibold lt-text-strong lt-mono">24 Total Days</span></div></div>
                            <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Max Carry Forward</span><span className="fw-semibold lt-text-strong lt-mono">5.0 Days</span></div></div>
                            <div className="col-6"><div className="lt-stat-panel h-100"><span className="text-label-md text-on-surface-variant-tok d-block">Notice Required</span><span className="fw-semibold lt-text-strong lt-mono">14 Days Prior</span></div></div>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-body-md fw-semibold lt-text-strong mb-3">Multi-Level Approval Chain</h3>
                        <div className="lt-chain d-flex flex-column gap-3">
                            <div className="lt-chain-item">
                                <span className="lt-chain-badge">1</span>
                                <div className="flex-grow-1 text-body-sm">
                                    <p className="fw-semibold lt-text-strong m-0">Head of Department (HOD)</p>
                                    <p className="lt-text-xs text-on-surface-variant-tok m-0">Validates emergency duty rota replacement and surgeon coverage.</p>
                                </div>
                            </div>
                            <div className="lt-chain-item">
                                <span className="lt-chain-badge">2</span>
                                <div className="flex-grow-1 text-body-sm">
                                    <p className="fw-semibold lt-text-strong m-0">Medical Director</p>
                                    <p className="lt-text-xs text-on-surface-variant-tok m-0">Approves leaves exceeding 5 consecutive surgical days.</p>
                                </div>
                            </div>
                            <div className="lt-chain-item">
                                <span className="lt-chain-badge lt-chain-badge-final">3</span>
                                <div className="flex-grow-1 text-body-sm">
                                    <p className="fw-semibold lt-text-strong m-0">HR &amp; Payroll Operations</p>
                                    <p className="lt-text-xs text-on-surface-variant-tok m-0">Final automated reconciliation against statutory labor balance.</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="lt-divider-top pt-3 lt-text-xs text-on-surface-variant-tok d-flex flex-column gap-1">
                        <div className="d-flex justify-content-between gap-2"><span>Created By:</span><span className="fw-medium lt-text-strong">Dr. Elena Rostova</span></div>
                        <div className="d-flex justify-content-between gap-2"><span>Last Updated:</span><span className="lt-mono lt-text-strong">12 Feb 2025, 09:42 UTC</span></div>
                        <div className="d-flex justify-content-between gap-2"><span>Effective Period:</span><span className="lt-mono lt-text-strong">01 Jan 2025 – 31 Dec 2025</span></div>
                    </div>
                </div>

                <div className="lt-offcanvas-footer d-flex flex-column flex-sm-row gap-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary-custom flex-fill" data-bs-dismiss="offcanvas">Close</button>
                    <button type="button" className="btn btn-sm btn-brand-primary flex-fill">Edit Governance Rules</button>
                </div>
            </div>
        </>
    )
}
