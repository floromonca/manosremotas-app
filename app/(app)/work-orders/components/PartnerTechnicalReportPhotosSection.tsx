"use client";

import React from "react";
import Image from "next/image";
import { MR_THEME } from "../../../../lib/theme";
import type {
  PartnerTechnicalReportPhoto,
  PartnerTechnicalReportPhotoCategory,
} from "../hooks/usePartnerTechnicalReportPhotos";

type Props = {
  photos: PartnerTechnicalReportPhoto[];
  activePhotoTab: PartnerTechnicalReportPhotoCategory;
  setActivePhotoTab: (tab: PartnerTechnicalReportPhotoCategory) => void;
  onUploadPhoto: (
    file: File | null,
    category: PartnerTechnicalReportPhotoCategory
  ) => void;
  onDeletePhoto: (photo: PartnerTechnicalReportPhoto) => void;
  onOpenPhoto: (photoId: string) => void;
  maxPhotosPerReport: number;
  disabled?: boolean;
  uploadingPhoto?: boolean;
  photoError?: string | null;
};

const PHOTO_TABS: PartnerTechnicalReportPhotoCategory[] = [
  "before",
  "during",
  "after",
  "issue",
  "material",
  "other",
];

function getCategoryPhotos(
  photos: PartnerTechnicalReportPhoto[],
  category: PartnerTechnicalReportPhotoCategory
) {
  return photos.filter((photo) => photo.category === category);
}

function formatCategory(category: PartnerTechnicalReportPhotoCategory) {
  switch (category) {
    case "before":
      return "Before";
    case "during":
      return "During";
    case "after":
      return "After";
    case "issue":
      return "Issue";
    case "material":
      return "Material";
    case "other":
      return "Other";
    default:
      return category;
  }
}

function AddPhotoButton({
  disabled,
  category,
  onUploadPhoto,
}: {
  disabled: boolean;
  category: PartnerTechnicalReportPhotoCategory;
  onUploadPhoto: (
    file: File | null,
    category: PartnerTechnicalReportPhotoCategory
  ) => void;
}) {
  const categoryLabel = formatCategory(category);

  const baseButtonStyle: React.CSSProperties = {
    padding: "14px 16px",
    minHeight: 52,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: MR_THEME.radius.control,
    border: disabled
      ? `1px solid ${MR_THEME.colors.border}`
      : `1px dashed ${MR_THEME.colors.primary}`,
    background: disabled ? MR_THEME.colors.cardBgSoft : MR_THEME.colors.primarySoft,
    color: disabled ? MR_THEME.colors.textMuted : MR_THEME.colors.primaryHover,
    fontWeight: 900,
    fontSize: 14,
    lineHeight: 1.25,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.75 : 1,
    width: "100%",
    boxSizing: "border-box",
    textAlign: "center",
    transition: "all 0.15s ease",
  };

  const applyHoverOn = (element: HTMLLabelElement) => {
    if (disabled) return;
    element.style.background = MR_THEME.colors.primary;
    element.style.color = "#ffffff";
    element.style.border = `1px solid ${MR_THEME.colors.primary}`;
  };

  const applyHoverOff = (element: HTMLLabelElement) => {
    if (disabled) return;
    element.style.background = MR_THEME.colors.primarySoft;
    element.style.color = MR_THEME.colors.primaryHover;
    element.style.border = `1px dashed ${MR_THEME.colors.primary}`;
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 10,
      }}
    >
      <label
        onMouseEnter={(event) => applyHoverOn(event.currentTarget)}
        onMouseLeave={(event) => applyHoverOff(event.currentTarget)}
        style={baseButtonStyle}
      >
        Take {categoryLabel} photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={disabled}
          style={{ display: "none" }}
          onChange={(event) => {
            onUploadPhoto(event.target.files?.[0] ?? null, category);
            event.currentTarget.value = "";
          }}
        />
      </label>

      <label
        onMouseEnter={(event) => applyHoverOn(event.currentTarget)}
        onMouseLeave={(event) => applyHoverOff(event.currentTarget)}
        style={baseButtonStyle}
      >
        Upload from gallery
        <input
          type="file"
          accept="image/*"
          disabled={disabled}
          style={{ display: "none" }}
          onChange={(event) => {
            onUploadPhoto(event.target.files?.[0] ?? null, category);
            event.currentTarget.value = "";
          }}
        />
      </label>
    </div>
  );
}

