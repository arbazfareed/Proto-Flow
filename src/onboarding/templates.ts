import { DEFAULT_DEVICE_PRESET, DEVICE_PRESETS, toScreenDevice } from "../devices/catalog";
import type { DevicePreset } from "../devices/types";
import { createDefaultBreakpoints } from "../project/responsive";
import { createEmptyProject, parseProject } from "../project/schema";
import type { Project, Screen, Widget } from "../project/schema";
import { createDashboardProject } from "./templateDashboard";
import { createDataTableProject } from "./templateDataTable";
import { createLandingProject } from "./templateLanding";
import { createLoginProject } from "./templateLogin";
import { createMobileProject } from "./templateMobile";
import { createResponsiveProject } from "./templateResponsive";
import { createStorefrontProject } from "./templateStorefront";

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
    { text: label, fontFamily: "Inter Variable", fontSize, fontWeight: "bold", align: "left", lineHeight: 1.2 },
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
    { text: label, fontFamily: "Inter Variable", fontSize, fontWeight: "normal", align: "left", lineHeight: 1.4 },
    { fill: color, fillOpacity: 1, stroke: null, strokeWidth: 0 },
  );
}

function surface(
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fill = "#20222b",
  stroke: string | null = "#343743",
) {
  return widget(
    "rectangle",
    label,
    x,
    y,
    width,
    height,
    { label },
    { fill, fillOpacity: 1, stroke, strokeWidth: stroke ? 1 : 0, cornerRadius: 16 },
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

/** Kept for building custom starter flows. The redesigned templates use the same helper from templateKit. */
export function presetById(id: string): DevicePreset {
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
    const widgets = spec.responsive
      ? spec.widgets.map((item, index) => index === 0
        ? {
            ...item,
            overrides: {
              mobile: { width: Math.min(item.width, 340), x: 24 },
              tablet: { width: Math.min(item.width, 640), x: 48 },
            },
          }
        : item)
      : spec.widgets;
    const canvas = widget(
      "rectangle",
      "Canvas background",
      0,
      0,
      spec.device.viewport.width,
      spec.device.viewport.height,
      { safeAreaExempt: true },
      { fill: "#f6f4fc", fillOpacity: 1, stroke: null, strokeWidth: 0 },
    );
    canvas.zIndex = -1;
    canvas.locked = true;
    return {
      ...project.screens[0],
      id: idOf(spec.key),
      name: spec.name,
      device: toScreenDevice(spec.device),
      inputMode: touch ? "both" : "mouse",
      breakpoints: createDefaultBreakpoints(spec.device.viewport.width, spec.device.viewport.height),
      widgets: [...widgets, canvas],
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

/** A grey button for the second choice on a screen, such as Back or Cancel. Kept for custom starter flows. */
export function quietButton(label: string, x: number, y: number, width = 150) {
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

/** A text input row. Kept for custom starter flows; the redesigned templates use the taller one in templateKit. */
export function field(label: string, placeholder: string, x: number, y: number, width: number, type?: string) {
  return widget("input", label, x, y, width, 48, { label, placeholder, ...(type ? { type } : {}) });
}

export function createStarterProject(templateId: StarterTemplateId): Project {
  const project = createEmptyProject();
  switch (templateId) {
    case "blank":
      return project;
    case "mobile-app":
      return createMobileProject(project);
    case "dashboard":
      return createDashboardProject(project);
    case "landing-page":
      return createLandingProject(project);
    case "form-flow": {
      const panelX = 570;
      const panelY = 126;
      const contentX = panelX + 48;
      const contentY = panelY + 48;
      const formWidth = 664;
      const inputStyle = { fill: "#ffffff", fillOpacity: 1, stroke: "#d9d5e5", strokeWidth: 1, cornerRadius: 10 };
      const stepOne = widget("dynamic-panel", "Step 1: Details", panelX, panelY, 790, 560, {
        label: "Step 1: Details",
        color: "#6d687e",
        activeStateId: "",
        states: [],
      }, { fill: "#ffffff", fillOpacity: 1, stroke: "#e5e1ee", strokeWidth: 1, cornerRadius: 20 });
      const continueButton = button("Continue", contentX, contentY + 320, formWidth);
      const termsText = bodyText("By continuing, you agree to our Terms and Privacy Policy.", contentX, contentY + 384, formWidth, 34, "#777286");
      const finishButton = button("Finish", contentX, contentY + 324, formWidth);
      const firstState = {
        id: crypto.randomUUID(),
        name: "Your details",
        widgets: [
          widget("badge", "Step 1 of 2", contentX, contentY, 112, 28, {
            label: "STEP 1 OF 2",
            color: "#4f36b3",
          }, { fill: "#ece7ff", fillOpacity: 1, stroke: null, strokeWidth: 0, cornerRadius: 10 }),
          text("Create your account", contentX, contentY + 48, formWidth, 40, 28, "#20202b"),
          bodyText("Start with the basics. You can add the rest later.", contentX, contentY + 96, formWidth, 28, "#6d687e", 15),
          widget("input", "Full name", contentX, contentY + 158, formWidth, 54, { label: "Full name", placeholder: "Alex Morgan" }, inputStyle),
          widget("input", "Email address", contentX, contentY + 246, formWidth, 54, { label: "Email address", placeholder: "you@example.com", type: "email" }, inputStyle),
          continueButton,
          termsText,
        ],
      };
      const secondState = {
        id: crypto.randomUUID(),
        name: "Confirmation",
        widgets: [
          widget("badge", "Step 2 of 2", contentX, contentY, 112, 28, {
            label: "STEP 2 OF 2",
            color: "#17795a",
          }, { fill: "#e3f6ee", fillOpacity: 1, stroke: null, strokeWidth: 0, cornerRadius: 10 }),
          text("You're all set", contentX, contentY + 48, formWidth, 42, 30, "#20202b"),
          bodyText("Your account is ready. Review your details to finish.", contentX, contentY + 104, formWidth, 42, "#6d687e", 16),
          surface("Account ready summary", contentX, contentY + 176, formWidth, 92, "#f6f4fc"),
          text("ACCOUNT STATUS", contentX + 20, contentY + 194, 240, 16, 11, "#777286"),
          text("Ready to continue", contentX + 20, contentY + 218, 360, 24, 16, "#20202b"),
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
      const startOver = button("Back to sign up", 520, 676, 400);
      const understand = button("Back to sign up", 520, 686, 400);
      return createStarterFlow(project, "Form flow", [
        {
          key: "form",
          name: "Form flow",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            surface("Brand panel", 0, 0, 470, 900, "#17142b", null),
            surface("Brand mark", 64, 72, 40, 40, "#6a4bd8", null),
            text("PROTOFLOW", 120, 80, 260, 28, 16, "#ffffff"),
            text("A SIMPLE SIGN-UP FLOW", 64, 232, 320, 22, 12, "#b7aadf"),
            text("Make room for\nwhat’s next.", 64, 278, 340, 124, 42, "#ffffff"),
            bodyText("A calmer way to turn your ideas into something real. Start with the basics and finish in just two steps.", 64, 432, 330, 112, "#cfc9ea", 17),
            widget("badge", "Step 1 of 2", 64, 618, 130, 34, {
              label: "STEP 1 OF 2",
              color: "#ffffff",
            }, { fill: "#352b58", fillOpacity: 1, stroke: "#514477", strokeWidth: 1, cornerRadius: 12 }),
            text("Private by design. Your prototype stays on this device.", 64, 760, 340, 54, 13, "#a9a3c9"),
            text("Let's get you started", 570, 46, 790, 38, 28, "#20202b"),
            bodyText("Tell us a little about yourself to get started.", 570, 88, 790, 26, "#6d687e", 15),
            panel,
          ],
        },
        {
          key: "welcome",
          name: "Welcome",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            surface("Welcome card", 240, 96, 960, 708, "#ffffff", "#e5e1ee"),
            widget("ellipse", "Success badge background", 680, 164, 80, 80, {}, { fill: "#e3f6ee", fillOpacity: 1, stroke: null, strokeWidth: 0 }),
            widget("icon", "Success check", 706, 190, 28, 28, { iconName: "Check" }, { fill: "#1f9d6b", stroke: "#1f9d6b", strokeWidth: 2 }),
            text("WELCOME TO PROTOFLOW", 440, 286, 560, 20, 12, "#4f36b3"),
            text("Your account is ready", 360, 326, 720, 60, 40, "#20202b"),
            bodyText("Pick up where you left off. Here are three good ways to make your first prototype.", 400, 402, 640, 54, "#6d687e", 17),
            ...([
              ["01", "Choose a template", "Start with a ready-made flow."],
              ["02", "Connect screens", "Make every button lead somewhere."],
              ["03", "Share a preview", "Get feedback while you build."],
            ] as const).flatMap(([number, heading, detail], index) => [
              surface(`${heading} card`, 310 + index * 280, 502, 250, 116, "#f6f4fc", "#e5e1ee"),
              text(number, 334 + index * 280, 522, 40, 24, 13, "#6a4bd8"),
              text(heading, 334 + index * 280, 556, 220, 22, 15, "#20202b"),
              bodyText(detail, 334 + index * 280, 584, 210, 34, "#6d687e", 13),
            ]),
            startOver,
          ],
        },
        {
          key: "terms",
          name: "Terms and privacy",
          device: DEFAULT_DEVICE_PRESET,
          widgets: [
            surface("Terms card", 240, 96, 960, 708, "#ffffff", "#e5e1ee"),
            text("YOUR ACCOUNT", 320, 150, 500, 20, 12, "#4f36b3"),
            text("Terms and privacy", 320, 190, 760, 48, 34, "#20202b"),
            bodyText("These are sample terms for your prototype. Replace them with your own before you share it.", 320, 266, 760, 68, "#6d687e", 17),
            surface("Your information card", 320, 374, 800, 132, "#f6f4fc", "#e5e1ee"),
            text("Your information", 352, 396, 700, 24, 16, "#20202b"),
            bodyText("We use your details to set up your account and send requested messages. Your details stay private.", 352, 430, 720, 58, "#6d687e", 14),
            surface("Your choices card", 320, 530, 800, 108, "#f6f4fc", "#e5e1ee"),
            text("Your choices", 352, 552, 700, 24, 16, "#20202b"),
            bodyText("You can update your preferences or leave the flow at any time.", 352, 586, 720, 34, "#6d687e", 14),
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
    case "data-table":
      return createDataTableProject(project);
    case "responsive-web":
      return createResponsiveProject(project);
    case "login":
      return createLoginProject(project);
    case "storefront":
      return createStorefrontProject(project);
  }
}
