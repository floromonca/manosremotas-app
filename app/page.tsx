import Link from "next/link";

const landingContent = {
  en: {
    ui: {
      signIn: "Sign in",
      requestEarlyAccess: "Request Early Access",
      eyebrow: "Built for small contractors and service companies",
      heroTitle: "Run your service business without losing jobs, photos, or invoices.",
      heroCopy:
        "ManosRemotas helps small contractors and service teams manage work orders, technicians, photo evidence, reports, invoices, and payments from one simple platform.",
      heroNote:
        "Built for contractors, handyman teams, renovations, property maintenance, and field service companies.",
      heroBenefits: [
        "Organize every work order",
        "Give technicians a clear mobile workflow",
        "Capture photo evidence on site",
        "Turn completed work into invoices",
      ],
      problemTitle:
        "Your team is doing the work. The problem is everything getting scattered.",
      problemCopy:
        "When job details live in WhatsApp, texts, paper notes, photos, and spreadsheets, it becomes harder to track what was done, what is missing, and what is ready to invoice.",
      workflowTitle: "One clear workflow from customer request to invoice.",
      workflowCopy:
        "ManosRemotas connects the customer request, work order, technician updates, photo evidence, report, invoice, and payment status around every job.",
      rolesTitle: "Built for the people who run the work and the people who do it.",
      ownersTitle: "For owners and admins",
      ownersCopy:
        "Keep control of the operation without chasing calls, texts, and missing job details.",
      ownersItems: [
        "See what needs attention across active jobs",
        "Assign work and keep technicians aligned",
        "Know what is ready for report or invoice",
        "Reduce missed details before billing",
        "Keep customer history connected",
      ],
      techniciansTitle: "For technicians",
      techniciansCopy:
        "Give field workers a simple mobile workflow they can actually use on site.",
      techniciansItems: [
        "Start the day from My Day",
        "See assigned work clearly from the phone",
        "Update progress without extra paperwork",
        "Capture photo evidence on site",
        "Keep notes connected to the right job",
      ],
      featuresTitle: "Built around the daily workflow of service teams.",
      featuresCopy:
        "From work orders to field updates, photo evidence, reports, invoices, and employee payment insights — ManosRemotas helps teams keep every job organized.",
      industriesTitle:
        "Designed for the trades that keep homes and businesses running.",
      industriesCopy:
        "Whether your team installs, repairs, cleans, maintains, or supports customers in the field, ManosRemotas helps keep jobs, technicians, evidence, and billing organized.",
      trustTitle: "Control without complexity.",
      trustCopy:
        "Give your team one organized place to manage field work, protect customer records, and keep office and technician activity connected.",
      finalCtaTitle: "Ready to run every job in one clear workflow?",
      finalCtaCopy:
        "Request early access to ManosRemotas and see how your team can organize jobs, technicians, evidence, invoices, and payments in one place.",
      footerCopy: "Field service operations software for small service teams.",
      footerRights: "© 2026 ManosRemotas. All rights reserved.",
    },
    problemCards: [
      {
        icon: "search",
        title: "Jobs get scattered",
        text: "Customer details, job notes, addresses, and technician updates end up across calls, texts, notebooks, and spreadsheets.",
      },
      {
        icon: "receipt",
        title: "Invoices get delayed",
        text: "Completed work can sit unpaid because quantities, photos, approvals, and job details are not ready when it is time to bill.",
      },
      {
        icon: "eye",
        title: "Proof of work is weak",
        text: "When a customer asks what was done, the team may not have clean photos, notes, or a professional report ready to send.",
      },
    ],
    workflowSteps: [
      {
        icon: "users",
        title: "Customer Request",
        text: "Capture the customer, job details, address, service needs, and notes before anything gets lost.",
      },
      {
        icon: "clipboard",
        title: "Work Order",
        text: "Create the job, add services, assign the technician, and keep the office and field aligned.",
      },
      {
        icon: "phone",
        title: "Field Work",
        text: "Technicians see the job, update progress, add notes, and capture photo evidence from the job site.",
      },
      {
        icon: "receipt",
        title: "Report & Invoice",
        text: "Turn completed work into a professional report, send the invoice, and track payment from one place.",
      },
    ],
    features: [
      {
        icon: "clipboard",
        title: "Work Orders",
        detail: "Create, organize, assign, and track every job from one connected workspace.",
      },
      {
        icon: "phone",
        title: "Technician My Day",
        detail: "Give technicians a simple mobile view to start the day, see assigned work, and update progress.",
      },
      {
        icon: "camera",
        title: "Photo Evidence",
        detail: "Capture before, during, and after photos directly inside the right work order.",
      },
      {
        icon: "receipt",
        title: "Professional Work Reports",
        detail: "Turn completed work, notes, and evidence into clean customer-facing reports.",
      },
      {
        icon: "list",
        title: "Smart Invoicing",
        detail: "Create invoices from completed work, send PDFs by email, and track payment status.",
      },
      {
        icon: "chart",
        title: "Employee Payments",
        detail: "Use recorded employee hours and hourly rates to estimate how much each team member should be paid.",
      },
    ],
    industries: [
      "HVAC & Refrigeration",
      "Electrical Contractors",
      "Plumbing & Mechanical",
      "IT Field Services & CCTV",
      "Renovation & Handyman Teams",
      "Property Maintenance",
      "Cleaning and Facility Services",
      "General Field Service Teams",
    ],
    trustPoints: [
      "Private workspace for each company",
      "Role-based access for office and field teams",
      "Mobile-first tools for technicians on site",
      "Connected work orders, evidence, reports, invoices, and payments",
      "Designed for small teams with 1–20 employees",
      "Built for real service operations, not generic task management",
    ],
  },
  es: {
    ui: {
      signIn: "Ingresar",
      requestEarlyAccess: "Solicitar acceso anticipado",
      eyebrow: "Creado para contratistas y pequeñas empresas de servicio",
      heroTitle: "Maneja tu negocio de servicios sin perder trabajos, fotos ni facturas.",
      heroCopy:
        "ManosRemotas ayuda a contratistas y equipos de servicio a manejar órdenes de trabajo, técnicos, evidencia fotográfica, reportes, facturas y pagos desde una sola plataforma.",
      heroNote:
        "Creado para contratistas, handyman, renovaciones, mantenimiento de propiedades y empresas de servicio en campo.",
      problemTitle:
        "Tu equipo hace el trabajo. El problema es que la información queda dispersa.",
      problemCopy:
        "Cuando los detalles del trabajo quedan entre WhatsApp, mensajes, notas en papel, fotos y hojas de cálculo, es más difícil saber qué se hizo, qué falta y qué está listo para facturar.",
      workflowTitle: "Un solo flujo desde la solicitud hasta la factura.",
      workflowCopy:
        "ManosRemotas conecta la solicitud del cliente, la orden de trabajo, las actualizaciones del técnico, la evidencia fotográfica, el reporte, la factura y el estado de pago en cada trabajo.",
      rolesTitle: "Diseñado para la oficina y para el campo.",
      ownersTitle: "Para dueños y administradores",
      ownersItems: [
        "Ver qué necesita atención",
        "Asignar trabajos más rápido",
        "Seguir el avance de cada trabajo",
        "Saber qué está listo para facturar",
        "Reducir detalles olvidados en la facturación",
      ],
      techniciansTitle: "Para técnicos",
      techniciansItems: [
        "Comenzar el día desde My Day",
        "Ver claramente los trabajos asignados",
        "Actualizar el progreso de cada trabajo",
        "Subir evidencia fotográfica",
        "Mantener el trabajo simple desde el celular",
      ],
      featuresTitle: "Funciones creadas para el campo.",
      featuresCopy:
        "Herramientas prácticas para la operación diaria, claridad en la facturación e historial del cliente.",
      industriesTitle:
        "Diseñado para los oficios que mantienen hogares y negocios funcionando.",
      industriesCopy:
        "ManosRemotas está creado para pequeños equipos de servicio que necesitan software práctico de operación en campo sin complejidad innecesaria.",
      trustTitle: "Control sin complejidad.",
      trustCopy:
        "ManosRemotas le da a cada empresa un espacio privado con acceso por roles, herramientas móviles para técnicos, órdenes de trabajo, evidencia, facturas y pagos conectados.",
      finalCtaTitle: "¿Listo para tomar control de tu operación en campo?",
      finalCtaCopy:
        "Solicita acceso anticipado a ManosRemotas y empieza a construir una forma más clara de manejar trabajos, técnicos, evidencia, facturas y pagos.",
      footerCopy: "Software de operación en campo para pequeños equipos de servicio.",
      footerRights: "© 2026 ManosRemotas. Todos los derechos reservados.",
    },
    problemCards: [
      {
        icon: "search",
        title: "Los trabajos quedan dispersos",
        text: "Datos del cliente, dirección, notas del trabajo y actualizaciones del técnico terminan repartidos entre llamadas, mensajes, papel y hojas de cálculo.",
      },
      {
        icon: "receipt",
        title: "La facturación se retrasa",
        text: "Trabajos terminados pueden quedar sin cobrar porque cantidades, fotos, aprobaciones y detalles no están listos al momento de facturar.",
      },
      {
        icon: "eye",
        title: "Falta evidencia clara",
        text: "Cuando el cliente pregunta qué se hizo, muchas veces no hay fotos organizadas, notas claras o un reporte profesional listo para enviar.",
      },
    ],
    workflowSteps: [
      {
        icon: "users",
        title: "Solicitud del cliente",
        text: "Registra el cliente, dirección, detalles del trabajo, necesidades del servicio y notas antes de que algo se pierda.",
      },
      {
        icon: "clipboard",
        title: "Orden de trabajo",
        text: "Crea el trabajo, agrega servicios, asigna el técnico y mantiene alineados la oficina y el campo.",
      },
      {
        icon: "phone",
        title: "Trabajo en campo",
        text: "Los técnicos ven el trabajo, actualizan el progreso, agregan notas y capturan evidencia fotográfica desde el sitio.",
      },
      {
        icon: "receipt",
        title: "Reporte y factura",
        text: "Convierte el trabajo terminado en un reporte profesional, envía la factura y sigue el pago desde un solo lugar.",
      },
    ],
    features: [
      {
        icon: "phone",
        title: "Experiencia móvil para el campo",
        detail: "Un flujo móvil simple que los técnicos realmente pueden usar en trabajos reales.",
      },
      {
        icon: "camera",
        title: "Evidencia fotográfica",
        detail: "Protege tu negocio con fotos antes, durante y después, conectadas a la orden de trabajo correcta.",
      },
      {
        icon: "receipt",
        title: "Facturación inteligente",
        detail: "Crea facturas claras desde trabajos completados, con impuestos, PDF, envío por email y seguimiento de pagos.",
      },
      {
        icon: "list",
        title: "Catálogo de servicios",
        detail: "Estandariza servicios comunes, unidades y precios para preparar órdenes y facturas más rápido.",
      },
      {
        icon: "layout",
        title: "Centro de control administrativo",
        detail: "Visualiza trabajos activos, atrasos, técnicos trabajando y órdenes listas para facturar desde una sola vista.",
      },
      {
        icon: "users",
        title: "Historial del cliente",
        detail: "Mantén conectados los datos del cliente, actividad de servicio, órdenes, fotos e historial de facturación.",
      },
    ],
    industries: [
      "HVAC y refrigeración",
      "Contratistas eléctricos",
      "Plomería y mecánica",
      "Servicios TI en campo y CCTV",
      "Renovaciones y handyman",
      "Mantenimiento de propiedades",
      "Limpieza y servicios de instalaciones",
      "Equipos generales de servicio en campo",
    ],
    trustPoints: [
      "Espacio privado para cada empresa",
      "Acceso por roles para administradores y técnicos",
      "Experiencia móvil para trabajadores en campo",
      "Historial conectado de trabajos, evidencia, facturas y pagos",
      "Diseñado para equipos pequeños de 1 a 20 empleados",
      "Creado para operaciones reales de servicio, no para gestión genérica de tareas",
    ],
  },
} as const;