function PhotoGrid({
  photos,
  onDeletePhoto,
  onOpenPhoto,
}: {
  photos: PartnerTechnicalReportPhoto[];
  onDeletePhoto: (photo: PartnerTechnicalReportPhoto) => void;
  onOpenPhoto: (photoId: string) => void;
}) {
  if (photos.length === 0) return null;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
        gap: 10,
        marginTop: 12,
      }}
    >
      {photos.map((photo) => (
        <div
          key={photo.photo_id}
          style={{
            position: "relative",
            borderRadius: MR_THEME.radius.control,
            overflow: "hidden",
            boxShadow: MR_THEME.shadows.cardSoft,
            background: MR_THEME.colors.cardBg,
          }}
        >
          <button
            type="button"
            onClick={() => onOpenPhoto(photo.photo_id)}
            style={{
              position: "relative",
              width: "100%",
              height: 128,
              borderRadius: MR_THEME.radius.control,
              overflow: "hidden",
              border: `1px solid ${MR_THEME.colors.border}`,
              background: MR_THEME.colors.cardBgSoft,
              cursor: "pointer",
              padding: 0,
              display: "block",
            }}
          >
            <Image
              src={photo.file_url}
              alt="Technical report photo evidence"
              fill
              unoptimized
              style={{
                objectFit: "cover",
              }}
            />
          </button>

          <button
            type="button"
            aria-label="Delete photo"
            onClick={(event) => {
              event.stopPropagation();
              onDeletePhoto(photo);
            }}
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: 999,
              border: "none",
              background: "rgba(15, 23, 42, 0.75)",
              color: "#ffffff",
              fontSize: 16,
              fontWeight: 900,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
              boxShadow: "0 6px 14px rgba(15, 23, 42, 0.18)",
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export default function PartnerTechnicalReportPhotosSection({
  photos,
  activePhotoTab,
  setActivePhotoTab,
  onUploadPhoto,
  onDeletePhoto,
  onOpenPhoto,
  maxPhotosPerReport,
  disabled = false,
  uploadingPhoto = false,
  photoError = null,
}: Props) {
  const totalPhotos = photos.length;
  const limitReached = totalPhotos >= maxPhotosPerReport;
  const activePhotos = getCategoryPhotos(photos, activePhotoTab);
  const activeLabel = formatCategory(activePhotoTab);

  const beforeCount = getCategoryPhotos(photos, "before").length;
  const afterCount = getCategoryPhotos(photos, "after").length;
  const missingBeforeOrAfter = beforeCount === 0 || afterCount === 0;

  const tabCounts = PHOTO_TABS.reduce(
    (acc, tab) => ({
      ...acc,
      [tab]: getCategoryPhotos(photos, tab).length,
    }),
    {} as Record<PartnerTechnicalReportPhotoCategory, number>
  );

  const uploadDisabled = disabled || uploadingPhoto || limitReached;

  return (
    <section
      style={{
        marginTop: 16,
        padding: 14,
        borderRadius: MR_THEME.radius.control,
        border: `1px solid ${MR_THEME.colors.border}`,
        background: MR_THEME.colors.cardBgSoft,
      }}
    >
      <div style={{ display: "grid", gap: 14 }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: MR_THEME.colors.textMuted,
                fontWeight: 900,
                marginBottom: 4,
              }}
            >
              Report photo evidence
            </div>

            <div
              style={{
                fontSize: 13,
                color: MR_THEME.colors.textSecondary,
                lineHeight: 1.45,
              }}
            >
              Add photos directly to this technical report.
            </div>
          </div>

          <div
            style={{
              flexShrink: 0,
              fontSize: 12,
              fontWeight: 900,
              color: limitReached ? MR_THEME.colors.danger : MR_THEME.colors.textSecondary,
              background: limitReached ? "#fee2e2" : MR_THEME.colors.cardBg,
              border: limitReached
                ? "1px solid #fecaca"
                : `1px solid ${MR_THEME.colors.border}`,
              borderRadius: 999,
              padding: "7px 11px",
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            {totalPhotos} / {maxPhotosPerReport} photos
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {PHOTO_TABS.map((tab) => {
            const isActive = activePhotoTab === tab;
            const count = tabCounts[tab];

            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActivePhotoTab(tab)}
                style={{
                  padding: "10px 8px",
                  borderRadius: MR_THEME.radius.pill,
                  border: isActive
                    ? `2px solid ${MR_THEME.colors.primary}`
                    : `1px solid ${MR_THEME.colors.border}`,
                  background: isActive
                    ? MR_THEME.colors.primarySoft
                    : MR_THEME.colors.cardBg,
                  color: isActive ? MR_THEME.colors.primary : MR_THEME.colors.textSecondary,
                  fontSize: 13,
                  fontWeight: isActive ? 900 : 800,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {formatCategory(tab)}
                </span>

                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 20,
                    height: 20,
                    padding: "0 6px",
                    borderRadius: MR_THEME.radius.pill,
                    background: isActive ? MR_THEME.colors.primary : MR_THEME.colors.cardBgSoft,
                    color: isActive ? "#ffffff" : MR_THEME.colors.textSecondary,
                    fontSize: 11,
                    fontWeight: 900,
                    lineHeight: 1,
                    flexShrink: 0,
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {photoError ? (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: MR_THEME.radius.control,
              background: "#fee2e2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: 13,
              fontWeight: 800,
              lineHeight: 1.4,
            }}
          >
            {photoError}
          </div>
        ) : limitReached ? (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: MR_THEME.radius.control,
              background: "#fee2e2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: 13,
              fontWeight: 800,
              lineHeight: 1.4,
            }}
          >
            Maximum {maxPhotosPerReport} photos reached for this report.
          </div>
        ) : missingBeforeOrAfter ? (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: MR_THEME.radius.control,
              background: "#fff7ed",
              border: "1px solid #fed7aa",
              color: "#9a3412",
              fontSize: 13,
              fontWeight: 800,
              lineHeight: 1.4,
            }}
          >
            Add at least 1 Before photo and 1 After photo before submitting this report.
          </div>
        ) : null}

        <div
          style={{
            padding: 12,
            borderRadius: MR_THEME.radius.control,
            border: `1px solid ${MR_THEME.colors.border}`,
            background: MR_THEME.colors.cardBg,
          }}
        >
          <AddPhotoButton
            disabled={uploadDisabled}
            category={activePhotoTab}
            onUploadPhoto={onUploadPhoto}
          />

          {uploadingPhoto ? (
            <div
              style={{
                marginTop: 12,
                color: MR_THEME.colors.textSecondary,
                fontSize: 13,
                fontWeight: 800,
                textAlign: "center",
              }}
            >
              Uploading photo...
            </div>
          ) : null}

          {activePhotos.length === 0 ? (
            <div
              style={{
                marginTop: 12,
                padding: "14px 12px",
                borderRadius: MR_THEME.radius.control,
                border: `1px solid ${MR_THEME.colors.border}`,
                background: MR_THEME.colors.cardBgSoft,
                color: MR_THEME.colors.textSecondary,
                fontSize: 14,
                fontWeight: 700,
                lineHeight: 1.4,
                textAlign: "center",
              }}
            >
              No {activeLabel.toLowerCase()} photos yet.
            </div>
          ) : (
            <PhotoGrid
              photos={activePhotos}
              onDeletePhoto={onDeletePhoto}
              onOpenPhoto={onOpenPhoto}
            />
          )}
        </div>

        <div
          style={{
            fontSize: 12,
            color: MR_THEME.colors.textMuted,
            fontWeight: 700,
            lineHeight: 1.35,
          }}
        >
          Photos are attached to the technical report, not to the provider invoice or pricing flow.
        </div>
      </div>
    </section>
  );
}
