"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../../../lib/supabaseClient";
import { useActiveCompany } from "../../../../hooks/useActiveCompany";
import { useAuthState } from "../../../../hooks/useAuthState";
import { MR_THEME } from "@/lib/theme";
import {
    getOpenShiftForUser,
    getTodayShiftSummaryForUser,
    getWeekShiftSummaryForUser,
    formatDurationHHMMSS,
} from "../../../../lib/supabase/shifts";
import { useRouter } from "next/navigation";


type MemberRow = {
    company_id: string;
    user_id: string;
    role: string;
    full_name?: string | null;
    created_at?: string;
    active: boolean;
};

type InviteRow = {
    invite_id: string;
    company_id: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
    accepted_at: string | null;
};

const PLATFORM_SUPER_ADMIN_USER_IDS = new Set([
    "6094ede9-f4a6-4e85-a1c2-886c9d89aff6",
]);

function getMemberDisplayName(member: MemberRow) {
    const fullName = member.full_name;

    if (typeof fullName === "string" && fullName.trim()) {
        return fullName.trim();
    }

    return "Pending profile setup";
}


export default function TeamPage() {
    const { user, authLoading } = useAuthState();
    const { companyId, companyName, myRole, isLoadingCompany } = useActiveCompany();
    const router = useRouter();

    const [members, setMembers] = useState<MemberRow[]>([]);
    const [memberStats, setMemberStats] = useState<
        Array<{
            user_id: string;
            shift_status: "on_shift" | "off_shift";
            worked_today_label: string;
            worked_week_label: string;
        }>
    >([]);
    const [invites, setInvites] = useState<InviteRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [showAllMembers, setShowAllMembers] = useState(false);
    const [memberStatusFilter, setMemberStatusFilter] = useState<
        "active" | "inactive"
    >("active");

    const [inviteEmail, setInviteEmail] = useState("");
    const [inviteRole, setInviteRole] = useState("tech");
    const [err, setErr] = useState<string | null>(null);
    const [ok, setOk] = useState<string | null>(null);
    const [memberSearch, setMemberSearch] = useState("");
    const [inviteModalOpen, setInviteModalOpen] = useState(false);
    const [cameFromControlCenter, setCameFromControlCenter] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        setCameFromControlCenter(
            new URLSearchParams(window.location.search).get("from") === "control-center"
        );
    }, []);


    const refresh = useCallback(async () => {
        if (!companyId) return;

        setLoading(true);
        setErr(null);
        setOk(null);

        try {
            const { data: memRows, error: memErr } = await supabase
                .from("company_members")
                .select("company_id, user_id, role, full_name, created_at, active")
                .eq("company_id", companyId)
                .order("created_at", { ascending: true });

            if (memErr) throw memErr;

            const membersOnly = (memRows ?? []) as MemberRow[];

            // Platform superadmins can enter companies without being visible
            // as customer team members or consuming company roster counts.
            const customerTeamMembers = membersOnly.filter(
                (member) =>
                    !PLATFORM_SUPER_ADMIN_USER_IDS.has(member.user_id)
            );

            setMembers(customerTeamMembers);

            const activeCustomerTeamMembers = customerTeamMembers.filter(
                (member) => member.active
            );

            const stats = await Promise.all(
                activeCustomerTeamMembers.map(async (member) => {
                    try {
                        const [openShiftRes, todaySummary, weekSummary] = await Promise.all([
                            getOpenShiftForUser(companyId, member.user_id),
                            getTodayShiftSummaryForUser(companyId, member.user_id),
                            getWeekShiftSummaryForUser(companyId, member.user_id),
                        ]);

                        return {
                            user_id: member.user_id,
                            shift_status: openShiftRes.data ? "on_shift" as const : "off_shift" as const,
                            worked_today_label: formatDurationHHMMSS(todaySummary.totalSeconds),
                            worked_week_label: formatDurationHHMMSS(weekSummary.totalSeconds),
                        };
                    } catch {
                        return {
                            user_id: member.user_id,
                            shift_status: "off_shift" as const,
                            worked_today_label: "00:00:00",
                            worked_week_label: "00:00:00",
                        };
                    }
                })
            );

            setMemberStats(stats);

            const { data: inv, error: invErr } = await supabase
                .from("company_invites")
                .select("invite_id, company_id, email, role, status, created_at, accepted_at")
                .eq("company_id", companyId)
                .order("created_at", { ascending: false });

            if (invErr) throw invErr;

            setInvites((inv ?? []) as InviteRow[]);
        } catch (e: any) {
            setErr(e?.message ?? "Error loading team data.");
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => {
        if (authLoading) return;
        if (!user) return;
        if (isLoadingCompany) return;

        if (myRole !== "owner" && myRole !== "admin") {
            router.replace("/work-orders");
            return;
        }

        if (!companyId) return;
        refresh();
    }, [authLoading, user, isLoadingCompany, companyId, myRole, refresh, router]);

    const pendingInvites = useMemo(
        () => invites.filter((i) => i.status === "pending"),
        [invites]
    );

    const teamOverview = useMemo(() => {
        const activeMembers = members.filter((member) => member.active).length;
        const inactiveMembers = members.filter((member) => !member.active).length;
        const onShiftNow = memberStats.filter(
            (m) => m.shift_status === "on_shift"
        ).length;
        const offShiftNow = Math.max(0, activeMembers - onShiftNow);
        const pendingInviteCount = pendingInvites.length;

        return {
            activeMembers,
            inactiveMembers,
            onShiftNow,
            offShiftNow,
            pendingInviteCount,
        };
    }, [members, memberStats, pendingInvites]);

    const normalizedMemberSearch = memberSearch.trim().toLowerCase();

    const statusMembers = members.filter((member) =>
        memberStatusFilter === "active" ? member.active : !member.active
    );

    const filteredMembers = statusMembers.filter((m) =>
        getMemberDisplayName(m).toLowerCase().includes(normalizedMemberSearch)
    );

    const INITIAL_MEMBER_ROWS = 8;

    const visibleMembers = showAllMembers
        ? filteredMembers
        : filteredMembers.slice(0, INITIAL_MEMBER_ROWS);

    const hasMoreThanInitialMembers = filteredMembers.length > INITIAL_MEMBER_ROWS;


    const createInvite = useCallback(async () => {
        if (!companyId) return;

        setErr(null);
        setOk(null);

        const email = inviteEmail.trim().toLowerCase();

        if (!email || !email.includes("@")) {
            setErr("Please enter a valid email address.");
            return;
        }

        try {
            const res = await fetch("/api/team/invite", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    companyId,
                    email,
                    role: inviteRole,
                }),
            });

            const payload = await res.json().catch(() => null);

            if (!res.ok || !payload?.ok) {
                throw new Error(
                    payload?.error ?? "Could not create and send invite."
                );
            }

            setInviteEmail("");
            setInviteRole("tech");
            setInviteModalOpen(false);

            await refresh();

            setOk("Invite created and email sent successfully.");
        } catch (e: any) {
            setErr(e?.message ?? "Could not create and send invite.");
        }
    }, [companyId, inviteEmail, inviteRole, refresh]);
    if (authLoading) {
        return (
            <PageShell>
                <SimpleStateCard title="Team" message="Loading session..." />
            </PageShell>
        );
    }

    if (!user) {
        return (
            <PageShell>
                <SimpleStateCard title="Team" message="You must sign in to access this section." />
            </PageShell>
        );
    }

    if (myRole !== "owner" && myRole !== "admin") {
        return (
            <PageShell>
                <SimpleStateCard title="Team" message="You do not have permission to access this section." />
            </PageShell>
        );
    }

    return (
        <PageShell>
            <div style={{ marginBottom: 22 }}>
                <div
                    style={{
                        fontSize: 12,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: MR_THEME.colors.textSecondary,
                        marginBottom: 10,
                    }}
                >
                    Settings / Team
                </div>

                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 16,
                        flexWrap: "wrap",
                        paddingBottom: 16,
                        borderBottom: `1px solid ${MR_THEME.colors.border}`,
                    }}
                >
                    <div>
                        <h1
                            style={{
                                fontSize: 40,
                                lineHeight: 1.05,
                                fontWeight: 800,
                                letterSpacing: "-0.03em",
                                color: MR_THEME.colors.textPrimary,
                                margin: 0,
                            }}
                        >
                            Team
                        </h1>

                        <div
                            style={{
                                marginTop: 10,
                                fontSize: 16,
                                color: MR_THEME.colors.textSecondary,
                                lineHeight: 1.6,
                                maxWidth: 760,
                            }}
                        >
                            Manage members, roles, attendance visibility, and pending invites for{" "}
                            {companyName?.trim() ? companyName : "your company"}.
                        </div>
                    </div>

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                        }}
                    >
                        {cameFromControlCenter ? (
                            <button
                                type="button"
                                onClick={() => router.push("/control-center")}
                                style={{
                                    height: 42,
                                    padding: "0 16px",
                                    borderRadius: MR_THEME.radius.control,
                                    border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                    background: MR_THEME.colors.cardBg,
                                    color: MR_THEME.colors.primary,
                                    cursor: "pointer",
                                    fontWeight: 800,
                                    fontSize: 14,
                                }}
                            >
                                ← Back to Control Center
                            </button>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => setInviteModalOpen(true)}
                            style={{
                                height: 42,
                                padding: "0 16px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.primary}`,
                                background: MR_THEME.colors.primary,
                                color: "#ffffff",
                                cursor: "pointer",
                                fontWeight: 800,
                                fontSize: 14,
                                boxShadow: MR_THEME.shadows.cardSoft,
                            }}
                        >
                            + Invite member
                        </button>

                        <button
                            type="button"
                            onClick={() => router.push("/payroll")}
                            style={{
                                height: 42,
                                padding: "0 16px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                cursor: "pointer",
                                fontWeight: 700,
                                fontSize: 14,
                            }}
                        >
                            Employee Payments
                        </button>

                        <button
                            type="button"
                            onClick={refresh}
                            style={{
                                height: 42,
                                padding: "0 16px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                cursor: "pointer",
                                fontWeight: 700,
                                fontSize: 14,
                            }}
                        >
                            {loading ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>
                </div>
            </div>

            {!companyId ? (
                <AlertBox tone="error">
                    <strong>No active company selected.</strong> Select a company before managing team
                    members.
                </AlertBox>
            ) : null}

            {err ? (
                <AlertBox tone="error">
                    <strong>Error:</strong> {err}
                </AlertBox>
            ) : null}

            {ok ? <AlertBox tone="success">{ok}</AlertBox> : null}

            <div style={{ display: "grid", gap: 20 }}>
                <SectionCard
                    title="Members"
                    description="Manage active and inactive company members while preserving historical records."
                    rightMeta={`${teamOverview.activeMembers} active · ${teamOverview.inactiveMembers} inactive`}
                >
                    <div
                        style={{
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap",
                            marginBottom: 14,
                        }}
                    >
                        <button
                            type="button"
                            onClick={() => {
                                setMemberStatusFilter("active");
                                setShowAllMembers(false);
                            }}
                            style={{
                                minHeight: 36,
                                padding: "0 14px",
                                borderRadius: 999,
                                border:
                                    memberStatusFilter === "active"
                                        ? `1px solid ${MR_THEME.colors.primary}`
                                        : `1px solid ${MR_THEME.colors.borderStrong}`,
                                background:
                                    memberStatusFilter === "active"
                                        ? MR_THEME.colors.primary
                                        : MR_THEME.colors.cardBg,
                                color:
                                    memberStatusFilter === "active"
                                        ? "#ffffff"
                                        : MR_THEME.colors.textPrimary,
                                cursor: "pointer",
                                fontWeight: 800,
                                fontSize: 13,
                            }}
                        >
                            Active ({teamOverview.activeMembers})
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setMemberStatusFilter("inactive");
                                setShowAllMembers(false);
                            }}
                            style={{
                                minHeight: 36,
                                padding: "0 14px",
                                borderRadius: 999,
                                border:
                                    memberStatusFilter === "inactive"
                                        ? `1px solid ${MR_THEME.colors.primary}`
                                        : `1px solid ${MR_THEME.colors.borderStrong}`,
                                background:
                                    memberStatusFilter === "inactive"
                                        ? MR_THEME.colors.primary
                                        : MR_THEME.colors.cardBg,
                                color:
                                    memberStatusFilter === "inactive"
                                        ? "#ffffff"
                                        : MR_THEME.colors.textPrimary,
                                cursor: "pointer",
                                fontWeight: 800,
                                fontSize: 13,
                            }}
                        >
                            Inactive ({teamOverview.inactiveMembers})
                        </button>
                    </div>

                    <div style={{ marginBottom: 12 }}>
                        <Field
                            label="Search members"
                            value={memberSearch}
                            onChange={setMemberSearch}
                            placeholder="Search by name"
                        />
                    </div>

                    <DataTable
                        columns={[
                            "Name",
                            "Role",
                            "Status",
                            "Shift",
                            "Worked today",
                            "Worked week",
                            "Action",
                        ]}
                        emptyMessage={
                            loading
                                ? "Loading members..."
                                : memberStatusFilter === "active"
                                    ? "No active members found."
                                    : "No inactive members found."
                        }
                        rows={visibleMembers.map((m) => {
                            const stats = memberStats.find(
                                (s) => s.user_id === m.user_id
                            );

                            return [
                                getMemberDisplayName(m),
                                <RoleBadge
                                    key={`${m.user_id}-role`}
                                    role={m.role}
                                />,
                                <span
                                    key={`${m.user_id}-status`}
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        minHeight: 26,
                                        padding: "0 9px",
                                        borderRadius: 999,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        background: m.active
                                            ? "#ecfdf5"
                                            : "#f3f4f6",
                                        color: m.active
                                            ? "#166534"
                                            : "#4b5563",
                                        border: m.active
                                            ? "1px solid #bbf7d0"
                                            : "1px solid #d1d5db",
                                    }}
                                >
                                    {m.active ? "Active" : "Inactive"}
                                </span>,
                                m.active
                                    ? stats?.shift_status === "on_shift"
                                        ? "On shift"
                                        : "Off shift"
                                    : "—",
                                m.active
                                    ? stats?.worked_today_label ?? "00:00:00"
                                    : "—",
                                m.active
                                    ? stats?.worked_week_label ?? "00:00:00"
                                    : "—",
                                <button
                                    key={`${m.user_id}-view`}
                                    onClick={() =>
                                        router.push(
                                            `/settings/team/${m.user_id}`
                                        )
                                    }
                                    style={{
                                        padding: "6px 10px",
                                        borderRadius: 8,
                                        border: "1px solid #d1d5db",
                                        background: "#fff",
                                        cursor: "pointer",
                                        fontWeight: 600,
                                    }}
                                >
                                    View
                                </button>,
                            ];
                        })}
                    />

                    {hasMoreThanInitialMembers && (
                        <div
                            style={{
                                marginTop: 12,
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                flexWrap: "wrap",
                            }}
                        >
                            <div
                                style={{
                                    fontSize: 13,
                                    color: "#6b7280",
                                }}
                            >
                                {showAllMembers
                                    ? `Showing all ${filteredMembers.length} members`
                                    : `Showing first ${visibleMembers.length} of ${filteredMembers.length} members`}
                            </div>

                            <button
                                onClick={() => setShowAllMembers((prev) => !prev)}
                                style={{
                                    padding: "8px 12px",
                                    borderRadius: 10,
                                    border: "1px solid #d1d5db",
                                    background: "#fff",
                                    cursor: "pointer",
                                    fontWeight: 600,
                                }}
                            >
                                {showAllMembers ? "Show fewer" : `Show all (${filteredMembers.length})`}
                            </button>
                        </div>
                    )}
                </SectionCard>

                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 16,
                    }}
                >
                    <StatCard label="Active members" value={teamOverview.activeMembers} />
                    <StatCard label="Inactive members" value={teamOverview.inactiveMembers} />
                    <StatCard label="On shift now" value={teamOverview.onShiftNow} />
                    <StatCard label="Off shift" value={teamOverview.offShiftNow} />
                    <StatCard label="Pending invites" value={teamOverview.pendingInviteCount} />
                </div>

                <SectionCard
                    title="Pending Invites"
                    description="Invitations that have been created but not yet accepted."
                    rightMeta={`${pendingInvites.length} pending`}
                >
                    <DataTable
                        columns={["Email", "Role", "Status", "Created"]}
                        emptyMessage={loading ? "Loading invites..." : "No pending invites."}
                        rows={pendingInvites.map((invite) => [
                            invite.email,
                            <RoleBadge key={`${invite.invite_id}-role`} role={invite.role} />,
                            invite.status,
                            invite.created_at ? formatDateTime(invite.created_at) : "—",
                        ])}
                    />
                </SectionCard>
            </div>
            {inviteModalOpen ? (
                <InviteMemberModal
                    inviteEmail={inviteEmail}
                    inviteRole={inviteRole}
                    setInviteEmail={setInviteEmail}
                    setInviteRole={setInviteRole}
                    onClose={() => setInviteModalOpen(false)}
                    onInvite={createInvite}
                />
            ) : null}
        </PageShell>
    );
}
function InviteMemberModal({
    inviteEmail,
    inviteRole,
    setInviteEmail,
    setInviteRole,
    onClose,
    onInvite,
}: {
    inviteEmail: string;
    inviteRole: string;
    setInviteEmail: (value: string) => void;
    setInviteRole: (value: string) => void;
    onClose: () => void;
    onInvite: () => void;
}) {
    return (
        <div
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 80,
                background: "rgba(15, 23, 42, 0.42)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 18,
            }}
        >
            <div
                style={{
                    width: "100%",
                    maxWidth: 520,
                    borderRadius: MR_THEME.radius.card,
                    background: MR_THEME.colors.cardBg,
                    border: `1px solid ${MR_THEME.colors.border}`,
                    boxShadow: MR_THEME.shadows.card,
                    padding: 22,
                }}
            >
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 14,
                        marginBottom: 18,
                    }}
                >
                    <div>
                        <div
                            style={{
                                fontSize: 22,
                                fontWeight: 800,
                                color: MR_THEME.colors.textPrimary,
                                letterSpacing: "-0.02em",
                                marginBottom: 6,
                            }}
                        >
                            Invite member
                        </div>

                        <div
                            style={{
                                fontSize: 14,
                                color: MR_THEME.colors.textSecondary,
                                lineHeight: 1.55,
                            }}
                        >
                            Create a pending invite for a technician, office staff member, or administrator.
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        style={{
                            width: 34,
                            height: 34,
                            borderRadius: 999,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                            cursor: "pointer",
                            fontWeight: 800,
                            fontSize: 16,
                        }}
                        aria-label="Close invite modal"
                    >
                        ×
                    </button>
                </div>

                <div style={{ display: "grid", gap: 14 }}>
                    <Field
                        label="Email"
                        value={inviteEmail}
                        onChange={setInviteEmail}
                        placeholder="email@domain.com"
                    />

                    <SelectField
                        label="Role"
                        value={inviteRole}
                        onChange={setInviteRole}
                        options={[
                            { value: "tech", label: "Technician" },
                            { value: "office_staff", label: "Office staff" },
                            { value: "admin", label: "Administrator" },
                        ]}
                    />

                    <div
                        style={{
                            fontSize: 13,
                            color: MR_THEME.colors.textSecondary,
                            lineHeight: 1.5,
                            background: MR_THEME.colors.cardBgSoft,
                            border: `1px solid ${MR_THEME.colors.border}`,
                            borderRadius: MR_THEME.radius.control,
                            padding: 12,
                        }}
                    >
                        The invited member must register with the same email so the system can link
                        the account correctly.
                    </div>

                    <div
                        style={{
                            display: "flex",
                            justifyContent: "flex-end",
                            gap: 10,
                            flexWrap: "wrap",
                            marginTop: 4,
                        }}
                    >
                        <button
                            type="button"
                            onClick={onClose}
                            style={{
                                height: 42,
                                padding: "0 16px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                background: MR_THEME.colors.cardBg,
                                color: MR_THEME.colors.textPrimary,
                                cursor: "pointer",
                                fontWeight: 700,
                                fontSize: 14,
                            }}
                        >
                            Cancel
                        </button>

                        <button
                            type="button"
                            onClick={onInvite}
                            style={{
                                height: 42,
                                padding: "0 16px",
                                borderRadius: MR_THEME.radius.control,
                                border: `1px solid ${MR_THEME.colors.primary}`,
                                background: MR_THEME.colors.primary,
                                color: "#ffffff",
                                cursor: "pointer",
                                fontWeight: 800,
                                fontSize: 14,
                                boxShadow: MR_THEME.shadows.cardSoft,
                            }}
                        >
                            Create invite
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
function StatCard({
    label,
    value,
}: {
    label: string;
    value: string | number;
}) {
    return (
        <div
            style={{
                border: "1px solid #e5e7eb",
                borderRadius: 14,
                background: "#fff",
                padding: 16,
            }}
        >
            <div
                style={{
                    fontSize: 12,
                    color: "#6b7280",
                    fontWeight: 600,
                    marginBottom: 8,
                }}
            >
                {label}
            </div>
            <div
                style={{
                    fontSize: 28,
                    fontWeight: 800,
                    color: "#111827",
                    lineHeight: 1,
                }}
            >
                {value}
            </div>
        </div>
    );
}

