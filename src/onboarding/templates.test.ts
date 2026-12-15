import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { createStarterProject, STARTER_TEMPLATE_IDS, type StarterTemplateId } from "./templates";
import { validateInteractionRules } from "../project/interactions";
import { parseProject, type Project } from "../project/schema";
import { generatePublishedPreviewHtml } from "../preview/publishBundle";

describe("onboarding starter projects", () => {
  it.each([
    "blank",
    "mobile-app",
    "dashboard",
    "landing-page",
    "form-flow",
    "data-table",
    "responsive-web",
    "login",
    "storefront",
  ] as const)("creates a valid %s project", (template) => {
    const project = createStarterProject(template);
    expect(parseProject(project)).toEqual(project);
    if (template === "blank") expect(project.screens).toHaveLength(1);
    else {
      expect(project.screens.length).toBeGreaterThanOrEqual(3);
      expect(project.screens.length).toBeLessThanOrEqual(5);
    }
  });

  it("uses the iPhone 15 device preset for the mobile starter", () => {
    const project = createStarterProject("mobile-app");
    expect(project.screens[0].device?.presetId).toBe("iphone-15");
  });

  it("includes an interactive two-state panel in the form starter", () => {
    const project = createStarterProject("form-flow");
    const panel = project.screens[0].widgets.find((item) => item.type === "dynamic-panel");
    expect(panel?.props.states).toHaveLength(2);
    expect(panel).toMatchObject({
      x: 570,
      y: 126,
      height: 560,
      style: { fill: "#ffffff", cornerRadius: 20 },
    });
    expect(panel?.props.states).toEqual(expect.arrayContaining([
      expect.objectContaining({
        widgets: expect.arrayContaining([
          expect.objectContaining({
            name: "Create your account",
            x: 618,
            y: 222,
          }),
        ]),
      }),
    ]));
  });

  it("includes sample data and a row template in the table starter", () => {
    const project = createStarterProject("data-table");
    const repeater = project.screens[0].widgets.find((item) => item.type === "repeater");
    expect(repeater?.props.dataset).toHaveLength(3);
    expect(repeater?.props).toMatchObject({
      rowHeight: 72,
      rowTemplate: { widgets: expect.arrayContaining([
        expect.objectContaining({
          props: expect.objectContaining({
            label: "Member name",
            text: "{{item.name}}",
            fontFamily: "Inter Variable",
            fontSize: 16,
            fontWeight: "bold",
            align: "left",
            lineHeight: 1.2,
          }),
        }),
        expect.objectContaining({
          props: expect.objectContaining({ label: "{{item.status}}" }),
          style: expect.objectContaining({ fill: "#ece7ff" }),
        }),
      ]) },
    });
    expect(repeater?.height).toBe(216);
  });

  it("includes email, password, and account-recovery affordances in the login starter", () => {
    const project = createStarterProject("login");
    const widgets = project.screens[0].widgets;
    expect(widgets.find((item) => item.type === "input" && item.props.type === "email")).toBeDefined();
    expect(widgets.find((item) => item.type === "input" && item.props.type === "password")).toBeDefined();
    expect(widgets.find((item) => item.props.text === "Forgot password?")).toBeDefined();
  });

  it("uses a product-focused layout in the storefront starter", () => {
    const project = createStarterProject("storefront");
    const widgets = project.screens[0].widgets;
    expect(widgets).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "ellipse", name: "Lamp shade", props: expect.objectContaining({ label: "" }) }),
      expect.objectContaining({ type: "rectangle", name: "Lamp stem", props: expect.objectContaining({ label: "" }) }),
      expect.objectContaining({ type: "ellipse", name: "Lamp base", props: expect.objectContaining({ label: "" }) }),
    ]));
    expect(widgets.find((item) => item.type === "button" && item.props.label === "Add to bag")).toBeDefined();
  });

  it("includes mobile, tablet, and desktop breakpoints in the responsive starter", () => {
    const project = createStarterProject("responsive-web");
    expect(project.screens[0].breakpoints?.map((item) => item.id)).toEqual([
      "mobile",
      "tablet",
      "desktop",
    ]);
    expect(project.screens[0].widgets[0].overrides).toHaveProperty("mobile");
  });
});

