import type { StarterTemplateId } from "./templates";

export const TEMPLATE_LABELS: Record<
  StarterTemplateId,
  { title: string; detail: string; category: string; icon: string }
> = {
  blank: { title: "Blank project", detail: "A clean canvas for your own idea.", category: "STARTER", icon: "blank" },
  "mobile-app": { title: "Mobile app", detail: "A thumb-friendly mobile app layout.", category: "MOBILE", icon: "mobile" },
  dashboard: { title: "Dashboard", detail: "KPI cards, activity, and a chart layout.", category: "ANALYTICS", icon: "dashboard" },
  "landing-page": { title: "Landing page", detail: "An editorial hero with a clear call to action.", category: "MARKETING", icon: "landing" },
  "form-flow": { title: "Form flow", detail: "A two-step sign-up with connected states.", category: "WORKFLOW", icon: "form" },
  "data-table": { title: "Data table", detail: "Sample records, status, and row actions.", category: "DATA", icon: "table" },
  "responsive-web": { title: "Responsive web", detail: "One layout across desktop, tablet, and mobile.", category: "RESPONSIVE", icon: "responsive" },
  login: { title: "Sign in", detail: "A focused account-access screen, ready to edit.", category: "ACCOUNT", icon: "login" },
  storefront: { title: "Storefront", detail: "Product details with a working cart flow.", category: "COMMERCE", icon: "storefront" },
};
