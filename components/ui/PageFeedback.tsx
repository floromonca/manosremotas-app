"use client";

import type { CSSProperties } from "react";
import { MR_THEME } from "@/lib/theme";

type PageFeedbackProps = {
    type: "error" | "success";
    message?: string | null;
};

export default function PageFeedback({
    type,
    message,
}: PageFeedbackProps) {
    if (!message) return null;

    const isError = type === "error";

    return (
        <div
            role={isError ? "alert" : "status"}
            style={{
                ...styles.base,
                border: `1px solid ${
                    isError
                        ? MR_THEME.colors.danger
                        : MR_THEME.colors.success
                }`,
                background: isError ? "#fff1f2" : "#ecfdf5",
                color: isError
                    ? MR_THEME.colors.danger
                    : MR_THEME.colors.success,
            }}
        >
            {message}
        </div>
    );
}

const styles: Record<string, CSSProperties> = {
    base: {
        padding: "12px 14px",
        borderRadius: MR_THEME.radius.control,
        fontSize: 14,
        fontWeight: 750,
        lineHeight: 1.45,
        boxSizing: "border-box",
        width: "100%",
    },
};
