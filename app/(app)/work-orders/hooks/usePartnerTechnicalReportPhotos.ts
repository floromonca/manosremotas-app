import { useCallback, useMemo, useState } from "react";
import { supabase } from "../../../../lib/supabaseClient";

export type PartnerTechnicalReportPhotoCategory =
  | "before"
  | "during"
  | "after"
  | "issue"
  | "material"
  | "other";

export type PartnerTechnicalReportPhoto = {
  photo_id: string;
  partner_technical_service_report_id: string;
  partner_assignment_id: string;
  company_id: string;
  partner_company_id: string;
  uploaded_by: string;
  category: PartnerTechnicalReportPhotoCategory;
  file_url: string;
  caption?: string | null;
  created_at?: string | null;
};

type UsePartnerTechnicalReportPhotosParams = {
  partnerAssignmentId: string;
  partnerCompanyId: string | null;
  reportId: string | null;
  userId: string | null;
  maxPhotosPerReport: number;
  ensureReportId?: () => Promise<string | null>;
};

export function usePartnerTechnicalReportPhotos({
  partnerAssignmentId,
  partnerCompanyId,
  reportId,
  userId,
  maxPhotosPerReport,
  ensureReportId,
}: UsePartnerTechnicalReportPhotosParams) {
  const [photos, setPhotos] = useState<PartnerTechnicalReportPhoto[]>([]);
  const [activePhotoTab, setActivePhotoTab] =
    useState<PartnerTechnicalReportPhotoCategory>("before");
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const selectedPhoto = useMemo(
    () =>
      selectedPhotoId
        ? photos.find((photo) => photo.photo_id === selectedPhotoId) ?? null
        : null,
    [photos, selectedPhotoId]
  );

  const selectedPhotoGroup = useMemo(
    () =>
      selectedPhoto
        ? photos.filter((photo) => photo.category === selectedPhoto.category)
        : [],
    [photos, selectedPhoto]
  );

  const selectedPhotoIndex = useMemo(
    () =>
      selectedPhoto
        ? selectedPhotoGroup.findIndex(
            (photo) => photo.photo_id === selectedPhoto.photo_id
          )
        : -1,
    [selectedPhoto, selectedPhotoGroup]
  );

  const closePhotoPreview = useCallback(() => {
    setSelectedPhotoId(null);
  }, []);

  const showPreviousPhoto = useCallback(() => {
    if (!selectedPhoto || selectedPhotoGroup.length <= 1) return;

    const previousIndex =
      selectedPhotoIndex <= 0
        ? selectedPhotoGroup.length - 1
        : selectedPhotoIndex - 1;

    setSelectedPhotoId(selectedPhotoGroup[previousIndex].photo_id);
  }, [selectedPhoto, selectedPhotoGroup, selectedPhotoIndex]);

  const showNextPhoto = useCallback(() => {
    if (!selectedPhoto || selectedPhotoGroup.length <= 1) return;

    const nextIndex =
      selectedPhotoIndex >= selectedPhotoGroup.length - 1
        ? 0
        : selectedPhotoIndex + 1;

    setSelectedPhotoId(selectedPhotoGroup[nextIndex].photo_id);
  }, [selectedPhoto, selectedPhotoGroup, selectedPhotoIndex]);

  const handlePhotoTouchStart = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      setTouchEndX(null);
      setTouchStartX(event.targetTouches[0]?.clientX ?? null);
    },
    []
  );

  const handlePhotoTouchMove = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      setTouchEndX(event.targetTouches[0]?.clientX ?? null);
    },
    []
  );

  const handlePhotoTouchEnd = useCallback(() => {
    if (touchStartX === null || touchEndX === null) return;

    const distance = touchStartX - touchEndX;
    const minSwipeDistance = 50;

    if (Math.abs(distance) < minSwipeDistance) {
      setTouchStartX(null);
      setTouchEndX(null);
      return;
    }

    if (distance > 0) {
      showNextPhoto();
    } else {
      showPreviousPhoto();
    }

    setTouchStartX(null);
    setTouchEndX(null);
  }, [touchStartX, touchEndX, showNextPhoto, showPreviousPhoto]);

  const loadPhotos = useCallback(async () => {
    if (!partnerAssignmentId) return [] as PartnerTechnicalReportPhoto[];

    const { data, error } = await supabase.rpc(
      "get_partner_technical_service_report_photos",
      {
        p_partner_assignment_id: partnerAssignmentId,
      }
    );

    if (error) throw error;

    return (data ?? []) as PartnerTechnicalReportPhoto[];
  }, [partnerAssignmentId]);

  const refreshPhotos = useCallback(async () => {
    const photoRows = await loadPhotos();
    setPhotos(photoRows);
    return photoRows;
  }, [loadPhotos]);

  const handlePhotoUpload = useCallback(
    async (
      file: File | null,
      category: PartnerTechnicalReportPhotoCategory
    ) => {
      try {
        if (!file || !partnerAssignmentId || !partnerCompanyId || !userId) {
          setPhotoError("Start work before adding photos.");
          return;
        }

        const effectiveReportId =
          reportId ?? (ensureReportId ? await ensureReportId() : null);

        if (!effectiveReportId) {
          setPhotoError("Could not prepare the technical report for photos.");
          return;
        }

        if (photos.length >= maxPhotosPerReport) {
          setPhotoError(`Maximum ${maxPhotosPerReport} photos per report.`);
          return;
        }

        setUploadingPhoto(true);
        setPhotoError(null);

        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const safeRandomId =
          typeof window !== "undefined" &&
          window.crypto &&
          typeof window.crypto.randomUUID === "function"
            ? window.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        const fileName = `${safeRandomId}.${ext}`;
        const filePath = `partner-technical-service-reports/${partnerCompanyId}/${partnerAssignmentId}/${effectiveReportId}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from("work-order-photos")
          .upload(filePath, file, {
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
          .from("work-order-photos")
          .getPublicUrl(filePath);

        const publicUrl = publicUrlData.publicUrl;

        const { error: insertError } = await supabase.rpc(
          "create_partner_technical_service_report_photo",
          {
            p_partner_assignment_id: partnerAssignmentId,
            p_category: category,
            p_file_url: publicUrl,
            p_caption: null,
          }
        );

        if (insertError) throw insertError;

        await refreshPhotos();
      } catch (error: unknown) {
        console.error("PARTNER TECHNICAL REPORT PHOTO UPLOAD FAILED", error);
        setPhotoError(
          error instanceof Error ? error.message : "Could not upload photo."
        );
      } finally {
        setUploadingPhoto(false);
      }
    },
    [
      partnerAssignmentId,
      partnerCompanyId,
      reportId,
      userId,
      photos.length,
      maxPhotosPerReport,
      refreshPhotos,
      ensureReportId,
    ]
  );

  const handleDeletePhoto = useCallback(
    async (photo: PartnerTechnicalReportPhoto) => {
      try {
        if (!photo?.photo_id) return;

        setPhotoError(null);

        const fileUrl = String(photo.file_url ?? "");
        const marker = "/storage/v1/object/public/work-order-photos/";
        const markerIndex = fileUrl.indexOf(marker);

        if (markerIndex >= 0) {
          const filePath = fileUrl.slice(markerIndex + marker.length);

          const { error: storageError } = await supabase.storage
            .from("work-order-photos")
            .remove([filePath]);

          if (storageError) throw storageError;
        }

        const { error: deleteError } = await supabase.rpc(
          "delete_partner_technical_service_report_photo",
          {
            p_photo_id: photo.photo_id,
          }
        );

        if (deleteError) throw deleteError;

        await refreshPhotos();
      } catch (error: unknown) {
        console.error("PARTNER TECHNICAL REPORT PHOTO DELETE FAILED", error);
        setPhotoError(
          error instanceof Error ? error.message : "Could not delete photo."
        );
      }
    },
    [refreshPhotos]
  );

  return {
    photos,
    setPhotos,
    activePhotoTab,
    setActivePhotoTab,
    selectedPhotoId,
    setSelectedPhotoId,
    selectedPhoto,
    selectedPhotoGroup,
    selectedPhotoIndex,
    uploadingPhoto,
    photoError,
    setPhotoError,
    loadPhotos,
    refreshPhotos,
    handlePhotoUpload,
    handleDeletePhoto,
    closePhotoPreview,
    showPreviousPhoto,
    showNextPhoto,
    handlePhotoTouchStart,
    handlePhotoTouchMove,
    handlePhotoTouchEnd,
  };
}