type DOMWindow = JSDOM["window"];

/** A real mouse click: pointer up, then click, on the innermost element inside the widget (events bubble up). */
function clickWidget(window: DOMWindow, widgetId: string): boolean {
  const element = innermost(window.document.querySelector(`[data-widget-id="${widgetId}"]`));
  if (!element) return false;
  const up = new window.Event("pointerup", { bubbles: true });
  Object.defineProperty(up, "pointerType", { value: "mouse" });
  element.dispatchEvent(up);
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, detail: 1 }));
  return true;
}

/** The element a real click would hit: the innermost one inside the widget. Events bubble up, not down. */
function innermost(element: Element | null): Element | null {
  let current = element;
  while (current?.firstElementChild) current = current.firstElementChild;
  return current;
}

const FLOW_TEMPLATES = STARTER_TEMPLATE_IDS.filter((id) => id !== "blank");

/** The screens a rule can take you to, and the widgets that trigger it, for one starter project. */
function navigationSteps(project: Project) {
  return project.screens.flatMap((screen) =>
    screen.interactionRules.flatMap((rule) =>
      rule.actions
        .filter((action) => action.type === "navigate")
        .map((action) => ({ from: screen.id, widgetId: rule.widgetId as string, to: action.target })),
    ),
  );
}

describe("every starter template is a clickable flow (B42)", () => {
  it.each(FLOW_TEMPLATES)("%s has 3 to 5 screens with working links and no rule errors", (template) => {
    const project = createStarterProject(template);
    expect(project.screens.length).toBeGreaterThanOrEqual(3);
    expect(project.screens.length).toBeLessThanOrEqual(5);
    expect(project.startScreenId).toBe(project.screens[0].id);

    // Every screen can be reached from the first one.
    const reached = new Set([project.screens[0].id]);
    for (let round = 0; round < project.screens.length; round += 1) {
      for (const step of navigationSteps(project)) if (reached.has(step.from)) reached.add(step.to);
    }
    expect(project.screens.filter((screen) => !reached.has(screen.id)).map((screen) => screen.name)).toEqual([]);

    // Every screen offers a way on or back, and every rule is valid.
    for (const screen of project.screens) {
      expect(screen.interactionRules.length, `${screen.name} has no clickable element`).toBeGreaterThan(0);
      const errors = validateInteractionRules(project, screen).filter((issue) => issue.severity === "error");
      expect(errors, `${screen.name}: ${errors.map((issue) => issue.message).join(" ")}`).toEqual([]);
      for (const rule of screen.interactionRules) {
        const owner = JSON.stringify(screen.widgets);
        expect(owner, `${screen.name}: a rule points at a widget that is not there`).toContain(rule.widgetId as string);
      }
    }
  });

  it("uses click rules everywhere, so a mouse, a pen and a touch all work in the preview", () => {
    for (const template of FLOW_TEMPLATES) {
      for (const screen of createStarterProject(template).screens) {
        expect(screen.interactionRules.every((rule) => rule.event === "onClick")).toBe(true);
      }
    }
  });

  it.each(FLOW_TEMPLATES)("%s gives every screen a styled canvas background", (template) => {
    const project = createStarterProject(template);
    for (const screen of project.screens) {
      const background = screen.widgets[screen.widgets.length - 1];
      expect(background, `${screen.name} is missing its background`).toMatchObject({
        type: "rectangle",
        name: "Canvas background",
        x: 0,
        y: 0,
        zIndex: -1,
        locked: true,
        props: { safeAreaExempt: true },
        style: { stroke: null },
      });
    }
  });

  describe.each(FLOW_TEMPLATES)("%s in the shared preview", (template: StarterTemplateId) => {
    // Building the page is the slow part, so it is built once per template and opened fresh for each click.
    const open = (html: string) => new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true });
    // During a transition the old screen is still in the page, ahead of the new one.
    const current = (dom: JSDOM) => [...dom.window.document.querySelectorAll("[data-screen-id]")].pop();
    const shown = (dom: JSDOM) => current(dom)?.getAttribute("data-screen-id");
    // Presses a widget the way a person would. A widget inside another state of a panel only exists once
    // that state is shown, so the panel's own button is pressed first.
    const press = (dom: JSDOM, project: Project, widgetId: string) => {
      if (clickWidget(dom.window, widgetId)) return;
      const screen = project.screens.find((candidate) => candidate.id === shown(dom));
      for (const rule of screen?.interactionRules ?? []) {
        if (rule.actions[0].type !== "setPanelState") continue;
        clickWidget(dom.window, rule.widgetId as string);
        if (clickWidget(dom.window, widgetId)) return;
      }
      expect.fail(`widget ${widgetId} cannot be reached on the shown screen`);
    };

    it("opens on the first screen and every link goes where it says", () => {
      const project = createStarterProject(template);
      const html = generatePublishedPreviewHtml(project);
      const steps = navigationSteps(project);

      // The clicks that lead from the first screen to each screen.
      const routes = new Map<string, string[]>([[project.screens[0].id, []]]);
      for (let round = 0; round < project.screens.length; round += 1) {
        for (const step of steps) {
          const route = routes.get(step.from);
          if (route && !routes.has(step.to)) routes.set(step.to, [...route, step.widgetId]);
        }
      }
      const idsAlong = (route: string[]) => {
        const ids = [project.screens[0].id];
        for (const widgetId of route) {
          ids.push(steps.find((step) => step.widgetId === widgetId && step.from === ids[ids.length - 1])!.to);
        }
        return ids;
      };

      let tested = 0;
      for (const screen of project.screens) {
        const route = routes.get(screen.id) ?? [];
        for (const rule of screen.interactionRules) {
          const action = rule.actions[0];
          const dom = open(html);
          expect(shown(dom)).toBe(project.screens[0].id);
          for (const widgetId of route) press(dom, project, widgetId);
          expect(shown(dom)).toBe(screen.id);

          press(dom, project, rule.widgetId as string);
          if (action.type === "navigate") expect(shown(dom)).toBe(action.target);
          else if (action.type === "goBack") expect(shown(dom)).toBe(idsAlong(route).slice(-2)[0]);
          else expect(shown(dom)).toBe(screen.id);
          tested += 1;
          dom.window.close();
        }
      }
      const total = project.screens.reduce((count, screen) => count + screen.interactionRules.length, 0);
      expect(tested).toBe(total);
    }, 60_000);
  });

  it("the form starter moves through its panel states and then on to the welcome screen", () => {
    const project = createStarterProject("form-flow");
    const form = project.screens[0];
    const panel = form.widgets.find((item) => item.type === "dynamic-panel")!;
    const rules = form.interactionRules;
    const toSecondState = rules.find((rule) => rule.actions[0].type === "setPanelState")!;
    expect(toSecondState.actions[0].target).toBe(panel.id);
    expect(toSecondState.actions[0].stateId).toBe((panel.props.states as { id: string }[])[1].id);

    const dom = new JSDOM(generatePublishedPreviewHtml(project), { runScripts: "dangerously", pretendToBeVisual: true });
    const press = (widgetId: string) => {
      clickWidget(dom.window, widgetId);
    };
    const page = () => [...dom.window.document.querySelectorAll("[data-screen-id]")].pop()?.textContent ?? "";
    expect(page()).toContain("Create your account");
    expect(page()).not.toContain("You're all set");
    press(toSecondState.widgetId as string);
    expect(page()).toContain("You're all set");
    expect(page()).not.toContain("Create your account");
    const finish = rules.find((rule) => rule.actions[0].type === "navigate" && rule.widgetId !== undefined &&
      JSON.stringify(panel).includes(rule.widgetId) && rule !== toSecondState)!;
    press(finish.widgetId as string);
    expect(page()).toContain("Your account is ready");
    dom.window.close();
  });
});