function PageShell({ children }: { children: React.ReactNode }) {
    return (
        <div
            style={{
                width: "100%",
                maxWidth: 1040,
                padding: "6px 0 32px 0",
            }}
        >
            {children}
        </div>
    );
}

function SimpleStateCard({
    title,
    message,
}: {
    title: string;
    message: string;
}) {
    return (
        <div>
            <div
                style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#6b7280",
                    marginBottom: 10,
                }}
            >
                Settings / Team
            </div>

            <h1
                style={{
                    fontSize: 40,
                    lineHeight: 1.08,
                    fontWeight: 750,
                    letterSpacing: "-0.03em",
                    color: "#111827",
                    margin: 0,
                }}
            >
                {title}
            </h1>

            <div
                style={{
                    marginTop: 18,
                    border: "1px solid #e5e7eb",
                    borderRadius: 16,
                    background: "#ffffff",
                    padding: 20,
                    color: "#6b7280",
                }}
            >
                {message}
            </div>
        </div>
    );
}

function AlertBox({
    tone,
    children,
}: {
    tone: "error" | "success";
    children: React.ReactNode;
}) {
    const isError = tone === "error";

    return (
        <div
            style={{
                marginBottom: 18,
                padding: "12px 14px",
                border: isError ? "1px solid #fecaca" : "1px solid #bbf7d0",
                background: isError ? "#fff5f5" : "#f0fdf4",
                borderRadius: 12,
                color: isError ? "#991b1b" : "#166534",
                fontSize: 14,
            }}
        >
            {children}
        </div>
    );
}

