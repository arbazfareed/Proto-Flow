import { DEFAULT_DEVICE_PRESET, DEVICE_PRESETS, toScreenDevice } from "../devices/catalog";
import type { DevicePreset } from "../devices/types";
import { createDefaultBreakpoints } from "../project/responsive";
import { createEmptyProject, parseProject } from "../project/schema";
import type { Project, Screen, Widget } from "../project/schema";

export const STARTER_TEMPLATE_IDS = [
  "blank",
  "mobile-app",
  "dashboard",
  "landing-page",
  "form-flow",
  "data-table",
  "responsive-web",
  "login",
  "storefront",
] as const;

export type StarterTemplateId = (typeof STARTER_TEMPLATE_IDS)[number];

function widget(
  type: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  props: Record<string, unknown> = {},
  style: Widget["style"] = ["text", "heading", "paragraph", "label", "link"].includes(type)
    ? { fill: "#e9e9ec", fillOpacity: 1, stroke: null, strokeWidth: 0 }
    : {},
): Widget {
  return {
    id: crypto.randomUUID(),
    type,
    name: label,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 0,
    style,
    props: { label, ...props },
  };
}

function text(
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize = 22,
  color = "#20222b",
) {
  return widget(
    "heading",
    label,
    x,
    y,
    width,
    height,
    { text: label, fontFamily: "Arial", fontSize, fontWeight: "bold", align: "left", lineHeight: 1.2 },
    { fill: color, fillOpacity: 1, stroke: null, strokeWidth: 0 },
  );
}

function bodyText(
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color = "#5c6472",
  fontSize = 14,
) {
  return widget(
    "text",
    label,
    x,
    y,
    width,
    height,
    { text: label, fontFamily: "Arial", fontSize, fontWeight: "normal", align: "left", lineHeight: 1.4 },
    { fill: color, fillOpacity: 1, stroke: null, strokeWidth: 0 },
  );
}

function surface(label: string, x: number, y: number, width: number, height: number, fill = "#20222b") {
  return widget(
    "rectangle",
    label,
    x,
    y,
    width,
    height,
    { label },
    { fill, fillOpacity: 1, stroke: "#343743", strokeWidth: 1, cornerRadius: 12 },
  );
}

function button(label: string, x: number, y: number, width = 150) {
  return widget(
    "button",
    label,
    x,
    y,
    width,
    44,
    { label },
    { fill: "#7758d7", fillOpacity: 1, stroke: null, strokeWidth: 0, cornerRadius: 8 },
  );
}

function presetById(id: string): DevicePreset {
  const preset = DEVICE_PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`The required starter device "${id}" is unavailable.`);
  return preset;
}

/** A screen of a starter flow. `key` is only used to link screens together while the project is built. */
interface StarterScreenSpec {
  key: string;
  name: string;
  device: DevicePreset;
  widgets: Widget[];
  /** The first widget gets mobile and tablet layouts, so the breakpoint switcher shows something. */
  responsive?: boolean;
}

/**
 * What a click does (B42): go to another screen, go back, or show another state of a panel.
 * The widget is one that is already on the screen it is listed under.
 */
type StarterLink =
  | { from: string; widget: Widget; go: string }
  | { from: string; widget: Widget; back: true }
  | { from: string; widget: Widget; panel: Widget; state: string };

function createStarterFlow(
  project: Project,
  projectName: string,
  specs: StarterScreenSpec[],
  links: StarterLink[] = [],
): Project {
  const ids = new Map(specs.map((spec) => [spec.key, crypto.randomUUID()]));
  const idOf = (key: string): string => {
    const id = ids.get(key);
    if (!id) throw new Error(`The starter flow has no screen "${key}".`);
    return id;
  };
  const screens: Screen[] = specs.map((spec) => {
    const touch = spec.device.category === "phone" || spec.device.category === "tablet";
    return {
      ...project.screens[0],
      id: idOf(spec.key),
      name: spec.name,
      device: toScreenDevice(spec.device),
      inputMode: touch ? "both" : "mouse",
      breakpoints: createDefaultBreakpoints(spec.device.viewport.width, spec.device.viewport.height),
      widgets: spec.responsive
        ? spec.widgets.map((item, index) => index === 0
          ? {
              ...item,
              overrides: {
                mobile: { width: Math.min(item.width, 340), x: 24 },
                tablet: { width: Math.min(item.width, 640), x: 48 },
              },
            }
          : item)
        : spec.widgets,
      interactionRules: [],
    };
  });
  for (const link of links) {
    const index = specs.findIndex((spec) => spec.key === link.from);
    if (index === -1) throw new Error(`The starter flow has no screen "${link.from}".`);
    const touch = screens[index].inputMode === "both";
    const transition = touch ? { transition: "slide-left" as const, duration: 250 } : { transition: "fade" as const, duration: 200 };
    const action = "go" in link
      ? { type: "navigate", target: idOf(link.go), ...transition }
      : "back" in link
        ? { type: "goBack", target: "previous" }
        : { type: "setPanelState", target: link.panel.id, stateId: link.state };
    screens[index].interactionRules.push({
      id: crypto.randomUUID(),
      widgetId: link.widget.id,
      // A click rule runs for a mouse, a pen and a touch. A tap rule would ignore a mouse in the preview.
      event: "onClick",
      conditionMode: "all",
      conditions: [],
      actions: [action],
    });
  }
  return parseProject({
    ...project,
    name: projectName,
    screens,
    startScreenId: screens[0].id,
  });
}

