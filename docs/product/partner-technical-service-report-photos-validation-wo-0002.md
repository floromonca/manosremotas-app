# Partner Technical Service Report Photos Validation — WO-0002

## Context

This validation confirms that partner/subcontractor technicians can attach photo evidence directly to a Partner Technical Service Report.

Validated assignment:

- Partner assignment ID: `88faf7eb-7fd2-44bf-a9c6-f9d5265c46c2`
- Technical report ID: `f74f48a3-21f7-499a-850c-2be2d8319589`
- Partner company: Cytelsat
- Assigned technician: Camilo
- Technician user ID: `a8dd1b0f-6a56-4bac-934f-4df1306ce889`

## Validated behavior

The following behavior was validated end-to-end:

1. The assigned partner technician can upload a `before` photo.
2. The assigned partner technician can upload an `after` photo.
3. Uploaded photos are stored in `partner_technical_service_report_photos`.
4. Photos are linked to the correct partner assignment.
5. Photos are linked to the correct partner technical service report.
6. Photos remain visible after page reload.
7. A test photo can be deleted from the app.
8. After deletion, the database count returns to the expected values.
9. Photos are stored in the existing `work-order-photos` storage bucket using a separate partner technical report path.
10. Photos are not mixed with the provider work order photos table.

## Storage path pattern

Photos are stored using this path pattern:

`partner-technical-service-reports/{partnerCompanyId}/{partnerAssignmentId}/{reportId}/{fileName}`

Validated example:

`partner-technical-service-reports/9cf65561-4ef7-4ade-a4d7-4b9fe59cf944/88faf7eb-7fd2-44bf-a9c6-f9d5265c46c2/f74f48a3-21f7-499a-850c-2be2d8319589/1781570317739-sanuoo2o.jpg`

## Validated database result

After testing upload and delete, the remaining photo count was:

| category | total |
|---|---:|
| after | 1 |
| before | 1 |

## Conclusion

Partner Technical Service Report photo evidence is functional for the assigned partner technician.

The feature supports:

- Category-based evidence
- Mobile upload / camera capture
- Reload persistence
- Delete flow
- Separation from provider invoice/pricing flow
- Separation from standard work order photo evidence
