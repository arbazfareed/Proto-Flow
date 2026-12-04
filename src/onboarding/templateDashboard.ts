import type { Project, Widget } from "../project/schema";
import {
  avatar,
  badge,
  bar,
  C,
  copy,
  createStarterFlow,
  DARK,
  icon,
  make,
  panel,
  presetById,
  primaryButton,
  rule,
  strong,
  title,
  type StarterLink,
  type StarterScreenSpec,
} from "./templateKit";

const CARD = { fill: DARK.card, stroke: null, strokeWidth: 0, cornerRadius: 16 } as const;
const MAIN = 280;
const MAIN_WIDTH = 1120;

const ORDERS = [
  { Order: "#1042", Customer: "Alex Morgan", Status: "Paid", Amount: "$248.00", Date: "Today" },
  { Order: "#1041", Customer: "Sam Rivera", Status: "Paid", Amount: "$96.00", Date: "Today" },
  { Order: "#1040", Customer: "Taylor Kim", Status: "Pending", Amount: "$142.50", Date: "Yesterday" },
  { Order: "#1039", Customer: "Jo Park", Status: "Refunded", Amount: "$32.00", Date: "Yesterday" },
  { Order: "#1038", Customer: "Priya Nair", Status: "Paid", Amount: "$310.00", Date: "Mon" },
  { Order: "#1037", Customer: "Luis Ortega", Status: "Paid", Amount: "$78.00", Date: "Mon" },
  { Order: "#1036", Customer: "Mei Chen", Status: "Pending", Amount: "$54.20", Date: "Sun" },
  { Order: "#1035", Customer: "Noah Adams", Status: "Paid", Amount: "$189.00", Date: "Sun" },
  { Order: "#1034", Customer: "Ava Brown", Status: "Paid", Amount: "$64.00", Date: "Sat" },
  { Order: "#1033", Customer: "Ethan Cole", Status: "Refunded", Amount: "$120.00", Date: "Sat" },
  { Order: "#1032", Customer: "Zoe Martin", Status: "Paid", Amount: "$215.00", Date: "Fri" },
  { Order: "#1031", Customer: "Omar Haddad", Status: "Paid", Amount: "$88.00", Date: "Fri" },
  { Order: "#1030", Customer: "Lena Fischer", Status: "Pending", Amount: "$47.50", Date: "Fri" },
  { Order: "#1029", Customer: "Kai Tanaka", Status: "Paid", Amount: "$132.00", Date: "Thu" },
];

const CUSTOMERS = [
  { Customer: "Alex Morgan", Email: "alex.morgan@example.com", Plan: "Member", Orders: "12", Spent: "$1,840" },
  { Customer: "Priya Nair", Email: "priya.nair@example.com", Plan: "Member", Orders: "9", Spent: "$1,420" },
  { Customer: "Sam Rivera", Email: "sam.rivera@example.com", Plan: "Guest", Orders: "3", Spent: "$310" },
  { Customer: "Taylor Kim", Email: "taylor.kim@example.com", Plan: "Member", Orders: "7", Spent: "$980" },
  { Customer: "Jo Park", Email: "jo.park@example.com", Plan: "Guest", Orders: "1", Spent: "$32" },
  { Customer: "Luis Ortega", Email: "luis.ortega@example.com", Plan: "Member", Orders: "5", Spent: "$640" },
  { Customer: "Mei Chen", Email: "mei.chen@example.com", Plan: "Member", Orders: "4", Spent: "$505" },
  { Customer: "Noah Adams", Email: "noah.adams@example.com", Plan: "Guest", Orders: "2", Spent: "$189" },
];

