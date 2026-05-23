import type { ReactNode } from "react";

type SidebarIconProps = {
    size?: number;
};

function IconBase({
    size = 18,
    children,
}: SidebarIconProps & {
    children: ReactNode;
}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            focusable="false"
            style={{
                flex: "0 0 auto",
                display: "block",
            }}
        >
            {children}
        </svg>
    );
}

export function ControlCenterIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5v-4Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M13 5.5A1.5 1.5 0 0 1 14.5 4h4A1.5 1.5 0 0 1 20 5.5v4A1.5 1.5 0 0 1 18.5 11h-4A1.5 1.5 0 0 1 13 9.5v-4Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M4 14.5A1.5 1.5 0 0 1 5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-4Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M13 14.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4Z" stroke="currentColor" strokeWidth="1.9" />
        </IconBase>
    );
}

export function MyDayIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path d="M7 4v3M17 4v3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <rect x="4" y="6" width="16" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8 12.5l2.3 2.3L16 9.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </IconBase>
    );
}

export function WorkOrdersIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <rect x="6" y="4" width="12" height="16" rx="2" stroke="currentColor" strokeWidth="1.9" />
            <path d="M9 8h6M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </IconBase>
    );
}

export function PayrollIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <rect x="4" y="6" width="16" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8 10h5M8 14h8M17 10h.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </IconBase>
    );
}

export function ProfileIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <circle cx="12" cy="8" r="3" stroke="currentColor" strokeWidth="1.9" />
            <path d="M5.5 20a6.5 6.5 0 0 1 13 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </IconBase>
    );
}

export function CustomersIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path d="M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M15.5 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M3.8 19a4.8 4.8 0 0 1 9.4 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <path d="M13.6 16.2A4.2 4.2 0 0 1 20.2 19" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </IconBase>
    );
}

export function InvoicesIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path d="M7 3.8h7l3 3V20a1.2 1.2 0 0 1-1.2 1.2H7A1.2 1.2 0 0 1 5.8 20V5A1.2 1.2 0 0 1 7 3.8Z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M14 4v4h4" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
            <path d="M9 12h5M9 16h6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </IconBase>
    );
}

export function SettingsIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" stroke="currentColor" strokeWidth="1.9" />
            <path d="M19.4 13.4a7.8 7.8 0 0 0 0-2.8l2-1.5-2-3.4-2.4 1a7.6 7.6 0 0 0-2.4-1.4L14.3 2h-4.6l-.4 3.3a7.6 7.6 0 0 0-2.4 1.4l-2.4-1-2 3.4 2 1.5a7.8 7.8 0 0 0 0 2.8l-2 1.5 2 3.4 2.4-1a7.6 7.6 0 0 0 2.4 1.4l.4 3.3h4.6l.4-3.3a7.6 7.6 0 0 0 2.4-1.4l2.4 1 2-3.4-2.1-1.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </IconBase>
    );
} export function HelpCenterIcon(props: SidebarIconProps) {
    return (
        <IconBase {...props}>
            <path
                d="M5.5 4.5h10.8A2.2 2.2 0 0 1 18.5 6.7v12.8H7.2A2.7 2.7 0 0 1 4.5 16.8V5.5a1 1 0 0 1 1-1Z"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinejoin="round"
            />
            <path
                d="M7.2 19.5A2.7 2.7 0 0 1 4.5 16.8c0-1.5 1.2-2.7 2.7-2.7h11.3"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <path
                d="M8.2 8.2h6.2M8.2 11.2h4.8"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
            />
        </IconBase>
    );
}