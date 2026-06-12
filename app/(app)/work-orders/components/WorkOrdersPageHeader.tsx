import Link from "next/link";

type WorkOrdersPageHeaderProps = {
    isTechView: boolean;
    companyName: string | null;
    compactDesktop?: boolean;
};

export default function WorkOrdersPageHeader({
    isTechView,
    companyName,
    compactDesktop = false,
}: WorkOrdersPageHeaderProps) {
    return (
        <div
            style={{
                display: "flex",
                flexDirection: compactDesktop ? "column" : "row",
                alignItems: compactDesktop ? "stretch" : "flex-start",
                justifyContent: "space-between",
                gap: compactDesktop ? 10 : 14,
            }}
        >
            <div style={{ minWidth: 0 }}>
                <div
                    style={{
                        fontSize: 12,
                        textTransform: "uppercase",
                        letterSpacing: 1.2,
                        color: "#64748b",
                        fontWeight: 900,
                        marginBottom: compactDesktop ? 4 : 8,
                    }}
                >
                    {isTechView ? "My Day" : "Operations"}
                </div>

                <h1
                    style={{
                        margin: 0,
                        fontSize: compactDesktop ? 24 : 30,
                        lineHeight: 1.08,
                        fontWeight: 900,
                        letterSpacing: "-0.04em",
                        color: "#0f172a",
                    }}
                >
                    {isTechView ? "My Work Orders" : "Work Orders"}
                </h1>

                <div
                    style={{
                        marginTop: compactDesktop ? 5 : 8,
                        fontSize: compactDesktop ? 13 : 14,
                        color: "#64748b",
                        lineHeight: 1.45,
                    }}
                >
                    {isTechView
                        ? "Your assigned and active work for today."
                        : `${companyName ?? "Company"} · Field service operations overview`}
                </div>
            </div>

            {!isTechView ? (
                <Link
                    href="/work-orders/partner-assigned"
                    style={{
                        alignSelf: compactDesktop ? "flex-start" : "center",
                        border: "1px solid #dbe3ef",
                        background: "#ffffff",
                        color: "#2563eb",
                        borderRadius: 12,
                        padding: compactDesktop ? "8px 11px" : "10px 13px",
                        fontSize: compactDesktop ? 12 : 13,
                        fontWeight: 900,
                        textDecoration: "none",
                        whiteSpace: "nowrap",
                        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                    }}
                >
                    Partner assigned work
                </Link>
            ) : null}
        </div>
    );
}