/** The page background, the side menu and the profile chip, shared by every screen. */
function shell(active: string): Widget[] {
  const items: Array<[string, string]> = [["Dashboard", "LayoutDashboard"], ["Orders", "ShoppingBag"], ["Customers", "Users"], ["Revenue", "TrendingUp"], ["Settings", "Settings"]];
  const widgets: Widget[] = [
    panel("Page", 0, 0, 1440, 900, { fill: DARK.page, stroke: null, radius: 0 }),
    panel("Side menu", 0, 0, 240, 900, { fill: DARK.side, stroke: null, radius: 0 }),
    panel("Logo mark", 28, 30, 30, 30, { fill: C.brand, stroke: null, radius: 9 }),
    strong("Forma admin", 70, 33, 150, 20, DARK.text),
  ];
  items.forEach(([label, iconName], index) => {
    const y = 110 + index * 52;
    const selected = label === active;
    if (selected) widgets.push(panel(`${label} (current)`, 16, y - 8, 208, 44, { fill: "#2a2450", stroke: null, radius: 12 }));
    widgets.push(icon(iconName, 34, y + 2, 20, selected ? DARK.accent : DARK.faint));
    widgets.push(strong(label, 68, y + 3, 150, 15, selected ? DARK.text : DARK.muted));
  });
  widgets.push(
    rule(24, 800, 192, DARK.line),
    avatar("AM", 28, 822, 40, C.brand),
    strong("Alex Morgan", 80, 825, 140, 14, DARK.text),
    copy("Store owner", 80, 846, 140, 18, 12, DARK.faint),
  );
  return widgets;
}

function header(heading: string, sub: string): Widget[] {
  return [title(heading, MAIN, 34, 700, 40, 30, DARK.text), copy(sub, MAIN, 78, 700, 24, 15, DARK.muted)];
}

/** The way back to the first screen, in the same place on every other screen. */
function backToOverview() {
  return make("button", "Back to overview", MAIN + MAIN_WIDTH - 190, 30, 190, 44, { label: "Back to overview", fontSize: 15, fontWeight: "bold" }, { fill: DARK.card, stroke: DARK.accent, strokeWidth: 1.5, cornerRadius: 10 });
}

function topProducts(x: number, y: number, width: number): Widget[] {
  const rows: Array<[string, string, number, string]> = [["Ceramic table lamp", "42%", 84, C.brand], ["Linen throw", "27%", 54, "#4f8df0"], ["Oak side table", "18%", 36, C.good], ["Wool rug", "13%", 26, "#d9822b"]];
  return [
    panel("Top products", x, y, width, 300, CARD),
    strong("Top products", x + 24, y + 22, 240, 16, DARK.text),
    ...rows.flatMap(([name, share, percent, color], index) => [
      copy(name, x + 24, y + 70 + index * 54, width - 120, 20, 14, DARK.muted),
      strong(share, x + width - 80, y + 69 + index * 54, 56, 14, DARK.text, "right"),
      ...bar(x + 24, y + 98 + index * 54, width - 48, percent, color, DARK.line, 6),
    ]),
  ];
}

