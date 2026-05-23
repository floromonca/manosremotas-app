"use client";

import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";

type MemberHeaderProps = {
    displayName: string;
    companyName: string | null;
};

export default function MemberHeader({
    displayName,
    companyName,
}: MemberHeaderProps) {
    const router = useRouter();

    return (
        <>
            <button
                onClick={() => router.push("/settings/team")}
                style={backButtonStyle}
            >
                ← Back to Team
            </button>

            <div style={containerStyle}>
                <div style={breadcrumbStyle}>Settings / Team</div>

                <h1 style={titleStyle}>{displayName}</h1>

                <div style={descriptionStyle}>
                    Administrative view of this team member in{" "}
                    {companyName || "your company"}.
                </div>
            </div>
        </>
    );
}

const backButtonStyle: CSSProperties = {
    marginBottom: 18,
    minHeight: 40,
    padding: "9px 14px",
    borderRadius: 10,
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 700,
    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.06)",
};

const containerStyle: CSSProperties = {
    marginBottom: 22,
};

const breadcrumbStyle: CSSProperties = {
    fontSize: 13,
    color: "#6b7280",
    marginBottom: 6,
};

const titleStyle: CSSProperties = {
    fontSize: 32,
    fontWeight: 800,
    margin: "0 0 8px 0",
    letterSpacing: "-0.02em",
    color: "#0f172a",
    lineHeight: 1.12,
};

const descriptionStyle: CSSProperties = {
    color: "#475569",
    fontSize: 15,
    lineHeight: 1.5,
};