function SectionCard({
    title,
    description,
    rightMeta,
    children,
}: {
    title: string;
    description?: string;
    rightMeta?: string;
    children: React.ReactNode;
}) {
    return (
        <section
            style={{
                border: "1px solid #e5e7eb",
                borderRadius: 16,
                background: "#ffffff",
                padding: 22,
                boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 16,
                    marginBottom: 18,
                    flexWrap: "wrap",
                }}
            >
                <div>
                    <div
                        style={{
                            fontSize: 22,
                            fontWeight: 700,
                            color: "#111827",
                            marginBottom: description ? 6 : 0,
                            letterSpacing: "-0.02em",
                        }}
                    >
                        {title}
                    </div>

                    {description ? (
                        <div
                            style={{
                                fontSize: 14,
                                color: "#6b7280",
                                lineHeight: 1.55,
                                maxWidth: 720,
                            }}
                        >
                            {description}
                        </div>
                    ) : null}
                </div>

                {rightMeta ? (
                    <div
                        style={{
                            fontSize: 13,
                            color: "#6b7280",
                            fontWeight: 600,
                        }}
                    >
                        {rightMeta}
                    </div>
                ) : null}
            </div>

            {children}
        </section>
    );
}

function Field({
    label,
    value,
    onChange,
    placeholder,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}) {
    return (
        <label style={{ display: "grid", gap: 8 }}>
            <span
                style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#374151",
                }}
            >
                {label}
            </span>

            <input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                style={{
                    height: 44,
                    borderRadius: 10,
                    border: "1px solid #d1d5db",
                    padding: "0 14px",
                    outline: "none",
                    background: "#ffffff",
                    fontSize: 14,
                    color: "#111827",
                    width: "100%",
                }}
            />
        </label>
    );
}

