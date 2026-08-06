"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthState } from "../../../hooks/useAuthState";
import { useActiveCompany } from "../../../hooks/useActiveCompany";
import { supabase } from "../../../lib/supabaseClient";

import { fetchWorkOrders, safeStatus } from "../../../lib/supabase/workOrders";
import { MR_THEME } from "../../../lib/theme";
import ShiftStatusCard from "./components/ShiftStatusCard";
import CurrentWorkCard from "./components/CurrentWorkCard";
import TodayAtAGlanceCard from "./components/TodayAtAGlanceCard";
import RecentWorkOrdersCard from "./components/RecentWorkOrdersCard";
import RecentShiftActivityCard from "./components/RecentShiftActivityCard";
import {
    getMemberWorkSchedule,
    type MemberWorkScheduleRow,
} from "../../../lib/supabase/memberWorkSchedules";
import {
    getScheduledShiftExplanationRequirement,
    type ScheduledShiftExplanationRequirement,
    type ShiftScheduleAction,
    type WorkTimeMode,
} from "../../../lib/payroll/calculations";

import {
    checkIn,
    checkOut,
    formatDurationHHMMSS,
    getOpenShift,
    getRecentShifts,
    getTodayShiftSummary,
    type ShiftRow,
    type ShiftSummary,
} from "../../../lib/supabase/shifts";

type WorkOrder = {
    work_order_id: string;
    job_type?: string | null;
    customer_name?: string | null;
    service_address?: string | null;
    status: "new" | "in_progress" | "resolved" | "closed";
    assigned_to?: string | null;
};

type PendingShiftTimingAction = {
    action: ShiftScheduleAction;
    requirement: ScheduledShiftExplanationRequirement;
};

const WEEKDAY_TO_NUMBER: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
};

function getWeekdayInTimezone(
    date: Date,
    timezone: string
) {
    const weekday = new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        timeZone: timezone,
    }).format(date);

    return WEEKDAY_TO_NUMBER[weekday] ?? date.getDay();
}

function getScheduleDurationHours(
    startTime: string | null,
    endTime: string | null
) {
    if (!startTime || !endTime) return null;

    const [startHour, startMinute] = startTime
        .slice(0, 5)
        .split(":")
        .map(Number);
    const [endHour, endMinute] = endTime
        .slice(0, 5)
        .split(":")
        .map(Number);

    if (
        !Number.isFinite(startHour) ||
        !Number.isFinite(startMinute) ||
        !Number.isFinite(endHour) ||
        !Number.isFinite(endMinute)
    ) {
        return null;
    }

    const startTotalMinutes =
        startHour * 60 + startMinute;
    const endTotalMinutes =
        endHour * 60 + endMinute;
    const durationMinutes =
        endTotalMinutes - startTotalMinutes;

    if (durationMinutes <= 0) return null;

    return durationMinutes / 60;
}

function formatScheduleTime(value: string | null) {
    if (!value) return null;

    const [hourPart, minutePart] = value
        .slice(0, 5)
        .split(":");

    const hour = Number(hourPart);
    const minute = Number(minutePart);

    if (
        !Number.isInteger(hour) ||
        !Number.isInteger(minute)
    ) {
        return value.slice(0, 5);
    }

    const suffix = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;

    return `${displayHour}:${String(minute).padStart(
        2,
        "0"
    )} ${suffix}`;
}

function MyDayContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const returnTo = searchParams.get("returnTo");
    const { user, authLoading } = useAuthState();
    const {
        companyId,
        companyName,
        companyTimezone,
        isLoadingCompany,
    } = useActiveCompany();

    const [loading, setLoading] = useState(true);
    const [openShift, setOpenShift] = useState<ShiftRow | null>(null);

    const [shiftBusy, setShiftBusy] = useState(false);
    const [shiftMsg, setShiftMsg] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [mounted, setMounted] = useState(false);
    const [isCompactDesktop, setIsCompactDesktop] = useState(false);
    const [prettyDate, setPrettyDate] = useState("");
    const [shiftElapsed, setShiftElapsed] = useState("00:00:00");
    const [todayShiftSummary, setTodayShiftSummary] = useState<ShiftSummary | null>(null);
    const [shiftSummaryLoading, setShiftSummaryLoading] = useState(false);
    const [recentShifts, setRecentShifts] = useState<ShiftRow[]>([]);
    const [recentShiftsLoading, setRecentShiftsLoading] =
        useState(false);
    const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
    const [workOrdersLoading, setWorkOrdersLoading] = useState(false);
    const [technicianDisplayName, setTechnicianDisplayName] = useState("");
    const [workTimeMode, setWorkTimeMode] =
        useState<WorkTimeMode>("scheduled");
    const [scheduleRows, setScheduleRows] =
        useState<MemberWorkScheduleRow[]>([]);
    const [pendingTimingAction, setPendingTimingAction] =
        useState<PendingShiftTimingAction | null>(null);
    const [timingExplanation, setTimingExplanation] = useState("");

    useEffect(() => {
        setMounted(true);
        setPrettyDate(new Date().toLocaleDateString());
    }, []);
    useEffect(() => {
        if (!user?.id || !companyId) {
            setTechnicianDisplayName("");
            return;
        }

        let cancelled = false;

        (async () => {
            const { data, error } = await supabase
                .from("profiles")
                .select("full_name")
                .eq("user_id", user.id)
                .eq("company_id", companyId)
                .maybeSingle();

            if (cancelled) return;

            if (error) {
                console.warn("Could not load technician profile name:", error.message);
                setTechnicianDisplayName("");
                return;
            }

            setTechnicianDisplayName(data?.full_name?.trim() ?? "");
        })();

        return () => {
            cancelled = true;
        };
    }, [user?.id, companyId]);

    useEffect(() => {
        if (!user?.id || !companyId) {
            setWorkTimeMode("scheduled");
            setScheduleRows([]);
            return;
        }

        let cancelled = false;

        (async () => {
            try {
                const [membershipResult, memberSchedule] =
                    await Promise.all([
                        supabase
                            .from("company_members")
                            .select("work_time_mode")
                            .eq("company_id", companyId)
                            .eq("user_id", user.id)
                            .maybeSingle(),
                        getMemberWorkSchedule(companyId, user.id),
                    ]);

                if (cancelled) return;

                if (membershipResult.error) {
                    throw membershipResult.error;
                }

                setWorkTimeMode(
                    (membershipResult.data?.work_time_mode as
                        | WorkTimeMode
                        | null) ?? "scheduled"
                );
                setScheduleRows(memberSchedule);
            } catch (error) {
                if (cancelled) return;

                console.warn(
                    "Could not load employee work-time policy:",
                    error
                );
                setWorkTimeMode("scheduled");
                setScheduleRows([]);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [companyId, user?.id]);

    useEffect(() => {
        const updateDensity = () => {
            setIsCompactDesktop(window.innerWidth >= 900);
        };

        updateDensity();
        window.addEventListener("resize", updateDensity);

        return () => window.removeEventListener("resize", updateDensity);
    }, []);

    useEffect(() => {
        if (!openShift?.check_in_at) {
            setShiftElapsed("00:00:00");
            return;
        }

        const updateElapsed = () => {
            const start = new Date(openShift.check_in_at).getTime();
            const now = Date.now();
            const diffMs = Math.max(0, now - start);

            const totalSeconds = Math.floor(diffMs / 1000);
            const hours = Math.floor(totalSeconds / 3600);
            const minutes = Math.floor((totalSeconds % 3600) / 60);
            const seconds = totalSeconds % 60;

            const hh = String(hours).padStart(2, "0");
            const mm = String(minutes).padStart(2, "0");
            const ss = String(seconds).padStart(2, "0");

            setShiftElapsed(`${hh}:${mm}:${ss}`);
        };

        updateElapsed();
        const interval = window.setInterval(updateElapsed, 1000);

        return () => window.clearInterval(interval);
    }, [openShift?.check_in_at]);

    const refreshShift = useCallback(async (cid: string) => {
        const { data, error } = await getOpenShift(cid);
        if (error) throw error;
        setOpenShift((data as ShiftRow | null) ?? null);
    }, []);

    const refreshTodayShiftSummary = useCallback(async (cid: string) => {
        setShiftSummaryLoading(true);
        try {
            const summary = await getTodayShiftSummary(cid);
            setTodayShiftSummary(summary);
        } finally {
            setShiftSummaryLoading(false);
        }
    }, []);

    const refreshRecentShifts = useCallback(
        async (cid: string) => {
            setRecentShiftsLoading(true);

            try {
                const { data, error } =
                    await getRecentShifts(cid, 5);

                if (error) throw error;

                setRecentShifts(
                    (data ?? []) as ShiftRow[]
                );
            } catch (error) {
                console.warn(
                    "Could not load recent shift activity:",
                    error
                );
                setRecentShifts([]);
            } finally {
                setRecentShiftsLoading(false);
            }
        },
        []
    );

    const refreshWorkOrders = useCallback(async (cid: string) => {
        setWorkOrdersLoading(true);
        try {
            const { data, error } = await fetchWorkOrders(cid);
            if (error) throw error;

            const mapped = (data ?? []).map((r: any) => ({
                work_order_id: r.work_order_id,
                job_type: r.job_type ?? null,
                customer_name: r.customer_name ?? null,
                service_address: r.service_address ?? null,
                status: safeStatus(r.status),
                assigned_to: r.assigned_to ?? null,
            })) as WorkOrder[];

            setWorkOrders(mapped);
        } catch (e) {
            setWorkOrders([]);
        } finally {
            setWorkOrdersLoading(false);
        }
    }, []);

    useEffect(() => {
        if (authLoading) return;

        if (!user) {
            setLoading(false);
            router.replace("/auth");
            return;
        }

        if (isLoadingCompany) return;

        let cancelled = false;

        (async () => {
            setLoading(true);
            setErrorMsg("");
            setShiftMsg("");

            try {
                if (!companyId) {
                    setOpenShift(null);
                    return;
                }

                await Promise.all([
                    refreshShift(companyId),
                    refreshTodayShiftSummary(companyId),
                    refreshRecentShifts(companyId),
                    refreshWorkOrders(companyId),
                ]);
            } catch (e: any) {
                if (!cancelled) {
                    setErrorMsg(e?.message ?? String(e));
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [
        authLoading,
        user?.id,
        isLoadingCompany,
        companyId,
        refreshShift,
        refreshTodayShiftSummary,
        refreshRecentShifts,
        refreshWorkOrders,
        router,
        user,
    ]);

    const buildTimingNote = useCallback(
        (
            action: ShiftScheduleAction,
            requirement: ScheduledShiftExplanationRequirement,
            explanation: string
        ) => {
            const actionLabel =
                action === "check_in" ? "Check-in" : "Check-out";
            const directionLabel =
                requirement.direction === "early"
                    ? "early"
                    : requirement.direction === "late"
                      ? "late"
                      : "on time";
            const deviation = Math.abs(
                requirement.deviation_minutes ?? 0
            );

            return `${actionLabel} schedule explanation: ${directionLabel} by ${deviation} minute${deviation === 1 ? "" : "s"}; scheduled ${requirement.scheduled_time ?? "time unavailable"}. ${explanation.trim()}`;
        },
        []
    );

    const performCheckIn = useCallback(
        async (note?: string) => {
            if (!companyId) return;

            setShiftBusy(true);
            setShiftMsg("");
            setErrorMsg("");

            try {
                const { data, error } = await checkIn(
                    companyId,
                    note
                );
                if (error) throw error;

                setOpenShift((data as ShiftRow) ?? null);
                setShiftMsg("Shift started successfully.");
                setPendingTimingAction(null);
                setTimingExplanation("");
                await Promise.all([
                    refreshTodayShiftSummary(companyId),
                    refreshRecentShifts(companyId),
                ]);

                if (returnTo) {
                    router.replace(returnTo);
                }
            } catch (e: any) {
                setErrorMsg(e?.message ?? String(e));
            } finally {
                setShiftBusy(false);
            }
        },
        [
            companyId,
            refreshTodayShiftSummary,
            refreshRecentShifts,
            returnTo,
            router,
        ]
    );

    const performCheckOut = useCallback(
        async (note?: string) => {
            if (!companyId || !openShift?.shift_id) return;

            setShiftBusy(true);
            setShiftMsg("");
            setErrorMsg("");

            try {
                const nextNote = note
                    ? [openShift.note?.trim(), note]
                          .filter(Boolean)
                          .join("\n")
                    : undefined;

                const { error } = await checkOut(
                    openShift.shift_id,
                    nextNote
                );
                if (error) throw error;

                setShiftMsg("Shift ended successfully.");
                setPendingTimingAction(null);
                setTimingExplanation("");
                await Promise.all([
                    refreshShift(companyId),
                    refreshTodayShiftSummary(companyId),
                    refreshRecentShifts(companyId),
                ]);
            } catch (e: any) {
                setErrorMsg(e?.message ?? String(e));
            } finally {
                setShiftBusy(false);
            }
        },
        [
            companyId,
            openShift,
            refreshShift,
            refreshTodayShiftSummary,
            refreshRecentShifts,
        ]
    );

    const handleCheckIn = useCallback(async () => {
        const requirement =
            getScheduledShiftExplanationRequirement({
                action: "check_in",
                actionAt: new Date(),
                workTimeMode,
                scheduleRows,
                companyTimezone: companyTimezone ?? "UTC",
            });

        if (requirement.required) {
            setPendingTimingAction({
                action: "check_in",
                requirement,
            });
            setTimingExplanation("");
            setShiftMsg("");
            setErrorMsg("");
            return;
        }

        await performCheckIn();
    }, [
        companyTimezone,
        performCheckIn,
        scheduleRows,
        workTimeMode,
    ]);

    const handleCheckOut = useCallback(async () => {
        if (!openShift?.check_in_at) return;

        const requirement =
            getScheduledShiftExplanationRequirement({
                action: "check_out",
                actionAt: new Date(),
                shiftCheckInAt: openShift.check_in_at,
                workTimeMode,
                scheduleRows,
                companyTimezone: companyTimezone ?? "UTC",
            });

        if (requirement.required) {
            setPendingTimingAction({
                action: "check_out",
                requirement,
            });
            setTimingExplanation("");
            setShiftMsg("");
            setErrorMsg("");
            return;
        }

        await performCheckOut();
    }, [
        companyTimezone,
        openShift?.check_in_at,
        performCheckOut,
        scheduleRows,
        workTimeMode,
    ]);

    const confirmTimingAction = useCallback(async () => {
        if (!pendingTimingAction) return;

        const explanation = timingExplanation.trim();

        if (!explanation) {
            setErrorMsg(
                "Enter an explanation before continuing."
            );
            return;
        }

        const note = buildTimingNote(
            pendingTimingAction.action,
            pendingTimingAction.requirement,
            explanation
        );

        if (pendingTimingAction.action === "check_in") {
            await performCheckIn(note);
            return;
        }

        await performCheckOut(note);
    }, [
        buildTimingNote,
        pendingTimingAction,
        performCheckIn,
        performCheckOut,
        timingExplanation,
    ]);

    const cancelTimingAction = useCallback(() => {
        setPendingTimingAction(null);
        setTimingExplanation("");
        setErrorMsg("");
    }, []);

    const myRows = useMemo(() => {
        const uid = user?.id ?? null;
        if (!uid) return [];
        return workOrders.filter((w) => w.assigned_to === uid);
    }, [workOrders, user?.id]);

    const assignedCount = myRows.filter((w) => w.status === "new").length;
    const inProgressCount = myRows.filter((w) => w.status === "in_progress").length;
    const completedCount = myRows.filter(
        (w) => w.status === "resolved" || w.status === "closed"
    ).length;

    const workedTodayLabel = useMemo(() => {
        if (!todayShiftSummary) return "00:00:00";
        return formatDurationHHMMSS(todayShiftSummary.totalSeconds);
    }, [todayShiftSummary]);

    const todaySchedulePresentation = useMemo(() => {
        if (workTimeMode === "flexible_hourly") {
            return {
                label: "Flexible hourly",
                detail:
                    "Payable time is based on recorded check-in and check-out.",
                scheduledHoursLabel: "Flexible",
            };
        }

        if (scheduleRows.length === 0) {
            return {
                label: "Schedule not configured",
                detail:
                    "Ask a supervisor to configure your weekly schedule.",
                scheduledHoursLabel: "Not configured",
            };
        }

        const weekday = getWeekdayInTimezone(
            new Date(),
            companyTimezone ?? "UTC"
        );

        const todaySchedule = scheduleRows.find(
            (row) => row.day_of_week === weekday
        );

        if (
            !todaySchedule ||
            !todaySchedule.is_working_day
        ) {
            return {
                label: "Not scheduled today",
                detail:
                    "You can still start an unscheduled shift when needed.",
                scheduledHoursLabel: "0.0 h",
            };
        }

        const start = formatScheduleTime(
            todaySchedule.start_time
        );
        const end = formatScheduleTime(
            todaySchedule.end_time
        );

        if (!start || !end) {
            return {
                label: "Schedule incomplete",
                detail:
                    "Today is a working day, but its hours are incomplete.",
                scheduledHoursLabel: "Incomplete",
            };
        }

        const scheduledHours =
            getScheduleDurationHours(
                todaySchedule.start_time,
                todaySchedule.end_time
            );

        return {
            label: `${start} – ${end}`,
            detail: "Your scheduled working hours for today.",
            scheduledHoursLabel:
                scheduledHours == null
                    ? "Incomplete"
                    : `${scheduledHours.toFixed(1)} h`,
        };
    }, [
        companyTimezone,
        scheduleRows,
        workTimeMode,
    ]);

    const technicianFirstName = useMemo(() => {
        const rawName = technicianDisplayName.trim();

        return rawName ? rawName.split(/\s+/)[0] : "there";
    }, [technicianDisplayName]);
    const dayGreeting = useMemo(() => {
        if (!mounted) return "Welcome";

        const hour = new Date().getHours();

        if (hour >= 5 && hour < 12) return "Good morning";
        if (hour >= 12 && hour < 18) return "Good afternoon";

        return "Good evening";
    }, [mounted]);

    const operationalMessage = openShift
        ? "You are checked in and ready to operate."
        : "Start your shift to enable work actions.";

    const currentWork =
        myRows.find((w) => w.status === "in_progress") ??
        myRows.find((w) => w.status === "new") ??
        null;

    const currentWorkMessage = currentWork
        ? openShift
            ? "You can continue this work order now."
            : "Start your shift to operate this work order."
        : "No active work right now.";

    const recentWorkRows = [...myRows]
        .sort((a, b) => {
            const rank = (status: WorkOrder["status"]) => {
                if (status === "in_progress") return 0;
                if (status === "new") return 1;
                if (status === "resolved") return 2;
                return 3;
            };

            return rank(a.status) - rank(b.status);
        })
        .slice(0, 3);

    return (
        <div
            style={{
                width: "100%",
                maxWidth: 1180,
                margin: "0 auto",
                padding: isCompactDesktop ? "6px 12px 28px" : "8px 16px 32px 16px",
            }}
        >
            <div
                style={{
                    marginBottom: isCompactDesktop ? 12 : 14,
                    paddingBottom: isCompactDesktop ? 10 : 14,
                    borderBottom: `1px solid ${MR_THEME.colors.border}`,
                }}
            >
                {mounted && prettyDate ? (
                    <div
                        style={{
                            fontSize: 12,
                            fontWeight: 800,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            color: MR_THEME.colors.textSecondary,
                            marginBottom: isCompactDesktop ? 5 : 8,
                        }}
                    >
                        {prettyDate}
                    </div>
                ) : null}

                <h1
                    style={{
                        fontSize: isCompactDesktop ? 30 : 34,
                        lineHeight: 1.05,
                        fontWeight: 900,
                        letterSpacing: "-0.03em",
                        color: MR_THEME.colors.textPrimary,
                        margin: 0,
                    }}
                >
                    {dayGreeting}, {technicianFirstName}
                </h1>

                <div
                    style={{
                        marginTop: isCompactDesktop ? 6 : 8,
                        fontSize: isCompactDesktop ? 14 : 15,
                        color: MR_THEME.colors.textSecondary,
                        lineHeight: 1.5,
                        maxWidth: 760,
                    }}
                >
                    {companyName?.trim()
                        ? `Here’s your day overview for ${companyName}.`
                        : "Here’s your day overview."}
                </div>
            </div>

            {errorMsg ? (
                <div
                    style={{
                        marginBottom: 16,
                        padding: "12px 14px",
                        border: "1px solid #fecaca",
                        background: "#fff5f5",
                        borderRadius: MR_THEME.radius.control,
                        color: MR_THEME.colors.danger,
                        fontSize: 14,
                        fontWeight: 700,
                    }}
                >
                    <strong>Error:</strong> {errorMsg}
                </div>
            ) : null}

            <div style={{ display: "grid", gap: isCompactDesktop ? 12 : 18 }}>
                <ShiftStatusCard
                    compactDesktop={isCompactDesktop}
                    loading={loading}
                    companyId={companyId}
                    openShift={openShift}
                    operationalMessage={operationalMessage}
                    scheduleLabel={
                        todaySchedulePresentation.label
                    }
                    scheduleDetail={
                        todaySchedulePresentation.detail
                    }
                    scheduledHoursLabel={
                        todaySchedulePresentation.scheduledHoursLabel
                    }
                    shiftElapsed={shiftElapsed}
                    shiftSummaryLoading={shiftSummaryLoading}
                    workedTodayLabel={workedTodayLabel}
                    shiftBusy={shiftBusy}
                    shiftMsg={shiftMsg}
                    pendingTimingAction={pendingTimingAction}
                    timingExplanation={timingExplanation}
                    onTimingExplanationChange={setTimingExplanation}
                    onConfirmTimingAction={confirmTimingAction}
                    onCancelTimingAction={cancelTimingAction}
                    onCheckIn={handleCheckIn}
                    onCheckOut={handleCheckOut}
                    onViewWorkOrders={() => router.push("/work-orders")}
                />

                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: isCompactDesktop
                            ? "minmax(0, 0.9fr) minmax(0, 1.1fr)"
                            : "1fr",
                        gap: isCompactDesktop ? 12 : 18,
                        alignItems: "stretch",
                    }}
                >
                    <CurrentWorkCard
                        compactDesktop={isCompactDesktop}
                        currentWork={currentWork}
                        currentWorkMessage={currentWorkMessage}
                        openShift={!!openShift}
                        onResumeWork={(workOrderId) =>
                            router.push(
                                `/work-orders/${workOrderId}`
                            )
                        }
                    />

                    <TodayAtAGlanceCard
                        compactDesktop={isCompactDesktop}
                        loading={workOrdersLoading}
                        assignedCount={assignedCount}
                        inProgressCount={inProgressCount}
                        completedCount={completedCount}
                    />
                </div>

                <RecentWorkOrdersCard
                    compactDesktop={isCompactDesktop}
                    rows={recentWorkRows}
                    onOpenWorkOrder={(workOrderId) =>
                        router.push(
                            `/work-orders/${workOrderId}`
                        )
                    }
                />

                <RecentShiftActivityCard
                    compactDesktop={isCompactDesktop}
                    loading={recentShiftsLoading}
                    shifts={recentShifts}
                    companyTimezone={
                        companyTimezone ?? "UTC"
                    }
                />
            </div>
        </div>
    );
}
export default function MyDayPage() {
    return (
        <Suspense fallback={<div style={{ padding: 20 }}>Loading...</div>}>
            <MyDayContent />
        </Suspense>
    );
}
