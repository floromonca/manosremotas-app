import { MR_THEME } from "../../../../lib/theme";
import type { LocationType } from "@/components/customers/LocationCreateForm";

type Location = {
    location_id: string;
    location_type: LocationType;
    label: string | null;
    address: string | null;
    created_at: string | null;
};

type CustomerLocationsCardProps = {
    locations: Location[];
    onAddLocation: () => void;
    onEditLocation: (location: Location) => void;
    onDeleteLocation: (location: Location) => void;
};

export default function CustomerLocationsCard({
    locations,
    onAddLocation,
    onEditLocation,
    onDeleteLocation,
}: CustomerLocationsCardProps) {
    return (
        <div
            style={{
                border: `1px solid ${MR_THEME.colors.border}`,
                padding: 16,
                borderRadius: MR_THEME.radius.card,
                background: MR_THEME.colors.cardBg,
                boxShadow: MR_THEME.shadows.card,
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "end",
                    gap: 12,
                    flexWrap: "wrap",
                    marginBottom: 14,
                }}
            >
                <div>
                    <div
                        style={{
                            fontSize: 12,
                            textTransform: "uppercase",
                            letterSpacing: 1,
                            color: MR_THEME.colors.textMuted,
                            fontWeight: 800,
                            marginBottom: 6,
                        }}
                    >
                        Customer Locations
                    </div>

                    <div
                        style={{
                            fontWeight: 900,
                            fontSize: 20,
                            color: MR_THEME.colors.textPrimary,
                        }}
                    >
                        Locations
                    </div>
                </div>

                <button
                    type="button"
                    onClick={onAddLocation}
                    style={{
                        height: 42,
                        padding: "0 14px",
                        borderRadius: MR_THEME.radius.control,
                        border: `1px solid ${MR_THEME.colors.primary}`,
                        background: MR_THEME.colors.primary,
                        color: "#ffffff",
                        cursor: "pointer",
                        fontWeight: 800,
                        boxShadow: MR_THEME.shadows.cardSoft,
                    }}
                >
                    + Add Location
                </button>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
                {locations.map((location) => (
                    <div
                        key={location.location_id}
                        style={{
                            border: `1px solid ${MR_THEME.colors.border}`,
                            padding: 12,
                            borderRadius: MR_THEME.radius.control,
                            background: MR_THEME.colors.cardBgSoft,
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 12,
                                flexWrap: "wrap",
                                marginBottom: 8,
                            }}
                        >
                            <div
                                style={{
                                    minWidth: 0,
                                    flex: 1,
                                }}
                            >
                                <div
                                    style={{
                                        fontWeight: 900,
                                        fontSize: 15,
                                        color: MR_THEME.colors.textPrimary,
                                        marginBottom: 6,
                                    }}
                                >
                                    {location.label || "Location"}
                                </div>

                                <div
                                    style={{
                                        color: MR_THEME.colors.textSecondary,
                                        lineHeight: 1.5,
                                        wordBreak: "break-word",
                                    }}
                                >
                                    {location.address || "—"}
                                </div>
                            </div>

                            <div
                                style={{
                                    display: "flex",
                                    gap: 8,
                                    flexWrap: "wrap",
                                }}
                            >
                                <button
                                    type="button"
                                    onClick={() => onEditLocation(location)}
                                    style={{
                                        minHeight: 34,
                                        padding: "0 10px",
                                        borderRadius: MR_THEME.radius.control,
                                        border: `1px solid ${MR_THEME.colors.borderStrong}`,
                                        background: MR_THEME.colors.cardBg,
                                        color: MR_THEME.colors.textPrimary,
                                        cursor: "pointer",
                                        fontWeight: 800,
                                        fontSize: 13,
                                    }}
                                >
                                    Edit
                                </button>

                                <button
                                    type="button"
                                    onClick={() => onDeleteLocation(location)}
                                    style={{
                                        minHeight: 34,
                                        padding: "0 10px",
                                        borderRadius: MR_THEME.radius.control,
                                        border: "1px solid #fecaca",
                                        background: "#fff5f5",
                                        color: "#b91c1c",
                                        cursor: "pointer",
                                        fontWeight: 800,
                                        fontSize: 13,
                                    }}
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    </div>
                ))}

                {locations.length === 0 ? (
                    <div
                        style={{
                            padding: 16,
                            borderRadius: MR_THEME.radius.control,
                            border: `1px dashed ${MR_THEME.colors.borderStrong}`,
                            background: MR_THEME.colors.cardBgSoft,
                            color: MR_THEME.colors.textSecondary,
                        }}
                    >
                        No locations yet.
                    </div>
                ) : null}
            </div>
        </div>
    );
}