"use client";

import {
    useCallback,
    useEffect,
    useMemo,
    useState,
    type CSSProperties,
} from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../../../lib/supabaseClient";
import { useAuthState } from "../../../../../hooks/useAuthState";
import { useActiveCompany } from "../../../../../hooks/useActiveCompany";
import MemberHeader from "./components/MemberHeader";
import MemberBasicInfoCard from "./components/MemberBasicInfoCard";
import MemberWorkSummaryCard from "./components/MemberWorkSummaryCard";
import MemberAttendanceCard from "./components/MemberAttendanceCard";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

import {
    getLastShiftForUser,
    getOpenShiftForUser,
    getTodayShiftSummaryForUser,
    getWeekShiftSummaryForUser,
    formatDurationHHMMSS,
    type ShiftRow,
    type ShiftSummary,
} from "../../../../../lib/supabase/shifts";
import { formatDateTime } from "./memberDetailUtils";

type MemberProfileRow = {
    full_name: string | null;
    email: string | null;
    role: "owner" | "admin" | "office_staff" | "tech" | "viewer";
    active: boolean;
};




export default function TeamMemberDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user, authLoading } = useAuthState();
    const { companyId, companyName, myRole, isLoadingCompany } =
        useActiveCompany();

    const memberId = (params as { memberId?: string })?.memberId ?? "";

    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState("");

    const [isEditingBasicInfo, setIsEditingBasicInfo] = useState(false);
    const [fullNameInput, setFullNameInput] = useState("");
    const [roleInput, setRoleInput] = useState<
        "owner" | "admin" | "office_staff" | "tech" | "viewer"
    >("tech");
    const [savingBasicInfo, setSavingBasicInfo] = useState(false);
    const [successMsg, setSuccessMsg] = useState("");

    const [memberProfile, setMemberProfile] = useState<MemberProfileRow | null>(
        null
    );
    const [memberEmail, setMemberEmail] = useState<string>("—");
    const [openShift, setOpenShift] = useState<ShiftRow | null>(null);
    const [lastShift, setLastShift] = useState<ShiftRow | null>(null);
    const [todaySummary, setTodaySummary] = useState<ShiftSummary | null>(null);
    const [weekSummary, setWeekSummary] = useState<ShiftSummary | null>(null);
    const [sendingReset, setSendingReset] = useState(false);
    const [pendingMemberAction, setPendingMemberAction] = useState<
        "reactivate" | "deactivate" | null
    >(null);
    const [memberActionBusy, setMemberActionBusy] = useState(false);


    const refreshData = useCallback(async (cid: string, uid: string) => {
        const [
            memberRes,
            openShiftRes,
            lastShiftRes,
            todayShiftSummary,
            weekShiftSummary,
        ] = await Promise.all([
            supabase
                .from("company_members")
                .select("full_name, email, role, active")
                .eq("company_id", cid)
                .eq("user_id", uid)
                .maybeSingle(),
            getOpenShiftForUser(cid, uid),
            getLastShiftForUser(cid, uid),
            getTodayShiftSummaryForUser(cid, uid),
            getWeekShiftSummaryForUser(cid, uid),
        ]);

        if (memberRes.error) throw memberRes.error;
        if (openShiftRes.error) throw openShiftRes.error;
        if (lastShiftRes.error) throw lastShiftRes.error;

        const profileRow = (memberRes.data as MemberProfileRow | null) ?? null;
        let fallbackEmail: string | null = null;

        if (!profileRow?.email) {
            const { data: profileEmailRow, error: profileEmailErr } = await supabase
                .from("profiles")
                .select("email")
                .eq("company_id", cid)
                .eq("user_id", uid)
                .maybeSingle();

            if (profileEmailErr) {
                console.warn("Could not load fallback email from profiles:", profileEmailErr.message);
            } else {
                fallbackEmail = profileEmailRow?.email ?? null;
            }
        }

        setMemberProfile(profileRow);
        setFullNameInput(profileRow?.full_name ?? "");
        setRoleInput(
            (profileRow?.role ?? "tech") as "owner" | "admin" | "office_staff" | "tech" | "viewer"
        );

        setOpenShift((openShiftRes.data as ShiftRow | null) ?? null);
        setLastShift((lastShiftRes.data as ShiftRow | null) ?? null);
        setTodaySummary(todayShiftSummary);
        setWeekSummary(weekShiftSummary);

        const resolvedEmail =
            profileRow?.email ||
            fallbackEmail ||
            "—";

        setMemberEmail(resolvedEmail);
    }, []);

    const saveBasicInfo = useCallback(async () => {
        if (!companyId || !memberId) return;

        setSavingBasicInfo(true);
        setErrorMsg("");
        setSuccessMsg("");

        try {
            const nextFullName = fullNameInput.trim();

            const { data, error } = await supabase
                .from("company_members")
                .update({
                    full_name: nextFullName || null,
                    role: roleInput,
                })
                .eq("company_id", companyId)
                .eq("user_id", memberId)
                .select("user_id, company_id, full_name, role");

            if (error) throw error;

            if (!data || data.length === 0) {
                throw new Error("Member update did not affect any row.");
            }

            await refreshData(companyId, memberId);
            setIsEditingBasicInfo(false);
            setSuccessMsg("Member updated successfully.");
        } catch (e: any) {
            setErrorMsg(e?.message ?? "Could not update member.");
        } finally {
            setSavingBasicInfo(false);
        }
    }, [companyId, memberId, fullNameInput, roleInput, refreshData]);

    const sendResetPassword = useCallback(async () => {
        if (!memberEmail || memberEmail === "—") {
            setErrorMsg("No email available for this member.");
            return;
        }

        try {
            setSendingReset(true);

            const { error } = await supabase.auth.resetPasswordForEmail(
                memberEmail,
                {
                    redirectTo:
                        process.env.NEXT_PUBLIC_SITE_URL ||
                        "http://localhost:3000",
                }
            );

            if (error) throw error;

            setSuccessMsg("Password reset email sent.");
        } catch (err: any) {
            setErrorMsg(err.message || "Failed to send reset email.");
        } finally {
            setSendingReset(false);
        }
    }, [memberEmail]);

    const reactivateMember = useCallback(async () => {
        if (!companyId || !memberId) return false;

        setErrorMsg("");
        setSuccessMsg("");

        try {
            const { data, error } = await supabase
                .from("company_members")
                .update({ active: true })
                .eq("company_id", companyId)
                .eq("user_id", memberId)
                .select("user_id, active");

            if (error) throw error;

            if (!data || data.length === 0) {
                throw new Error("Member reactivation did not affect any row.");
            }

            await refreshData(companyId, memberId);
            setSuccessMsg("Member reactivated successfully.");
            return true;
        } catch (e: any) {
            setErrorMsg(e?.message ?? "Could not reactivate member.");
            return false;
        }
    }, [companyId, memberId, refreshData]);

    const deactivateMember = useCallback(async () => {
        if (!companyId || !memberId) return false;

        setErrorMsg("");
        setSuccessMsg("");

        try {
            const { data: openShift, error: openShiftError } = await supabase
                .from("shifts")
                .select("shift_id")
                .eq("company_id", companyId)
                .eq("user_id", memberId)
                .is("check_out_at", null)
                .maybeSingle();

            if (openShiftError) throw openShiftError;

            if (openShift) {
                setErrorMsg(
                    "Cannot deactivate a member with an open shift. Ask them to check out first."
                );
                return false;
            }

            const { error } = await supabase
                .from("company_members")
                .update({ active: false })
                .eq("company_id", companyId)
                .eq("user_id", memberId);

            if (error) throw error;

            setSuccessMsg("Member deactivated successfully.");
            router.push("/settings/team");
            return true;
        } catch (e: any) {
            setErrorMsg(e?.message ?? "Could not deactivate member.");
            return false;
        }
    }, [companyId, memberId, router]);

    useEffect(() => {
        if (authLoading || isLoadingCompany) return;

        if (!user || !companyId || !memberId) {
            setLoading(false);
            return;
        }

        if (myRole !== "owner" && myRole !== "admin") {
            setErrorMsg("You do not have access to this page.");
            setLoading(false);
            return;
        }

        let cancelled = false;

        (async () => {
            setLoading(true);
            setErrorMsg("");

            try {
                await refreshData(companyId, memberId);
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
        isLoadingCompany,
        user,
        companyId,
        memberId,
        myRole,
        refreshData,
    ]);

    const workedTodayLabel = useMemo(() => {
        return formatDurationHHMMSS(todaySummary?.totalSeconds ?? 0);
    }, [todaySummary]);

    const workedWeekLabel = useMemo(() => {
        return formatDurationHHMMSS(weekSummary?.totalSeconds ?? 0);
    }, [weekSummary]);

    const lastCheckOutLabel = useMemo(() => {
        if (openShift && !openShift.check_out_at) return "Open shift";

        const value = todaySummary?.lastCheckOut ?? lastShift?.check_out_at ?? null;
        return formatDateTime(value);
    }, [openShift, todaySummary, lastShift]);

    const displayName = memberProfile?.full_name?.trim() || "Team member";


    return (
        <div style={{ padding: 24, maxWidth: 980 }}>
            <MemberHeader
                displayName={displayName}
                companyName={companyName}
            />

            {errorMsg ? (
                <div
                    style={{
                        marginBottom: 16,
                        padding: 12,
                        border: "1px solid #fecaca",
                        background: "#fff5f5",
                        borderRadius: 10,
                        color: "#991b1b",
                        fontSize: 13,
                    }}
                >
                    <b>Error:</b> {errorMsg}
                </div>
            ) : null}

            {successMsg ? (
                <div
                    style={{
                        marginBottom: 16,
                        padding: 12,
                        border: "1px solid #bbf7d0",
                        background: "#f0fdf4",
                        borderRadius: 10,
                        color: "#166534",
                        fontSize: 13,
                    }}
                >
                    {successMsg}
                </div>
            ) : null}

            <div style={{ display: "grid", gap: 18 }}>
                <MemberBasicInfoCard
                    loading={loading}
                    isEditingBasicInfo={isEditingBasicInfo}
                    memberProfile={memberProfile}
                    displayName={displayName}
                    memberEmail={memberEmail}
                    companyName={companyName}
                    fullNameInput={fullNameInput}
                    roleInput={roleInput}
                    savingBasicInfo={savingBasicInfo}
                    isActive={memberProfile?.active ?? true}
                    onDeactivateMember={() =>
                        setPendingMemberAction("deactivate")
                    }
                    onReactivateMember={() =>
                        setPendingMemberAction("reactivate")
                    }
                    onStartEdit={() => {
                        setSuccessMsg("");
                        setIsEditingBasicInfo(true);
                        setFullNameInput(memberProfile?.full_name ?? "");
                        setRoleInput((memberProfile?.role ?? "tech") as "owner" | "admin" | "office_staff" | "tech" | "viewer");
                    }}
                    onFullNameChange={setFullNameInput}
                    onRoleChange={setRoleInput}
                    onSaveBasicInfo={saveBasicInfo}
                    onCancelEdit={() => {
                        setIsEditingBasicInfo(false);
                        setFullNameInput(memberProfile?.full_name ?? "");
                        setRoleInput((memberProfile?.role ?? "tech") as "owner" | "admin" | "office_staff" | "tech" | "viewer");
                        setSuccessMsg("");
                    }}
                    onSendResetPassword={sendResetPassword}
                    sendingReset={sendingReset}
                />

                <MemberWorkSummaryCard
                    loading={loading}
                    hasOpenShift={Boolean(openShift)}
                    workedTodayLabel={workedTodayLabel}
                    workedWeekLabel={workedWeekLabel}
                />

                <MemberAttendanceCard
                    loading={loading}
                    lastCheckInLabel={formatDateTime(
                        todaySummary?.lastCheckIn ??
                        lastShift?.check_in_at ??
                        null
                    )}
                    lastCheckOutLabel={lastCheckOutLabel}
                    shiftsTodayCount={todaySummary?.shiftCount ?? 0}
                    shiftsWeekCount={weekSummary?.shiftCount ?? 0}
                />
            </div>

            <ConfirmDialog
                open={pendingMemberAction !== null}
                title={
                    pendingMemberAction === "deactivate"
                        ? "Deactivate Member?"
                        : "Reactivate Member?"
                }
                message={
                    pendingMemberAction === "deactivate"
                        ? "They will lose access to this company and disappear from active team views. Historical records will be kept."
                        : "They will regain access to this company using their existing account and role."
                }
                confirmLabel={
                    pendingMemberAction === "deactivate"
                        ? "Deactivate Member"
                        : "Reactivate Member"
                }
                variant={
                    pendingMemberAction === "deactivate"
                        ? "danger"
                        : "default"
                }
                showIrreversibleWarning={false}
                busy={memberActionBusy}
                onCancel={() => {
                    if (memberActionBusy) return;
                    setPendingMemberAction(null);
                }}
                onConfirm={async () => {
                    if (!pendingMemberAction || memberActionBusy) return;

                    setMemberActionBusy(true);

                    try {
                        const succeeded =
                            pendingMemberAction === "deactivate"
                                ? await deactivateMember()
                                : await reactivateMember();

                        if (succeeded) {
                            setPendingMemberAction(null);
                        }
                    } finally {
                        setMemberActionBusy(false);
                    }
                }}
            />
        </div>
    );
}


