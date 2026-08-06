# Partner Technical Service Report validation — WO-0002

## Context

This validation confirms the Partner Technical Service Report flow for assigned partner work.

Provider company: Empresa3  
Partner company: Cytelsat  
Partner Work: WO-0002  
Partner assignment ID: 88faf7eb-7fd2-44bf-a9c6-f9d5265c46c2  
Assigned internal technician: Camilo

## Validated flow

1. Partner Work was visible to Cytelsat.
2. Internal technician controls were hidden from the technician view.
3. Partner Work was assigned internally to Camilo.
4. Camilo could access the assigned Partner Work.
5. Camilo could create a Technical Service Report.
6. The report was saved in `partner_technical_service_reports`.
7. The report stayed linked to `partner_assignment_id`, not duplicated into normal Work Orders.
8. Updating the report reused the same `partner_technical_service_report_id`.
9. Reloading the page loaded the saved report data correctly.

## Confirmed behavior

- Admin/owner can assign Partner Work to an internal technician.
- Technician cannot see Assign / Clear controls.
- Assigned technician can edit the Technical Service Report.
- Unassigned technician cannot edit the Technical Service Report.
- No pricing, invoices, margins, or billing data are exposed to the partner technician.
- Report `upsert` works correctly: create once, update same record.

## Validated report record

Report ID: f74f48a3-21f7-499a-850c-2be2d8319589  
Partner assignment ID: 88faf7eb-7fd2-44bf-a9c6-f9d5265c46c2  
Status: draft  
Service type: technical_assistance  
Site: Cuni  
City: Bogota  
System: SDAEI  
Performed by: Camilo

## Next step

Add technical report photo/evidence support using:

- `partner_technical_service_report_photos`
- evidence tied to the technical report context
- no loose partner photos outside the report flow