export function createDashboardProject(project: Project): Project {
  const device = presetById("desktop-1440-900");

  // 1. Dashboard
  const revenueCard = make("metric-card", "Revenue", MAIN, 128, 352, 132, { label: "Total revenue", value: "$24,800", trend: "+12.8%" }, CARD);
  const ordersCard = make("metric-card", "Orders", MAIN + 384, 128, 352, 132, { label: "Orders this month", value: "1,284", trend: "+8.2%" }, CARD);
  const chart = make("chart", "Weekly activity", MAIN, 284, 680, 300, { chartType: "line", values: [32, 45, 38, 62, 55, 78, 64, 88] }, CARD);
  const recent = make("table", "Recent orders", MAIN, 608, MAIN_WIDTH, 260, { columns: ["Order", "Customer", "Status", "Amount"], rows: ORDERS.slice(0, 6) }, CARD);
  const viewCustomers = primaryButton("View customers", MAIN + MAIN_WIDTH - 190, 30, 190, 44);
  const dashboard: StarterScreenSpec = {
    key: "dashboard",
    name: "Dashboard",
    device,
    widgets: [
      ...shell("Dashboard"),
      ...header("Overview", "Here is what is happening with your shop today."),
      viewCustomers,
      revenueCard,
      ordersCard,
      panel("Monthly goal", MAIN + 768, 128, 352, 132, CARD),
      copy("Monthly goal", MAIN + 792, 148, 200, 18, 13, DARK.muted),
      strong("$30,000", MAIN + 792, 172, 200, 28, DARK.text),
      ...bar(MAIN + 792, 214, 304, 83, C.brand, DARK.line, 8),
      copy("83% reached", MAIN + 792, 230, 200, 18, 12, DARK.faint),
      chart,
      ...topProducts(MAIN + 712, 284, 408),
      recent,
    ],
  };

  // 2. Revenue
  const revenueBack = backToOverview();
  const stats: Array<[string, string, string]> = [["This month", "$24,800", "+12.8%"], ["Average order", "$19.31", "+3.1%"], ["Refund rate", "0.6%", "-0.2%"]];
  const revenue: StarterScreenSpec = {
    key: "revenue",
    name: "Revenue",
    device,
    widgets: [
      ...shell("Revenue"),
      ...header("Revenue", "How much you earned, week by week."),
      revenueBack,
      ...stats.flatMap(([label, value, change], index) => [
        panel(label, MAIN + index * 384, 128, 352, 130, CARD),
        copy(label, MAIN + index * 384 + 24, 148, 300, 20, 14, DARK.muted),
        strong(value, MAIN + index * 384 + 24, 178, 300, 30, DARK.text),
        strong(change, MAIN + index * 384 + 24, 224, 300, 14, change.startsWith("-") ? "#e07a8d" : "#4fd1a1"),
      ]),
      make("chart", "Revenue by week", MAIN, 290, MAIN_WIDTH, 400, { chartType: "line", values: [48, 52, 61, 58, 72, 80, 76, 94] }, CARD),
      copy("Figures are in US dollars and include tax and shipping.", MAIN, 716, 700, 20, 13, DARK.faint),
    ],
  };

  // 3. Orders
  const ordersBack = backToOverview();
  const orders: StarterScreenSpec = {
    key: "orders",
    name: "Orders",
    device,
    widgets: [
      ...shell("Orders"),
      ...header("Orders", "Every order from the last 30 days."),
      ordersBack,
      badge("All 128", MAIN, 124, 80, "#2a2450"),
      badge("Paid 96", MAIN + 92, 124, 80, "#16382f"),
      badge("Pending 24", MAIN + 184, 124, 100, "#44331a"),
      badge("Refunded 8", MAIN + 296, 124, 100, "#44212a"),
      make("table", "All orders", MAIN, 176, MAIN_WIDTH, 470, { columns: ["Order", "Customer", "Status", "Amount", "Date"], rows: ORDERS }, CARD),
      copy("Showing 1 to 14 of 128 orders", MAIN, 670, 400, 20, 13, DARK.faint),
    ],
  };

  // 4. Customers
  const customersBack = backToOverview();
  const customers: StarterScreenSpec = {
    key: "customers",
    name: "Customers",
    device,
    widgets: [
      ...shell("Customers"),
      ...header("Customers", "The people who shop with you."),
      customersBack,
      ...([["Total customers", "2,418", "+4.2%"], ["New this month", "186", "+9.8%"], ["Repeat rate", "38%", "+1.4%"]] as const).flatMap(([label, value, change], index) => [
        panel(label, MAIN + index * 384, 128, 352, 130, CARD),
        copy(label, MAIN + index * 384 + 24, 148, 300, 20, 14, DARK.muted),
        strong(value, MAIN + index * 384 + 24, 178, 300, 30, DARK.text),
        strong(change, MAIN + index * 384 + 24, 224, 300, 14, "#4fd1a1"),
      ]),
      make("table", "All customers", MAIN, 290, MAIN_WIDTH, 330, { columns: ["Customer", "Email", "Plan", "Orders", "Spent"], rows: CUSTOMERS }, CARD),
    ],
  };

  const links: StarterLink[] = [
    { from: "dashboard", widget: revenueCard, go: "revenue" },
    { from: "dashboard", widget: ordersCard, go: "orders" },
    { from: "dashboard", widget: viewCustomers, go: "customers" },
    { from: "revenue", widget: revenueBack, go: "dashboard" },
    { from: "orders", widget: ordersBack, go: "dashboard" },
    { from: "customers", widget: customersBack, go: "dashboard" },
  ];
  return createStarterFlow(project, "Dashboard", [dashboard, revenue, orders, customers], links);
}