function SelectField({
    label,
    value,
    onChange,
    options,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: { value: string; label: string }[];
}) {
    return (
        <label style={{ display: "grid", gap: 8 }}>
            <span
                style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#374151",
                }}
            >
                {label}
            </span>

            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                style={{
                    height: 44,
                    borderRadius: 10,
                    border: "1px solid #d1d5db",
                    padding: "0 14px",
                    outline: "none",
                    background: "#ffffff",
                    fontSize: 14,
                    color: "#111827",
                    width: "100%",
                }}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </label>
    );
}

function DataTable({
    columns,
    rows,
    emptyMessage,
}: {
    columns: string[];
    rows: React.ReactNode[][];
    emptyMessage: string;
}) {
    return (
        <div
            style={{
                overflowX: "auto",
                border: "1px solid #e5e7eb",
                borderRadius: 14,
                background: "#ffffff",
            }}
        >
            <table
                style={{
                    width: "100%",
                    borderCollapse: "collapse",
                }}
            >
                <thead>
                    <tr style={{ textAlign: "left", background: "#f9fafb" }}>
                        {columns.map((column) => (
                            <th
                                key={column}
                                style={{
                                    padding: "14px 16px",
                                    borderBottom: "1px solid #e5e7eb",
                                    fontSize: 13,
                                    fontWeight: 700,
                                    color: "#374151",
                                }}
                            >
                                {column}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {rows.length === 0 ? (
                        <tr>
                            <td
                                colSpan={columns.length}
                                style={{
                                    padding: "18px 16px",
                                    color: "#6b7280",
                                    fontSize: 14,
                                }}
                            >
                                {emptyMessage}
                            </td>
                        </tr>
                    ) : (
                        rows.map((row, rowIndex) => (
                            <tr key={rowIndex}>
                                {row.map((cell, cellIndex) => (
                                    <td
                                        key={cellIndex}
                                        style={{
                                            padding: "14px 16px",
                                            borderBottom:
                                                rowIndex === rows.length - 1
                                                    ? "none"
                                                    : "1px solid #f1f5f9",
                                            color: "#111827",
                                            fontSize: 14,
                                            verticalAlign: "middle",
                                        }}
                                    >
                                        {cell}
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );
}

function RoleBadge({ role }: { role: string }) {
    const normalized = role?.toLowerCase?.() ?? role;

    const styles =
        normalized === "owner"
            ? {
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                color: "#1d4ed8",
            }
            : normalized === "admin"
                ? {
                    background: "#f5f3ff",
                    border: "1px solid #ddd6fe",
                    color: "#6d28d9",
                }
                : {
                    background: "#f9fafb",
                    border: "1px solid #e5e7eb",
                    color: "#374151",
                };

    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                textTransform: "lowercase",
                ...styles,
            }}
        >
            {role}
        </span>
    );
}

function StatusBadge({ status }: { status: string }) {
    const normalized = status?.toLowerCase?.() ?? status;

    const styles =
        normalized === "pending"
            ? {
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                color: "#c2410c",
            }
            : normalized === "accepted"
                ? {
                    background: "#ecfdf3",
                    border: "1px solid #bbf7d0",
                    color: "#166534",
                }
                : {
                    background: "#f9fafb",
                    border: "1px solid #e5e7eb",
                    color: "#374151",
                };

    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                textTransform: "lowercase",
                ...styles,
            }}
        >
            {status}
        </span>
    );
}

function formatDateTime(value: string) {
    try {
        return new Date(value).toLocaleString();
    } catch {
        return value;
    }
}