type HomePageProps = {
  searchParams?: Promise<{
    lang?: string;
  }>;
};

export default async function Home({ searchParams }: HomePageProps) {
  const resolvedSearchParams = await searchParams;
  const lang = resolvedSearchParams?.lang === "es" ? "es" : "en";
  const langQuery = lang === "es" ? "?lang=es" : "";
  const requestAccessHref = `/request-access${langQuery}`;
  const content = landingContent[lang];

  return (
    <main className="mr-public-page">
      <style>{`
                .mr-public-page {
                    min-height: 100vh;
                    background: #ffffff;
                    color: #0f172a;
                    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                }

                .mr-header {
                    position: sticky;
                    top: 0;
                    z-index: 50;
                    background: rgba(255, 255, 255, 0.94);
                    border-bottom: 1px solid #e2e8f0;
                    backdrop-filter: blur(14px);
                }

                .mr-header-inner {
                    max-width: 1120px;
                    margin: 0 auto;
                    padding: 14px 24px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                }

                .mr-brand {
                    display: inline-flex;
                    align-items: center;
                    gap: 10px;
                    text-decoration: none;
                    color: #0f172a;
                    min-width: 0;
                }

              .mr-brand-logo-wrap {
    width: 36px;
    height: 36px;
    border-radius: 11px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #2563eb;
    border: 1px solid #1d4ed8;
    box-shadow: 0 10px 24px rgba(37, 99, 235, 0.18);
    flex: 0 0 auto;
}

.mr-brand-logo {
    width: 36px;
    height: 36px;
    object-fit: cover;
    display: block;
}
                .mr-brand-name {
                    font-size: 20px;
                    font-weight: 900;
                    letter-spacing: -0.03em;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }

                .mr-nav {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                    flex: 0 0 auto;
                }
                .mr-language-switch {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    padding: 4px;
                    border: 1px solid #dbe5f2;
                    background: #f8fafc;
                    border-radius: 999px;
                }

                .mr-language-switch a {
                    min-width: 34px;
                    padding: 7px 9px;
                    border-radius: 999px;
                    color: #64748b;
                    text-decoration: none;
                    font-size: 12px;
                    font-weight: 900;
                    line-height: 1;
                    text-align: center;
                }

                .mr-language-switch a:hover {
                    color: #0f172a;
                    background: #e2e8f0;
                }

                .mr-language-switch .mr-language-active {
                    color: #ffffff;
                    background: #2563eb;
                    box-shadow: 0 8px 18px rgba(37, 99, 235, 0.2);
                }
               .mr-signin {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 42px;
                    padding: 0 16px;
                    border: 1px solid #cbd5e1;
                    border-radius: 10px;
                    background: #ffffff;
                    color: #0f172a;
                    text-decoration: none;
                    font-weight: 800;
                    font-size: 14px;
                    line-height: 1;
                    white-space: nowrap;
                    box-sizing: border-box;
                    transition: all 0.2s ease;
                }

                .mr-signin:hover {
                    border-color: #94a3b8;
                    background: #f8fafc;
                    transform: translateY(-1px);
                }

                .mr-button {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 42px;
                    padding: 0 20px;
                    border-radius: 10px;
                    text-decoration: none;
                    font-size: 14px;
                    font-weight: 800;
                    transition: all 0.2s ease;
                    white-space: nowrap;
                    box-sizing: border-box;
                }

                .mr-button-primary {
                    background: #2563eb;
                    color: #ffffff;
                    border: 1px solid #2563eb;
                    box-shadow: 0 10px 20px rgba(37, 99, 235, 0.15);
                }

                .mr-button-primary:hover {
                    background: #1d4ed8;
                    transform: translateY(-1px);
                }

                .mr-button-secondary {
                    background: #ffffff;
                    color: #0f172a;
                    border: 1px solid #cbd5e1;
                }

                .mr-hero {
                padding: 58px 24px 44px;
                background:
                radial-gradient(circle at top right, rgba(219, 234, 254, 0.85), transparent 34%),
                linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
                }

.mr-hero-layout {
    display: grid;
    grid-template-columns: minmax(0, 0.78fr) minmax(520px, 1.22fr);
    align-items: center;
    gap: 52px;
}

.mr-hero-content {
    text-align: left;
}

.mr-hero-visual {
    position: relative;
}

.mr-hero-image-frame {
    overflow: hidden;
    border: 1px solid #dbeafe;
    border-radius: 28px;
    background: rgba(255, 255, 255, 0.78);
    box-shadow: 0 30px 76px rgba(15, 23, 42, 0.14);
}

.mr-hero-image {
    display: block;
    width: 100%;
    height: auto;
    min-height: 0;
    object-fit: contain;
    object-position: center;
}

                .mr-container {
                    max-width: 1120px;
                    margin: 0 auto;
                }

                .mr-eyebrow {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    padding: 6px 14px;
                    background: #eff6ff;
                    border: 1px solid #dbeafe;
                    color: #2563eb;
                    border-radius: 999px;
                    font-size: 13px;
                    font-weight: 800;
                    margin-bottom: 24px;
                }

                .mr-eyebrow-dot {
                    width: 8px;
                    height: 8px;
                    background: #10b981;
                    border-radius: 999px;
                    box-shadow: 0 0 0 5px rgba(16, 185, 129, 0.1);
                }

         .mr-hero-title {
    margin: 0 0 20px;
    max-width: 560px;
    font-size: clamp(42px, 5vw, 60px);
                    font-weight: 950;
                    line-height: 1.05;
                    letter-spacing: -0.055em;
                    color: #0f172a;
                }

              .mr-hero-copy {
    margin: 0 0 28px;
    max-width: 600px;
                    font-size: 19px;
                    color: #475569;
                    line-height: 1.6;
                }

               .mr-hero-actions {
    display: flex;
    justify-content: flex-start;
                    align-items: center;
                    gap: 12px;
                    flex-wrap: wrap;
                }

                .mr-hero-note {
                    margin-top: 14px;
                    color: #64748b;
                    font-size: 14px;
                    font-weight: 650;
                }
 .mr-hero-benefits {
    margin-top: 22px;
    display: grid;
    grid-template-columns: repeat(2, minmax(190px, 1fr));
    gap: 10px;
    max-width: 520px;
}

.mr-hero-benefit {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 0 13px;
    border: 1px solid #dbeafe;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.82);
    color: #334155;
    font-size: 13px;
    font-weight: 850;
    box-shadow: 0 8px 18px rgba(15, 23, 42, 0.045);
    white-space: nowrap;
}

.mr-hero-benefit::before {
    content: "✓";
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    border-radius: 999px;
    background: #ecfdf5;
    border: 1px solid #bbf7d0;
    color: #16a34a;
    font-size: 11px;
    font-weight: 950;
    flex: 0 0 auto;
}
              .mr-section {
                 padding: 72px 24px;
                }

                .mr-section-soft {
                    background: #f8fafc;
                }

                .mr-section-heading {
                    max-width: 760px;
                    margin: 0 auto;
                    text-align: center;
                }

                .mr-section-title {
                    margin: 0;
                    font-size: clamp(30px, 3.5vw, 42px);
                    font-weight: 950;
                    line-height: 1.12;
                    letter-spacing: -0.045em;
                    color: #0f172a;
                }

                .mr-section-copy {
                    margin: 14px auto 0;
                    max-width: 740px;
                    color: #475569;
                    font-size: 16px;
                    line-height: 1.7;
                }

              .mr-card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 22px;
    margin-top: 38px;
}

                .mr-card {
                    padding: 28px;
                    border-radius: 20px;
                    border: 1px solid #e2e8f0;
                    background: #ffffff;
                    transition: border-color 0.2s ease, transform 0.2s ease;
                }

                .mr-card:hover {
                    border-color: #cbd5e1;
                    transform: translateY(-2px);
                }

                .mr-feature-card {
                  position: relative;
                  overflow: hidden;
                  background:
                      linear-gradient(180deg, #ffffff 0%, #fbfdff 100%);
                  border-color: #dbeafe;
                  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.045);
              }

              .mr-feature-card::before {
                  content: "";
                  position: absolute;
                  inset: 0 0 auto 0;
                  height: 3px;
                  background: linear-gradient(90deg, #93c5fd 0%, #2563eb 100%);
                  opacity: 0;
                  transition: opacity 0.2s ease;
              }

              .mr-feature-card:hover {
                  border-color: #bfdbfe;
                  transform: translateY(-3px);
                  box-shadow: 0 24px 58px rgba(15, 23, 42, 0.075);
              }

              .mr-feature-card:hover::before {
                  opacity: 0.85;
              }
                .mr-problem-section {
                    position: relative;
                }

                .mr-problem-grid {
                    align-items: stretch;
                }

                .mr-problem-card {
                    position: relative;
                    overflow: hidden;
                    min-height: 210px;
                    padding: 26px;
                    background:
                        linear-gradient(180deg, #ffffff 0%, #fffafa 100%);
                    border-color: #fee2e2;
                    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.055);
                }

                .mr-problem-card::before {
                    content: "";
                    position: absolute;
                    inset: 0 0 auto 0;
                    height: 3px;
                    background: linear-gradient(90deg, #ef4444 0%, #f97316 100%);
                    opacity: 0.72;
                }

                .mr-problem-card:hover {
                    border-color: #fecaca;
                    transform: translateY(-3px);
                    box-shadow: 0 22px 54px rgba(15, 23, 42, 0.08);
                }

                .mr-problem-number {
                    position: absolute;
                    top: 22px;
                    right: 24px;
                    color: #fecaca;
                    font-size: 13px;
                    font-weight: 950;
                    letter-spacing: 0.08em;
                }
                .mr-card-icon {
                    position: relative;
                    display: inline-flex;
                    width: 36px;
                    height: 36px;
                    margin-bottom: 14px;
                    border-radius: 12px;
                    border: 1px solid #dbeafe;
                    background: #eff6ff;
                    color: #2563eb;
                    flex: 0 0 auto;
                }

                .mr-card-icon::before,
                .mr-card-icon::after {
                    content: "";
                    position: absolute;
                    box-sizing: border-box;
                }

                .mr-icon-warning {
                    background: #fff1f2;
                    border-color: #fecdd3;
                    color: #dc2626;
                }

                .mr-icon-success {
                    background: #ecfdf5;
                    border-color: #bbf7d0;
                    color: #16a34a;
                }

                .mr-workflow-card .mr-card-icon {
                    background: rgba(147, 197, 253, 0.12);
                    border-color: rgba(147, 197, 253, 0.28);
                    color: #93c5fd;
                }

                .mr-icon-search::before {
                    width: 14px;
                    height: 14px;
                    left: 9px;
                    top: 9px;
                    border: 2px solid currentColor;
                    border-radius: 999px;
                }

                .mr-icon-search::after {
                    width: 9px;
                    height: 2px;
                    left: 21px;
                    top: 23px;
                    background: currentColor;
                    border-radius: 999px;
                    transform: rotate(45deg);
                }

                .mr-icon-receipt::before {
                    width: 16px;
                    height: 20px;
                    left: 10px;
                    top: 8px;
                    border: 2px solid currentColor;
                    border-radius: 5px;
                }

                .mr-icon-receipt::after {
                    width: 9px;
                    height: 2px;
                    left: 14px;
                    top: 14px;
                    background: currentColor;
                    border-radius: 999px;
                    box-shadow: 0 6px 0 currentColor, 0 11px 0 currentColor;
                }

                .mr-icon-eye::before {
                    width: 20px;
                    height: 13px;
                    left: 8px;
                    top: 12px;
                    border: 2px solid currentColor;
                    border-radius: 999px;
                }

                .mr-icon-eye::after {
                    width: 6px;
                    height: 6px;
                    left: 15px;
                    top: 16px;
                    background: currentColor;
                    border-radius: 999px;
                }

                .mr-icon-clipboard::before {
                    width: 16px;
                    height: 19px;
                    left: 10px;
                    top: 10px;
                    border: 2px solid currentColor;
                    border-radius: 5px;
                }

                .mr-icon-clipboard::after {
                    width: 9px;
                    height: 2px;
                    left: 14px;
                    top: 7px;
                    background: currentColor;
                    border-radius: 999px;
                    box-shadow: 0 10px 0 currentColor, 0 15px 0 currentColor;
                }

                .mr-icon-phone::before {
                    width: 15px;
                    height: 22px;
                    left: 10px;
                    top: 7px;
                    border: 2px solid currentColor;
                    border-radius: 7px;
                }

                .mr-icon-phone::after {
                    width: 4px;
                    height: 4px;
                    left: 16px;
                    top: 23px;
                    background: currentColor;
                    border-radius: 999px;
                }

                .mr-icon-chart::before {
                    width: 18px;
                    height: 16px;
                    left: 9px;
                    top: 12px;
                    border-left: 2px solid currentColor;
                    border-bottom: 2px solid currentColor;
                    border-radius: 0 0 0 3px;
                }

                .mr-icon-chart::after {
                    width: 15px;
                    height: 10px;
                    left: 13px;
                    top: 12px;
                    border-left: 2px solid currentColor;
                    border-top: 2px solid currentColor;
                    transform: skewY(-32deg);
                    transform-origin: left bottom;
                }

                .mr-icon-camera::before {
                    width: 20px;
                    height: 16px;
                    left: 8px;
                    top: 13px;
                    border: 2px solid currentColor;
                    border-radius: 5px;
                }

                .mr-icon-camera::after {
                    width: 8px;
                    height: 8px;
                    left: 14px;
                    top: 17px;
                    border: 2px solid currentColor;
                    border-radius: 999px;
                    box-shadow: -7px -6px 0 -2px currentColor;
                }

                .mr-icon-list::before {
                    width: 16px;
                    height: 2px;
                    left: 12px;
                    top: 11px;
                    background: currentColor;
                    border-radius: 999px;
                    box-shadow: 0 7px 0 currentColor, 0 14px 0 currentColor;
                }

                .mr-icon-list::after {
                    width: 4px;
                    height: 4px;
                    left: 7px;
                    top: 10px;
                    background: currentColor;
                    border-radius: 999px;
                    box-shadow: 0 7px 0 currentColor, 0 14px 0 currentColor;
                }

                .mr-icon-layout::before {
                    width: 7px;
                    height: 7px;
                    left: 9px;
                    top: 9px;
                    background: currentColor;
                    border-radius: 2px;
                    box-shadow: 11px 0 0 currentColor, 0 11px 0 currentColor, 11px 11px 0 currentColor;
                }

                .mr-icon-users::before {
                    width: 8px;
                    height: 8px;
                    left: 10px;
                    top: 9px;
                    border: 2px solid currentColor;
                    border-radius: 999px;
                    box-shadow: 11px 4px 0 -1px currentColor;
                }

                .mr-icon-users::after {
                    width: 19px;
                    height: 10px;
                    left: 8px;
                    top: 21px;
                    border: 2px solid currentColor;
                    border-bottom: 0;
                    border-radius: 999px 999px 0 0;
                }

                .mr-icon-check::before {
                    width: 15px;
                    height: 8px;
                    left: 12px;
                    top: 14px;
                    border-left: 2px solid currentColor;
                    border-bottom: 2px solid currentColor;
                    transform: rotate(-45deg);
                }

                .mr-card-kicker {
                    color: #2563eb;
                    font-weight: 950;
                    font-size: 13px;
                    margin-bottom: 10px;
                }

                .mr-card-title {
                    margin: 0;
                    font-size: 19px;
                    line-height: 1.25;
                    font-weight: 900;
                    color: #0f172a;
                }

                .mr-card-text {
                    margin: 12px 0 0;
                    color: #475569;
                    font-size: 15px;
                    line-height: 1.62;
                }

                .mr-workflow {
                    background: #0f172a;
                    color: #ffffff;
                }

                .mr-workflow .mr-section-title {
                    color: #ffffff;
                }

                .mr-workflow .mr-section-copy {
                    color: #cbd5e1;
                }

                .mr-workflow-card {
                  position: relative;
                  overflow: hidden;
                  background: linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.055) 100%);
                  border-color: rgba(147, 197, 253, 0.2);
                  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.16);
              }

              .mr-workflow-card::before {
                  content: "";
                  position: absolute;
                  inset: 0 0 auto 0;
                  height: 3px;
                  background: linear-gradient(90deg, #60a5fa 0%, #2563eb 100%);
                  opacity: 0.85;
              }

               .mr-workflow-card:hover {
                  border-color: rgba(147, 197, 253, 0.38);
                  transform: translateY(-3px);
                  box-shadow: 0 24px 58px rgba(0, 0, 0, 0.22);
              }

                .mr-workflow-card .mr-card-title {
                    color: #ffffff;
                }

                .mr-workflow-card .mr-card-text {
                    color: #cbd5e1;
                }

                .mr-workflow-card .mr-card-kicker {
                    color: #93c5fd;
                }
                  .mr-workflow-grid {
                 grid-template-columns: repeat(4, minmax(0, 1fr));
                }
                .mr-role-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 22px;
                    margin-top: 48px;
                }

                .mr-role-card {
                    border-radius: 24px;
                    padding: 30px;
                    border: 1px solid #e2e8f0;
                    background: #ffffff;
                }

                .mr-role-card-dark {
                    background: #0f172a;
                    color: #ffffff;
                    border-color: #0f172a;
                }

                .mr-role-card h3 {
                    margin: 0;
                    font-size: 24px;
                    font-weight: 950;
                    letter-spacing: -0.04em;
                }
                .mr-role-copy {
                    margin: 10px 0 0;
                    max-width: 520px;
                    color: inherit;
                    opacity: 0.74;
                    font-size: 15px;
                    line-height: 1.55;
                    font-weight: 650;
                }

                .mr-role-card-light {
                    position: relative;
                    overflow: hidden;
                    background:
                        linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
                    border-color: #dbeafe;
                    box-shadow: 0 18px 44px rgba(15, 23, 42, 0.045);
                }

                .mr-role-card-light::before {
                    content: "";
                    position: absolute;
                    inset: 0 0 auto 0;
                    height: 3px;
                    background: linear-gradient(90deg, #60a5fa 0%, #2563eb 100%);
                    opacity: 0.82;
                }
                .mr-role-list {
                    margin: 22px 0 0;
                    padding: 0;
                    list-style: none;
                    display: grid;
                    gap: 10px;
                }

                .mr-role-list li {
                    color: inherit;
                    opacity: 0.9;
                    font-size: 15px;
                    line-height: 1.45;
                }

                .mr-industry-tags {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: center;
                    gap: 10px;
                    margin-top: 34px;
                }

                .mr-tag {
                    padding: 9px 16px;
                    background: #f1f5f9;
                    border: 1px solid #e2e8f0;
                    border-radius: 999px;
                    font-size: 14px;
                    font-weight: 750;
                    color: #475569;
                }

             .mr-trust-grid {
                    margin: 38px auto 0;
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 14px;
                    max-width: 1120px;
                }

                .mr-trust-point {
                    position: relative;
                    display: flex;
                    align-items: flex-start;
                    gap: 10px;
                    border-radius: 16px;
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    padding: 16px;
                    color: #334155;
                    font-size: 14px;
                    font-weight: 800;
                }

                .mr-trust-point::before {
                    content: "";
                    width: 18px;
                    height: 18px;
                    margin-top: 1px;
                    border-radius: 999px;
                    background: #ecfdf5;
                    border: 1px solid #bbf7d0;
                    flex: 0 0 auto;
                    box-shadow: inset 0 0 0 4px #ffffff;
                }

                .mr-trust-point::after {
                    content: "";
                    position: absolute;
                    left: 22px;
                    top: 21px;
                    width: 8px;
                    height: 4px;
                    border-left: 2px solid #16a34a;
                    border-bottom: 2px solid #16a34a;
                    transform: rotate(-45deg);
                }

                .mr-final-cta {
                    padding: 92px 24px;
                    background: #2563eb;
                    color: #ffffff;
                    text-align: center;
                }

                .mr-final-cta h2 {
                    margin: 0;
                    font-size: clamp(34px, 4vw, 48px);
                    font-weight: 950;
                    line-height: 1.08;
                    letter-spacing: -0.055em;
                }

                .mr-final-cta p {
                    margin: 16px auto 0;
                    max-width: 680px;
                    color: #dbeafe;
                    font-size: 17px;
                    line-height: 1.65;
                }

                .mr-final-cta .mr-button {
                    margin-top: 30px;
                    background: #ffffff;
                    color: #1d4ed8;
                    border: 1px solid #ffffff;
                }

                .mr-footer {
                    padding: 44px 24px;
                    text-align: center;
                    border-top: 1px solid #f1f5f9;
                    color: #94a3b8;
                    font-size: 14px;
                    background: #ffffff;
                }

                .mr-footer strong {
                    color: #0f172a;
                }

               @media (max-width: 760px) {
    .mr-header-inner {
        padding: 7px 14px;
    }

    .mr-brand-mark {
        width: 30px;
        height: 30px;
        border-radius: 9px;
        font-size: 11px;
    }

    .mr-brand-name {
        font-size: 15px;
    }
    .mr-nav {
        gap: 8px;
    }

    .mr-nav .mr-button {
        min-height: 38px;
        padding: 0 12px;
        font-size: 13px;
    }

    .mr-brand-logo-wrap,
    .mr-brand-logo {
        width: 34px;
        height: 34px;
    }

    .mr-brand-name {
        font-size: 14px;
    }
    .mr-signin {
    display: inline-flex;
    font-size: 13px;
    font-weight: 850;
    white-space: nowrap;
}

   .mr-button {
    min-height: 34px;
    padding: 0 10px;
    font-size: 12px;
    border-radius: 9px;
}

  .mr-hero {
    padding: 36px 16px 30px;
}

.mr-hero-layout {
    display: block;
}

.mr-hero-content {
    text-align: center;
}

.mr-hero-visual {
    margin-top: 28px;
}

.mr-hero-image-frame {
    border-radius: 20px;
}

.mr-hero-title {
    margin-left: auto;
    margin-right: auto;
}

.mr-hero-copy {
    margin-left: auto;
    margin-right: auto;
}

    .mr-eyebrow {
        font-size: 12px;
        padding: 6px 11px;
        margin-bottom: 16px;
    }

    .mr-hero-title {
        font-size: 34px;
        line-height: 1.06;
        letter-spacing: -0.045em;
        margin-bottom: 18px;
    }

    .mr-hero-copy {
        font-size: 15px;
        line-height: 1.5;
        margin-bottom: 22px;
    }

    .mr-hero-actions {
        gap: 10px;
    }

    .mr-hero-actions .mr-button {
        flex: 1 1 100%;
    }

    .mr-hero-note {
        margin-top: 14px;
        font-size: 13px;
        line-height: 1.4;
    }
      .mr-hero-benefits {
          margin: 18px auto 0;
          grid-template-columns: 1fr;
          max-width: 360px;
          gap: 8px;
      }

      .mr-hero-benefit {
          min-height: 32px;
          padding: 0 11px;
          font-size: 12px;
      } 
    .mr-section {
        padding: 36px 16px;
    }

    .mr-hero + .mr-section {
        padding-top: 30px;
    }

    .mr-section-title {
        font-size: 25px;
        line-height: 1.12;
        letter-spacing: -0.035em;
    }

    .mr-section-copy {
        margin-top: 10px;
        font-size: 14px;
        line-height: 1.5;
    }

    .mr-card-grid {
        margin-top: 26px;
        gap: 14px;
    }

    .mr-card {
        padding: 17px;
        border-radius: 16px;
    }

    .mr-card-title {
        font-size: 17px;
        line-height: 1.22;
    }

    .mr-card-text {
        margin-top: 8px;
        font-size: 13px;
        line-height: 1.48;
    }

    .mr-card-kicker {
        margin-bottom: 8px;
        font-size: 12px;
    }
    .mr-problem-card {
        min-height: 0;
        padding: 18px;
    }

    .mr-problem-number {
        top: 17px;
        right: 18px;
        font-size: 12px;
    }
    .mr-role-grid {
        grid-template-columns: 1fr;
        gap: 14px;
        margin-top: 26px;
    }

    .mr-role-card {
        padding: 20px;
        border-radius: 18px;
    }

    .mr-role-card h3 {
        font-size: 21px;
    }

    .mr-role-list {
        margin-top: 16px;
        gap: 8px;
    }

    .mr-role-list li {
        font-size: 14px;
        line-height: 1.4;
    }

    .mr-industry-tags {
        margin-top: 26px;
        gap: 9px;
    }

    .mr-tag {
        padding: 8px 13px;
        font-size: 13px;
    }

   .mr-trust-grid {
    margin-top: 24px;
    grid-template-columns: 1fr;
    gap: 10px;
  }

    .mr-trust-point {
        padding: 13px;
        font-size: 13px;
        line-height: 1.4;
    }

    .mr-final-cta {
        padding: 54px 16px;
    }

    .mr-final-cta p {
        font-size: 15px;
        line-height: 1.5;
    }

    .mr-footer {
        padding: 34px 16px;
    }
            .mr-workflow {
        padding-top: 46px;
        padding-bottom: 46px;
    }

    .mr-workflow .mr-card-grid {
        margin-top: 28px;
        gap: 14px;
    }

    .mr-workflow-card {
        padding: 18px;
        border-radius: 17px;
    }

    .mr-workflow-card .mr-card-title {
        font-size: 18px;
    }

    .mr-workflow-card .mr-card-text {
        font-size: 13px;
        line-height: 1.5;
    }
            .mr-header {
        position: sticky;
        top: 0;
    }

    .mr-section {
        scroll-margin-top: 68px;
    }

    .mr-final-cta {
        scroll-margin-top: 68px;
    }
            .mr-section-soft .mr-card-grid {
        margin-top: 24px;
        gap: 12px;
    }

    .mr-section-soft .mr-card {
        padding: 16px;
        border-radius: 15px;
    }

    .mr-section-soft .mr-card-title {
        font-size: 16px;
        line-height: 1.22;
    }

    .mr-section-soft .mr-card-text {
        margin-top: 7px;
        font-size: 13px;
        line-height: 1.44;
    }
        .mr-workflow-grid {
    grid-template-columns: 1fr;
    }
        .mr-hero-image-frame {
        min-height: 0;
        border-radius: 20px;
    }

    .mr-hero-image {
        min-height: 0;
        height: auto;
        object-fit: contain;
        transform: none;
    }
    .mr-brand-name {
    display: none;
    }
    }
            `}</style>

      <header className="mr-header">
        <div className="mr-header-inner">
          <Link href="/" className="mr-brand">
            <span className="mr-brand-logo-wrap">
              <img
                src="/brand/manosremotas-icon-192.png"
                alt=""
                className="mr-brand-logo"
              />
            </span>
            <span className="mr-brand-name">ManosRemotas</span>
          </Link>

          <nav className="mr-nav" aria-label="Main navigation">

            <Link href="/auth" className="mr-signin">
              {content.ui.signIn}
            </Link>
            <a href={requestAccessHref} className="mr-button mr-button-primary">
              {content.ui.requestEarlyAccess}
            </a>
          </nav>
        </div>
      </header>

      <section className="mr-hero">
        <div className="mr-container">
          <div className="mr-hero-layout">
            <div className="mr-hero-content">
              <div className="mr-eyebrow">
                <span className="mr-eyebrow-dot" />
                {content.ui.eyebrow}
              </div>

              <h1 className="mr-hero-title">{content.ui.heroTitle}</h1>

              <p className="mr-hero-copy">{content.ui.heroCopy}</p>

              <div className="mr-hero-actions">
                <a href={requestAccessHref} className="mr-button mr-button-primary">
                  {content.ui.requestEarlyAccess}
                </a>
                <a href="#how-it-works" className="mr-button mr-button-secondary">
                  {lang === "es" ? "Ver cómo funciona" : "See how it works"}
                </a>
              </div>

              {lang !== "en" ? <div className="mr-hero-note">{content.ui.heroNote}</div> : null}
              {lang === "en" ? (
                <div className="mr-hero-benefits" aria-label="ManosRemotas benefits">
                  {landingContent.en.ui.heroBenefits.map((benefit) => (
                    <div key={benefit} className="mr-hero-benefit">
                      {benefit}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mr-hero-visual" aria-hidden="true">
              <div className="mr-hero-image-frame">
                <img
                  className="mr-hero-image"
                  src="/landing/manosremotas-hero-workflow.png"
                  alt=""
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mr-section mr-problem-section">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.problemTitle}</h2>
            <p className="mr-section-copy">{content.ui.problemCopy}</p>
          </div>

          <div className="mr-card-grid mr-problem-grid">
            {content.problemCards.map((card, index) => (
              <article key={card.title} className="mr-card mr-problem-card">
                <div className="mr-problem-number">
                  {String(index + 1).padStart(2, "0")}
                </div>

                <span
                  className={`mr-card-icon mr-icon-warning mr-icon-${card.icon}`}
                  aria-hidden="true"
                />
                <h3 className="mr-card-title">{card.title}</h3>
                <p className="mr-card-text">{card.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mr-section mr-workflow">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.workflowTitle}</h2>
            <p className="mr-section-copy">{content.ui.workflowCopy}</p>
          </div>

          <div className="mr-card-grid mr-workflow-grid">
            {content.workflowSteps.map((step, index) => (
              <article key={step.title} className="mr-card mr-workflow-card">
                <span
                  className={`mr-card-icon mr-icon-${step.icon}`}
                  aria-hidden="true"
                />
                <div className="mr-card-kicker">
                  {String(index + 1).padStart(2, "0")}
                </div>
                <h3 className="mr-card-title">{step.title}</h3>
                <p className="mr-card-text">{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mr-section">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.rolesTitle}</h2>
          </div>

          <div className="mr-role-grid">
            <article className="mr-role-card mr-role-card-dark">
              <h3>{content.ui.ownersTitle}</h3>
              {lang === "en" ? (
                <p className="mr-role-copy">{landingContent.en.ui.ownersCopy}</p>
              ) : null}
              <ul className="mr-role-list">
                {content.ui.ownersItems.map((item) => (
                  <li key={item}>✓ {item}</li>
                ))}
              </ul>
            </article>

            <article className="mr-role-card mr-role-card-light">
              <h3>{content.ui.techniciansTitle}</h3>
              {lang === "en" ? (
                <p className="mr-role-copy">{landingContent.en.ui.techniciansCopy}</p>
              ) : null}
              <ul className="mr-role-list">
                {content.ui.techniciansItems.map((item) => (
                  <li key={item}>✓ {item}</li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="mr-section mr-section-soft mr-features-section">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.featuresTitle}</h2>
            <p className="mr-section-copy">{content.ui.featuresCopy}</p>
          </div>

          <div className="mr-card-grid mr-features-grid">
            {content.features.map((feature) => (
              <article key={feature.title} className="mr-card mr-feature-card">
                <span
                  className={`mr-card-icon mr-icon-${feature.icon}`}
                  aria-hidden="true"
                />
                <h3 className="mr-card-title">{feature.title}</h3>
                <p className="mr-card-text">{feature.detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mr-section">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.industriesTitle}</h2>
            <p className="mr-section-copy">{content.ui.industriesCopy}</p>
          </div>

          <div className="mr-industry-tags">
            {content.industries.map((industry) => (
              <span key={industry} className="mr-tag">
                {industry}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mr-section mr-section-soft">
        <div className="mr-container">
          <div className="mr-section-heading">
            <h2 className="mr-section-title">{content.ui.trustTitle}</h2>
            <p className="mr-section-copy">{content.ui.trustCopy}</p>
          </div>

          <div className="mr-trust-grid">
            {content.trustPoints.map((point) => (
              <div key={point} className="mr-trust-point">
                {point}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="request-access" className="mr-final-cta">
        <div className="mr-container">
          <h2>{content.ui.finalCtaTitle}</h2>
          <p>{content.ui.finalCtaCopy}</p>

          <a href={requestAccessHref} className="mr-button">
            {content.ui.requestEarlyAccess}
          </a>
        </div>
      </section>

      <footer className="mr-footer">
        <div className="mr-container">
          <strong>ManosRemotas</strong>
          <p>{content.ui.footerCopy}</p>
          <p>{content.ui.footerRights}</p>
        </div>
      </footer>
    </main>
  );
}