/** A grey button for the second choice on a screen, such as Back or Cancel. */
function quietButton(label: string, x: number, y: number, width = 150) {
  return widget(
    "button",
    label,
    x,
    y,
    width,
    44,
    { label },
    { fill: "#343743", fillOpacity: 1, stroke: null, strokeWidth: 0, cornerRadius: 8 },
  );
}

function field(label: string, placeholder: string, x: number, y: number, width: number, type?: string) {
  return widget("input", label, x, y, width, 48, { label, placeholder, ...(type ? { type } : {}) });
}

export function createStarterProject(templateId: StarterTemplateId): Project {
  const project = createEmptyProject();
  switch (templateId) {
    case "blank":
      return project;
    case "mobile-app": {
      const phone = presetById("iphone-15");
      const getStarted = button("Get started", 24, 394, 345);
      const todayCard = widget("card", "Today", 24, 208, 345, 160, { label: "Today", subtitle: "3 things on your list" });
      const addTask = button("Add a task", 24, 360, 345);
      const back = quietButton("Back", 24, 424, 345);
      const saveTask = button("Save task", 24, 330, 345);
      const cancel = quietButton("Cancel", 24, 394, 345);
      const backToList = button("Back to today's list", 24, 340, 345);
      return createStarterFlow(project, "Mobile app", [
        {
          key: "home",
          name: "Mobile app",
          device: phone,
          widgets: [
            text("Good morning", 28, 92, 330, 42, 28),
            text("Your day, at a glance.", 28, 146, 330, 28, 16),
            todayCard,
            getStarted,
            widget("bottom-nav", "Home", 24, 760, 345, 60, { label: "Home" }),
          ],
        },
        {
          key: "list",
          name: "Today's list",
          device: phone,
          widgets: [
            text("Today", 28, 92, 330, 42, 28),
            bodyText("3 things on your list", 28, 146, 330, 28, "#5c6472", 16),
            widget("checkbox", "Reply to Sam", 28, 206, 337, 28, { label: "Reply to Sam" }),
            widget("checkbox", "Review the new designs", 28, 252, 337, 28, { label: "Review the new designs" }),
            widget("checkbox", "Book flights", 28, 298, 337, 28, { label: "Book flights" }),
            addTask,
            back,
          ],
        },
        {
          key: "new",
          name: "New task",
          device: phone,
          widgets: [
            text("New task", 28, 92, 330, 42, 28),
            field("Task name", "What needs doing?", 28, 160, 337),
            field("Notes", "Anything to remember", 28, 236, 337),
            saveTask,
            cancel,
          ],
        },
        {
          key: "saved",
          name: "Task added",
          device: phone,
          widgets: [
            text("Task added", 28, 220, 337, 42, 28),
            bodyText("It’s on your list for today.", 28, 274, 337, 28, "#5c6472", 16),
            backToList,
          ],
        },
      ], [
        { from: "home", widget: getStarted, go: "list" },
        { from: "home", widget: todayCard, go: "list" },
        { from: "list", widget: addTask, go: "new" },
        { from: "list", widget: back, back: true },
        { from: "new", widget: saveTask, go: "saved" },
        { from: "new", widget: cancel, back: true },
        { from: "saved", widget: backToList, go: "list" },
      ]);
    }
    case "dashboard": {
      const desktop = presetById("desktop-1440-900");
      const revenueCard = widget("metric-card", "Revenue", 48, 132, 300, 138, { label: "Total revenue", value: "$24,800", trend: "+12.8%" });
      const ordersCard = widget("metric-card", "Orders", 370, 132, 300, 138, { label: "Orders this month", value: "1,284", trend: "+8.2%" });
      const viewCustomers = button("View customers", 1198, 34, 150);
      const revenueBack = quietButton("Back to overview", 48, 690, 200);
      const ordersBack = quietButton("Back to overview", 48, 690, 200);
      const customersBack = quietButton("Back to overview", 48, 690, 200);
      return createStarterFlow(project, "Dashboard", [
        {
          key: "overview",
          name: "Dashboard",
          device: desktop,
          widgets: [
            text("Overview", 48, 34, 500, 44, 30),
            bodyText("Here’s what’s happening with your workspace today.", 48, 80, 650, 24),
            revenueCard,
            ordersCard,
            widget("chart", "Weekly activity", 48, 298, 622, 350, { label: "Weekly activity" }),
            widget("table", "Recent activity", 698, 132, 650, 516, { label: "Recent activity" }),
            viewCustomers,
          ],
        },
        {
          key: "revenue",
          name: "Revenue",
          device: desktop,
          widgets: [
            text("Revenue", 48, 34, 500, 44, 30),
            bodyText("Total revenue this month, compared with last month.", 48, 80, 650, 24),
            widget("metric-card", "Total revenue", 48, 132, 300, 138, { label: "Total revenue", value: "$24,800", trend: "+12.8%" }),
            widget("metric-card", "Average order", 370, 132, 300, 138, { label: "Average order", value: "$19.31", trend: "+3.4%" }),
            widget("chart", "Revenue by week", 48, 298, 622, 350, { label: "Revenue by week" }),
            revenueBack,
          ],
        },
        {
          key: "orders",
          name: "Orders",
          device: desktop,
          widgets: [
            text("Orders", 48, 34, 500, 44, 30),
            bodyText("Every order placed this month.", 48, 80, 650, 24),
            widget("search", "Search orders", 48, 132, 410, 46, { label: "Search orders", placeholder: "Search by customer or order number" }),
            widget("table", "All orders", 48, 198, 1300, 450, { label: "All orders" }),
            ordersBack,
          ],
        },
        {
          key: "customers",
          name: "Customers",
          device: desktop,
          widgets: [
            text("Customers", 48, 34, 500, 44, 30),
            bodyText("Who is buying, and who is new.", 48, 80, 650, 24),
            widget("metric-card", "Active customers", 48, 132, 300, 138, { label: "Active customers", value: "1,092", trend: "+4.1%" }),
            widget("metric-card", "New this month", 370, 132, 300, 138, { label: "New this month", value: "138", trend: "+9.6%" }),
            widget("table", "Customer list", 48, 298, 1300, 350, { label: "Customer list" }),
            customersBack,
          ],
        },
      ], [
        { from: "overview", widget: revenueCard, go: "revenue" },
        { from: "overview", widget: ordersCard, go: "orders" },
        { from: "overview", widget: viewCustomers, go: "customers" },
        { from: "revenue", widget: revenueBack, go: "overview" },
        { from: "orders", widget: ordersBack, go: "overview" },
        { from: "customers", widget: customersBack, go: "overview" },
      ]);
    }
    case "landing-page": {
      const wide = presetById("desktop-1920-1080");
      const explore = button("Explore the product", 180, 432, 210);
      const seePricing = button("See pricing", 180, 660, 200);
      const featuresBack = quietButton("Back", 400, 660, 140);
      const starter = button("Choose Starter", 180, 640, 200);
      const team = button("Choose Team", 720, 640, 200);
      const business = button("Choose Business", 1260, 640, 200);
      const pricingBack = quietButton("Back", 180, 710, 140);
      const createAccount = button("Create account", 180, 400, 520);
      const signupBack = quietButton("Back to pricing", 180, 470, 520);
      const backHome = button("Back to home", 180, 440, 210);
      return createStarterFlow(project, "Landing page", [
        {
          key: "landing",
          name: "Landing page",
          device: wide,
          widgets: [
            text("Build something\nremarkable.", 180, 170, 720, 140, 52),
            bodyText("A thoughtful place to bring your best ideas to life.", 180, 340, 620, 56, "#5c6472", 20),
            explore,
            widget("card", "Product preview", 1030, 170, 650, 540, { label: "Product preview" }),
          ],
        },
        {
          key: "features",
          name: "Features",
          device: wide,
          widgets: [
            text("Everything you need to ship", 180, 120, 1200, 70, 44),
            bodyText("Three ideas that keep your team moving.", 180, 210, 800, 36, "#5c6472", 20),
            widget("card", "Plan together", 180, 300, 480, 300, { label: "Plan together", subtitle: "Ideas, comments and decisions in one place." }),
            widget("card", "Prototype fast", 720, 300, 480, 300, { label: "Prototype fast", subtitle: "Drag, drop and link screens in minutes." }),
            widget("card", "Share instantly", 1260, 300, 480, 300, { label: "Share instantly", subtitle: "Send a link and get feedback the same day." }),
            seePricing,
            featuresBack,
          ],
        },
        {
          key: "pricing",
          name: "Pricing",
          device: wide,
          widgets: [
            text("Simple pricing", 180, 120, 1200, 70, 44),
            bodyText("Start free. Upgrade when your team grows.", 180, 210, 800, 36, "#5c6472", 20),
            widget("card", "Starter", 180, 300, 480, 300, { label: "Starter", subtitle: "Free for one person" }),
            widget("card", "Team", 720, 300, 480, 300, { label: "Team", subtitle: "$12 per person, per month" }),
            widget("card", "Business", 1260, 300, 480, 300, { label: "Business", subtitle: "$29 per person, per month" }),
            starter,
            team,
            business,
            pricingBack,
          ],
        },
        {
          key: "signup",
          name: "Sign up",
          device: wide,
          widgets: [
            text("Create your account", 180, 120, 1200, 70, 44),
            bodyText("It takes less than a minute.", 180, 200, 800, 36, "#5c6472", 20),
            field("Work email", "you@company.com", 180, 260, 520, "email"),
            field("Password", "Choose a password", 180, 330, 520, "password"),
            createAccount,
            signupBack,
          ],
        },
        {
          key: "welcome",
          name: "Welcome",
          device: wide,
          widgets: [
            text("You’re in. Welcome aboard.", 180, 300, 1200, 70, 44),
            bodyText("Check your inbox to confirm your email address.", 180, 390, 900, 36, "#5c6472", 20),
            backHome,
          ],
        },
      ], [
        { from: "landing", widget: explore, go: "features" },
        { from: "features", widget: seePricing, go: "pricing" },
        { from: "features", widget: featuresBack, back: true },
        { from: "pricing", widget: starter, go: "signup" },
        { from: "pricing", widget: team, go: "signup" },
        { from: "pricing", widget: business, go: "signup" },
        { from: "pricing", widget: pricingBack, back: true },
        { from: "signup", widget: createAccount, go: "welcome" },
        { from: "signup", widget: signupBack, back: true },
        { from: "welcome", widget: backHome, go: "landing" },
      ]);
    }
    case "form-flow": {
      const panelX = 670;
      const panelY = 106;
      const contentX = panelX + 28;
      const contentY = panelY + 24;
      const stepOne = widget("dynamic-panel", "Step 1: Details", panelX, panelY, 470, 560, {
        label: "Step 1: Details",
        color: "#a9afbd",
        activeStateId: "",
        states: [],
      }, { fill: "#20222b", fillOpacity: 1, stroke: "#343743", strokeWidth: 1, cornerRadius: 12 });
      const continueButton = button("Continue", contentX, contentY + 262, 410);
      const termsText = bodyText("By continuing, you agree to our Terms and Privacy Policy.", contentX, contentY + 326, 410, 34, "#81899a");
      const finishButton = button("Finish", contentX, contentY + 184, 410);
      const firstState = {
        id: crypto.randomUUID(),
        name: "Your details",
        widgets: [
          text("Create your account", contentX, contentY, 390, 40, 26, "#f2f1f8"),
          bodyText("Start with the basics. You can add the rest later.", contentX, contentY + 44, 410, 38, "#a9afbd"),
          widget("input", "Full name", contentX, contentY + 108, 410, 46, { label: "Full name", placeholder: "Alex Morgan" }),
          widget("input", "Email address", contentX, contentY + 182, 410, 46, { label: "Email address", placeholder: "you@example.com" }),
          continueButton,
          termsText,
        ],
      };
      const secondState = {
        id: crypto.randomUUID(),
        name: "Confirmation",
        widgets: [
          text("You're all set", contentX, contentY, 410, 42, 28, "#f2f1f8"),
          bodyText("Your account is ready. Review your details to finish.", contentX, contentY + 56, 410, 42, "#a9afbd", 16),
          finishButton,
        ],
      };
      const panel = {
        ...stepOne,
        props: {
          ...stepOne.props,
          states: [firstState, secondState],
          activeStateId: firstState.id,
        },
      };
      const startOver = button("Back to sign up", 300, 340, 220);
      const understand = button("I understand", 300, 330, 200);
      return createStarterFlow(project, "Form flow", [
        {
          key: "form",
          name: "Form flow",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            surface("Welcome panel", 300, 106, 320, 560, "#252335"),
            text("A simple sign-up flow", 300, 34, 840, 42, 28),
            text("Make room for\nwhat’s next.", 332, 202, 260, 100, 30, "#f2f1f8"),
            bodyText("A calmer way to turn your ideas into something real.", 332, 320, 252, 68, "#a9afbd"),
            widget("badge", "Step 1 of 2", 332, 440, 112, 30, {
              label: "STEP 1 OF 2",
              color: "#f2f1f8",
            }, { fill: "#44365e", fillOpacity: 1, stroke: "#5a487c", strokeWidth: 1, cornerRadius: 10 }),
            panel,
          ],
        },
        {
          key: "welcome",
          name: "Welcome",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Welcome to ProtoFlow", 300, 200, 840, 60, 40),
            bodyText("Your account is ready. Pick up where you left off.", 300, 280, 640, 30, "#5c6472", 18),
            startOver,
          ],
        },
        {
          key: "terms",
          name: "Terms and privacy",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Terms and privacy", 300, 60, 840, 42, 28),
            bodyText("These are sample terms for your prototype. Replace them with your own before you share it.", 300, 124, 700, 60, "#5c6472", 16),
            bodyText("We only use your details to create your account and to send you messages you asked for.", 300, 204, 700, 60, "#5c6472", 16),
            understand,
          ],
        },
      ], [
        { from: "form", widget: continueButton, panel, state: secondState.id },
        { from: "form", widget: finishButton, go: "welcome" },
        { from: "form", widget: termsText, go: "terms" },
        { from: "welcome", widget: startOver, go: "form" },
        { from: "terms", widget: understand, back: true },
      ]);
    }
    case "data-table": {
      const rowBackground = surface("Member row background", 8, 8, 1264, 56);
      const rowDivider = widget("rectangle", "Member row divider", 8, 71, 1264, 1, {
        label: "Member row divider",
      }, { fill: "#343743", fillOpacity: 1, stroke: null, strokeWidth: 0 });
      const row = widget("text", "Member name", 22, 16, 380, 28, {
        text: "{{item.name}}",
        fontFamily: "Arial",
        fontSize: 16,
        fontWeight: "bold",
        align: "left",
        lineHeight: 1.2,
      });
      const role = widget("text", "Member role", 420, 16, 380, 28, {
        text: "{{item.role}}",
        fontFamily: "Arial",
        fontSize: 14,
        fontWeight: "normal",
        align: "left",
        lineHeight: 1.2,
      });
      const status = widget("badge", "Member status", 1082, 15, 150, 30, {
        label: "{{item.status}}",
        color: "#f2f1f8",
      }, { fill: "#33445f", fillOpacity: 1, stroke: "#445a79", strokeWidth: 1, cornerRadius: 10 });
      const repeater = widget("repeater", "Team members", 80, 268, 1280, 216, {
        label: "Team members",
        rowTemplate: { widgets: [rowBackground, row, role, status, rowDivider] },
        dataset: [
          { name: "Alex Morgan", role: "Product designer", status: "Active" },
          { name: "Sam Rivera", role: "Frontend engineer", status: "Active" },
          { name: "Taylor Kim", role: "Product manager", status: "Invited" },
        ],
        layout: "vertical",
        gap: 0,
        rowHeight: 72,
        itemBinding: {},
      });
      const invite = button("Invite member", 1204, 152, 156);
      const send = button("Send invite", 80, 384, 200);
      const cancel = quietButton("Cancel", 300, 384, 140);
      const backToTeam = button("Back to team", 80, 152, 180);
      return createStarterFlow(project, "Data table", [
        {
          key: "team",
          name: "Data table",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Team", 80, 48, 500, 42, 28),
            bodyText("Manage access and keep your workspace in sync.", 80, 94, 590, 28),
            widget("search", "Search team members", 80, 152, 410, 46, {
              label: "Search members",
              placeholder: "Search by name or role",
            }),
            invite,
            surface("Table header", 80, 216, 1280, 52, "#292b36"),
            bodyText("NAME", 102, 232, 380, 20, "#9098a9"),
            bodyText("ROLE", 500, 232, 380, 20, "#9098a9"),
            bodyText("STATUS", 1162, 232, 150, 20, "#9098a9"),
            repeater,
          ],
        },
        {
          key: "invite",
          name: "Invite member",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Invite a member", 80, 48, 500, 42, 28),
            bodyText("They’ll get an email with a link to join your workspace.", 80, 94, 590, 28),
            field("Full name", "Jordan Lee", 80, 152, 420),
            field("Work email", "jordan@company.com", 80, 226, 420, "email"),
            field("Role", "e.g. Product designer", 80, 300, 420),
            send,
            cancel,
          ],
        },
        {
          key: "sent",
          name: "Invite sent",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Invitation sent", 80, 48, 500, 42, 28),
            bodyText("They’ll show as Invited until they join.", 80, 94, 590, 28),
            backToTeam,
          ],
        },
      ], [
        { from: "team", widget: invite, go: "invite" },
        { from: "invite", widget: send, go: "sent" },
        { from: "invite", widget: cancel, back: true },
        { from: "sent", widget: backToTeam, go: "team" },
      ]);
    }
    case "responsive-web": {
      const getStarted = button("Get started", 48, 230, 180);
      const contactUs = button("Contact us", 48, 490, 180);
      const featuresBack = quietButton("Back", 252, 490, 120);
      const send = button("Send message", 48, 300, 340);
      const contactBack = quietButton("Back", 48, 364, 340);
      const backHome = button("Back to home", 48, 230, 180);
      return createStarterFlow(project, "Responsive web", [
        {
          key: "home",
          name: "Responsive web",
          device: DEFAULT_DEVICE_PRESET,
          responsive: true,
          widgets: [
            text("One design. Every screen.", 48, 72, 900, 60, 38),
            bodyText("Switch breakpoints to explore your responsive layout.", 48, 152, 720, 40, "#5c6472", 18),
            getStarted,
            widget("card", "Flexible content", 48, 320, 420, 240, { label: "Flexible content" }),
          ],
        },
        {
          key: "features",
          name: "Features",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Built to adapt", 48, 72, 900, 60, 38),
            bodyText("Everything resizes with the screen.", 48, 152, 720, 40, "#5c6472", 18),
            widget("card", "Flexible layout", 48, 230, 380, 220, { label: "Flexible layout", subtitle: "Content flows to fit." }),
            widget("card", "Smart breakpoints", 452, 230, 380, 220, { label: "Smart breakpoints", subtitle: "Mobile, tablet and desktop." }),
            contactUs,
            featuresBack,
          ],
        },
        {
          key: "contact",
          name: "Contact",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Say hello", 48, 72, 900, 60, 38),
            field("Your name", "Alex Morgan", 48, 152, 340),
            field("Email address", "you@example.com", 48, 226, 340, "email"),
            send,
            contactBack,
          ],
        },
        {
          key: "thanks",
          name: "Thanks",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Thanks for getting in touch", 48, 72, 900, 60, 38),
            bodyText("We’ll reply within a day.", 48, 152, 720, 40, "#5c6472", 18),
            backHome,
          ],
        },
      ], [
        { from: "home", widget: getStarted, go: "features" },
        { from: "features", widget: contactUs, go: "contact" },
        { from: "features", widget: featuresBack, back: true },
        { from: "contact", widget: send, go: "thanks" },
        { from: "contact", widget: contactBack, back: true },
        { from: "thanks", widget: backHome, go: "home" },
      ]);
    }
    case "login": {
      const loginCard = surface("Sign in card", 705, 112, 420, 570, "#20222b");
      const forgot = widget("link", "Forgot password?", 939, 446, 146, 22, {
        text: "Forgot password?",
        fontFamily: "Arial",
        fontSize: 12,
        fontWeight: "normal",
        align: "right",
      }, { fill: "#bca9ff", fillOpacity: 1, stroke: null, strokeWidth: 0 });
      const signIn = button("Sign in", 745, 494, 340);
      const createLink = bodyText("New to ProtoFlow?  Create an account", 745, 566, 340, 28, "#bca9ff");
      const signOut = quietButton("Sign out", 1204, 48, 156);
      const sendReset = button("Send reset link", 440, 336, 420);
      const resetBack = quietButton("Back to sign in", 440, 400, 420);
      const checkBack = button("Back to sign in", 440, 280, 260);
      const createAccount = button("Create account", 440, 410, 420);
      const haveAccount = quietButton("I already have an account", 440, 474, 420);
      return createStarterFlow(project, "Sign in", [
        {
          key: "signin",
          name: "Sign in",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            surface("Brand panel", 315, 112, 330, 570, "#272337"),
            text("protoflow", 347, 154, 250, 36, 22, "#f2f1f8"),
            text("Your next\nbig idea starts here.", 347, 260, 270, 108, 30, "#f2f1f8"),
            bodyText("Sign in to pick up right where you left off.", 347, 390, 250, 58, "#a9afbd"),
            widget("badge", "Prototype faster", 347, 520, 160, 32, {
              label: "PROTOTYPE FASTER",
              color: "#e5d9ff",
            }, { fill: "#44365e", fillOpacity: 1, stroke: "#5a487c", strokeWidth: 1, cornerRadius: 10 }),
            loginCard,
            text("Welcome back", 745, 160, 340, 40, 28, "#f2f1f8"),
            bodyText("Enter your details to access your workspace.", 745, 208, 340, 46, "#a9afbd"),
            widget("input", "Email address", 745, 292, 340, 48, {
              label: "Email address",
              placeholder: "you@example.com",
              type: "email",
            }),
            widget("input", "Password", 745, 370, 340, 48, {
              label: "Password",
              placeholder: "Enter your password",
              type: "password",
            }),
            widget("checkbox", "Remember me", 745, 444, 150, 24, { label: "Remember me" }),
            forgot,
            signIn,
            createLink,
          ],
        },
        {
          key: "home",
          name: "Home",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Welcome back, Alex", 80, 48, 900, 44, 30),
            bodyText("Here’s what’s new in your workspace.", 80, 96, 650, 24),
            widget("metric-card", "Open projects", 80, 150, 300, 138, { label: "Open projects", value: "12", trend: "+2" }),
            widget("metric-card", "Shared with you", 402, 150, 300, 138, { label: "Shared with you", value: "5", trend: "+1" }),
            signOut,
          ],
        },
        {
          key: "reset",
          name: "Reset password",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Reset your password", 440, 140, 560, 44, 30),
            bodyText("Enter your email and we’ll send you a link.", 440, 196, 560, 30, "#5c6472", 16),
            field("Email address", "you@example.com", 440, 260, 420, "email"),
            sendReset,
            resetBack,
          ],
        },
        {
          key: "check",
          name: "Check your email",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Check your email", 440, 160, 560, 44, 30),
            bodyText("We’ve sent a link to reset your password.", 440, 216, 560, 30, "#5c6472", 16),
            checkBack,
          ],
        },
        {
          key: "create",
          name: "Create account",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            text("Create your account", 440, 100, 560, 44, 30),
            field("Full name", "Alex Morgan", 440, 180, 420),
            field("Email address", "you@example.com", 440, 254, 420, "email"),
            field("Password", "Choose a password", 440, 328, 420, "password"),
            createAccount,
            haveAccount,
          ],
        },
      ], [
        { from: "signin", widget: signIn, go: "home" },
        { from: "signin", widget: forgot, go: "reset" },
        { from: "signin", widget: createLink, go: "create" },
        { from: "home", widget: signOut, go: "signin" },
        { from: "reset", widget: sendReset, go: "check" },
        { from: "reset", widget: resetBack, go: "signin" },
        { from: "check", widget: checkBack, go: "signin" },
        { from: "create", widget: createAccount, go: "home" },
        { from: "create", widget: haveAccount, go: "signin" },
      ]);
    }
    case "storefront": {
      const desktop = presetById("desktop-1440-900");
      const bagIcon = widget("icon-button", "Shopping bag", 1290, 30, 48, 48, { label: "Bag", iconName: "ShoppingBag" });
      const addToBag = button("Add to bag", 756, 556, 420);
      const checkout = button("Checkout", 64, 470, 300);
      const keepShopping = quietButton("Continue shopping", 64, 534, 300);
      const placeOrder = button("Place order", 64, 412, 420);
      const backToBag = quietButton("Back to bag", 64, 476, 420);
      const backToShop = button("Back to the shop", 64, 300, 220);
      return createStarterFlow(project, "Storefront", [
        {
          key: "product",
          name: "Storefront",
          device: desktop,
          widgets: [
            text("FORMA", 64, 34, 180, 38, 22),
            widget("link", "Shop  Collections  About", 326, 38, 380, 28, {
              text: "Shop     Collections     About",
              fontFamily: "Arial",
              fontSize: 14,
              fontWeight: "normal",
            }, { fill: "#c5c8d2", fillOpacity: 1, stroke: null, strokeWidth: 0 }),
            bagIcon,
            widget("rectangle", "Product illustration", 64, 112, 640, 650, { label: "" }, {
              fill: "#f5f1e8",
              fillOpacity: 1,
              stroke: "#d5c7b1",
              strokeWidth: 1,
              cornerRadius: 12,
            }),
            widget("ellipse", "Lamp shade", 234, 244, 300, 180, { label: "" }, {
              fill: "#e9dfcf",
              fillOpacity: 1,
              stroke: "#d5c7b1",
              strokeWidth: 2,
            }),
            widget("rectangle", "Lamp stem", 374, 405, 20, 190, { label: "" }, {
              fill: "#9b845f",
              fillOpacity: 1,
              stroke: "#9b845f",
              strokeWidth: 0,
              cornerRadius: 8,
            }),
            widget("ellipse", "Lamp base", 307, 568, 154, 44, { label: "" }, {
              fill: "#9b845f",
              fillOpacity: 1,
              stroke: "#9b845f",
              strokeWidth: 0,
            }),
            widget("badge", "New arrival", 756, 134, 116, 30, { label: "NEW ARRIVAL" }),
            text("Sculpted ceramic\nTable lamp", 756, 190, 560, 92, 34),
            bodyText("Designed for warm light and quiet evenings.", 756, 300, 540, 30),
            text("$148", 756, 370, 180, 40, 27),
            bodyText("Matte ivory ceramic · Linen shade", 756, 425, 480, 28),
            widget("stepper", "Quantity", 756, 482, 150, 48, { label: "Quantity", value: 1 }),
            addToBag,
            bodyText("Complimentary delivery · 30-day returns", 756, 624, 420, 26),
          ],
        },
        {
          key: "bag",
          name: "Bag",
          device: desktop,
          widgets: [
            text("FORMA", 64, 34, 180, 38, 22),
            text("Your bag", 64, 110, 500, 44, 30),
            widget("rectangle", "Item thumbnail", 64, 180, 120, 120, { label: "" }, {
              fill: "#f5f1e8",
              fillOpacity: 1,
              stroke: "#d5c7b1",
              strokeWidth: 1,
              cornerRadius: 12,
            }),
            text("Sculpted ceramic table lamp", 210, 190, 500, 30, 20),
            bodyText("Matte ivory ceramic · Linen shade", 210, 226, 500, 26),
            bodyText("Quantity 1", 210, 262, 200, 24),
            text("$148", 1100, 190, 200, 30, 22),
            bodyText("Subtotal", 64, 340, 200, 26),
            text("$148", 300, 336, 160, 30, 22),
            bodyText("Delivery · Complimentary", 64, 388, 400, 26),
            checkout,
            keepShopping,
          ],
        },
        {
          key: "checkout",
          name: "Checkout",
          device: desktop,
          widgets: [
            text("FORMA", 64, 34, 180, 38, 22),
            text("Checkout", 64, 110, 500, 44, 30),
            field("Full name", "Alex Morgan", 64, 180, 420),
            field("Delivery address", "12 Elm Street, Springfield", 64, 254, 420),
            field("Card number", "1234 5678 9012 3456", 64, 328, 420),
            placeOrder,
            backToBag,
          ],
        },
        {
          key: "confirmed",
          name: "Order confirmed",
          device: desktop,
          widgets: [
            text("FORMA", 64, 34, 180, 38, 22),
            text("Thank you for your order", 64, 160, 800, 56, 40),
            bodyText("A confirmation is on its way to your inbox.", 64, 230, 700, 30, "#5c6472", 18),
            backToShop,
          ],
        },
      ], [
        { from: "product", widget: addToBag, go: "bag" },
        { from: "product", widget: bagIcon, go: "bag" },
        { from: "bag", widget: checkout, go: "checkout" },
        { from: "bag", widget: keepShopping, go: "product" },
        { from: "checkout", widget: placeOrder, go: "confirmed" },
        { from: "checkout", widget: backToBag, go: "bag" },
        { from: "confirmed", widget: backToShop, go: "product" },
      ]);
    }
  }
}
