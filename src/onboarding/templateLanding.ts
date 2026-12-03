import type { Project, Widget } from "../project/schema";
import {
  ART_PRODUCT,
  avatar,
  badge,
  C,
  copy,
  createStarterFlow,
  field,
  icon,
  iconTile,
  outlineButton,
  panel,
  picture,
  presetById,
  primaryButton,
  rule,
  strong,
  title,
  type StarterLink,
  type StarterScreenSpec,
} from "./templateKit";

const LEFT = 240;
const RIGHT = 1680;
const WIDTH = RIGHT - LEFT;

/** The top bar shared by the Landing page screens. */
function navigation(current: string) {
  const logo = strong("Lumen", LEFT, 38, 120, 26);
  const mark = panel("Logo mark", LEFT - 40, 38, 28, 28, { fill: C.brand, stroke: null, radius: 9 });
  const features = strong("Features", 700, 44, 90, 16, current === "Features" ? C.brand : C.text);
  const pricing = strong("Pricing", 810, 44, 90, 16, current === "Pricing" ? C.brand : C.text);
  const customers = strong("Customers", 920, 44, 110, 16, C.text);
  const signIn = strong("Sign in", 1454, 44, 80, 16, C.text);
  const start = primaryButton("Get started", 1552, 30, 128, 44);
  return { widgets: [mark, logo, features, pricing, customers, signIn, start, rule(LEFT - 40, 100, WIDTH + 80)], features, pricing, start };
}

function feature(name: string, copyText: string, iconName: string, x: number, y: number, width: number, height = 230): Widget[] {
  return [
    panel(`${name} card`, x, y, width, height),
    ...iconTile(iconName, x + 28, y + 28, 52),
    strong(name, x + 28, y + 106, width - 56, 20),
    copy(copyText, x + 28, y + 142, width - 56, Math.max(48, height - 160), 15),
  ];
}

function plan(name: string, price: string, note: string, perks: string[], x: number, featured: boolean) {
  const y = 300;
  const width = 450;
  const action = featured
    ? primaryButton(`Choose ${name}`, x + 32, y + 392, width - 64, 50)
    : outlineButton(`Choose ${name}`, x + 32, y + 392, width - 64, 50);
  const widgets: Widget[] = [
    panel(`${name} plan`, x, y, width, 480, { stroke: featured ? C.brand : C.line, strokeWidth: featured ? 2 : 1, radius: 20 }),
    strong(name, x + 32, y + 32, 200, 20),
    ...(featured ? [badge("Most popular", x + width - 150, y + 28, 118, C.brandSoft)] : []),
    title(price, x + 32, y + 72, 240, 56, 48),
    copy(note, x + 32, y + 136, width - 64, 24, 15),
    rule(x + 32, y + 178, width - 64),
    ...perks.flatMap((perk, index) => [icon("Check", x + 32, y + 204 + index * 40, 20, C.good), copy(perk, x + 64, y + 204 + index * 40, width - 96, 24, 15, C.text)]),
    action,
  ];
  return { widgets, action };
}

export function createLandingProject(project: Project): Project {
  const device = presetById("desktop-1920-1080");

  // 1. Landing page
  const home = navigation("Home");
  const explore = primaryButton("Explore the product", LEFT, 548, 230, 56);
  const watch = outlineButton("See how it works", LEFT + 254, 548, 210, 56);
  const logos = ["Acme", "Globex", "Initech", "Umbrella", "Hooli"];
  const landing: StarterScreenSpec = {
    key: "landing",
    name: "Landing page",
    device,
    widgets: [
      ...home.widgets,
      badge("New: comments on every screen", LEFT, 156, 262, C.brandSoft, 30),
      title("Design, prototype and share ideas in one place.", LEFT, 206, 660, 210, 56),
      copy("Lumen turns rough ideas into clickable prototypes your team can react to, with no code and no waiting on handoffs.", LEFT, 436, 600, 84, 20),
      explore,
      watch,
      avatar("AM", LEFT, 638, 36, C.brand),
      avatar("SR", LEFT + 42, 638, 36, C.good),
      avatar("TK", LEFT + 84, 638, 36, "#d9822b"),
      strong("Loved by 12,000+ product teams", LEFT + 140, 647, 340, 16, C.text),
      picture("Product screenshot", ART_PRODUCT, 960, 150, 720, 505, 24),
      copy("Trusted by teams at", LEFT, 706, 220, 22, 14, C.faint),
      ...logos.map((name, index) => strong(name, LEFT + index * 288, 736, 288, 22, C.faint, "center")),
      ...feature("Draw it fast", "Drag in real screens, buttons and forms. Start from a template and make it yours.", "Zap", LEFT, 800, 456, 210),
      ...feature("Make it clickable", "Link screens together in a click and watch the whole flow work in the preview.", "MousePointerClick", LEFT + 492, 800, 456, 210),
      ...feature("Share a link", "Send one link. Teammates comment right on the screen, no account needed.", "Share2", LEFT + 984, 800, 456, 210),
    ],
  };

  // 2. Features
  const featuresNav = navigation("Features");
  const toPricing = primaryButton("See pricing", LEFT + 48, 906, 180, 52);
  const featuresBack = outlineButton("Back", LEFT + 252, 906, 120, 52);
  const features: StarterScreenSpec = {
    key: "features",
    name: "Features",
    device,
    widgets: [
      ...featuresNav.widgets,
      badge("Features", LEFT, 160, 100, C.brandSoft, 30),
      title("Everything your team needs to ship the right thing.", LEFT, 210, 900, 140, 52),
      copy("From the first sketch to the final review, work happens on one canvas.", LEFT, 366, 780, 32, 20),
      ...feature("Real components", "Buttons, inputs, tables, charts and cards that look and behave like the real thing.", "Layers", LEFT, 440, 456),
      ...feature("Interactions", "Add clicks, conditions and variables so reviewers feel how it works, not just how it looks.", "Workflow", LEFT + 492, 440, 456),
      ...feature("Handoff ready", "Export clean HTML or a React project when the idea is ready to become a product.", "Code2", LEFT + 984, 440, 456),
      panel("Showcase", LEFT, 710, WIDTH, 280, { fill: C.night, stroke: null, radius: 24 }),
      title("See it on a phone, a tablet and a desktop.", LEFT + 48, 750, 640, 90, 34, C.white),
      copy("One design, every screen size, with a live preview that updates as you work.", LEFT + 48, 856, 600, 40, 17, "#cfc9ea"),
      picture("Preview on a laptop", ART_PRODUCT, LEFT + 790, 738, 360, 252, 18),
      toPricing,
      featuresBack,
    ],
  };

  // 3. Pricing
  const pricingNav = navigation("Pricing");
  const starter = plan("Starter", "$0", "Free for personal projects", ["3 projects", "Unlimited screens", "Share a preview link"], LEFT, false);
  const team = plan("Team", "$12", "Per person, per month", ["Unlimited projects", "Comments and reviews", "Shared components", "Priority support"], LEFT + 495, true);
  const business = plan("Business", "$24", "Per person, per month", ["Everything in Team", "Single sign-on", "Audit log", "Dedicated manager"], LEFT + 990, false);
  const pricingBack = outlineButton("Back", LEFT, 906, 120, 48);
  const pricing: StarterScreenSpec = {
    key: "pricing",
    name: "Pricing",
    device,
    widgets: [
      ...pricingNav.widgets,
      title("Simple, honest pricing", LEFT, 150, WIDTH, 70, 52, C.ink, "center"),
      copy("Start free and upgrade when your team grows. Cancel any time.", LEFT, 226, WIDTH, 30, 18, C.muted, "center"),
      ...starter.widgets,
      ...team.widgets,
      ...business.widgets,
      copy("All plans include a 14-day trial of Team. No credit card needed.", LEFT, 830, WIDTH, 24, 14, C.faint, "center"),
      pricingBack,
    ],
  };

  // 4. Sign up
  const createAccount = primaryButton("Create account", 1060, 640, 520, 52);
  const backToPricing = outlineButton("Back to pricing", 1060, 716, 520, 48);
  const signUp: StarterScreenSpec = {
    key: "signup",
    name: "Sign up",
    device,
    widgets: [
      panel("Brand panel", 0, 0, 860, 1080, { fill: C.night, stroke: null, radius: 0 }),
      panel("Logo mark", 120, 110, 36, 36, { fill: C.brand, stroke: null, radius: 11 }),
      strong("Lumen", 172, 116, 160, 26, C.white),
      title("Ideas feel real when people can click them.", 120, 340, 600, 190, 52, C.white),
      copy("\u201cWe cut our review cycles from two weeks to two days. Stakeholders finally react to the real flow.\u201d", 120, 570, 600, 110, 20, "#cfc9ea"),
      avatar("MC", 120, 724, 48, C.brand),
      strong("Maya Chen", 184, 726, 300, 16, C.white),
      copy("Head of Product, Northwind", 184, 750, 300, 22, 14, "#a9a3c9"),
      title("Create your account", 1060, 200, 520, 56, 40),
      copy("Free for 14 days. No credit card needed.", 1060, 270, 520, 28, 17),
      field("Full name", "Alex Morgan", 1060, 366, 520),
      field("Work email", "you@company.com", 1060, 456, 520, "email"),
      field("Password", "At least 8 characters", 1060, 546, 520, "password"),
      createAccount,
      backToPricing,
    ],
  };

  // 5. Welcome
  const backHome = primaryButton("Back to home", 760, 700, 400, 54);
  const steps: Array<[string, string, string]> = [["Pick a template", "Start from a ready-made flow.", "LayoutTemplate"], ["Invite your team", "Share the link, get feedback.", "UserPlus"], ["Make it clickable", "Link screens in a click.", "MousePointerClick"]];
  const welcome: StarterScreenSpec = {
    key: "welcome",
    name: "Welcome",
    device,
    widgets: [
      panel("Page", 0, 0, 1920, 1080, { fill: C.soft, stroke: null, radius: 0 }),
      ...iconTile("Check", 896, 160, 128, C.goodSoft, C.good),
      title("Welcome to Lumen", 460, 320, 1000, 70, 54, C.ink, "center"),
      copy("Your account is ready. Here are three good ways to start.", 460, 400, 1000, 30, 20, C.muted, "center"),
      ...steps.flatMap(([name, note, iconName], index) => [
        panel(`${name} card`, 360 + index * 400, 490, 360, 170),
        ...iconTile(iconName, 360 + index * 400 + 28, 518, 48),
        strong(name, 360 + index * 400 + 28, 586, 300, 18),
        copy(note, 360 + index * 400 + 28, 616, 300, 24, 15),
      ]),
      backHome,
    ],
  };

  const links: StarterLink[] = [
    { from: "landing", widget: explore, go: "features" },
    { from: "landing", widget: watch, go: "features" },
    { from: "landing", widget: home.features, go: "features" },
    { from: "landing", widget: home.pricing, go: "pricing" },
    { from: "landing", widget: home.start, go: "signup" },
    { from: "features", widget: featuresNav.pricing, go: "pricing" },
    { from: "features", widget: featuresNav.start, go: "signup" },
    { from: "features", widget: toPricing, go: "pricing" },
    { from: "features", widget: featuresBack, back: true },
    { from: "pricing", widget: pricingNav.features, go: "features" },
    { from: "pricing", widget: pricingNav.start, go: "signup" },
    { from: "pricing", widget: starter.action, go: "signup" },
    { from: "pricing", widget: team.action, go: "signup" },
    { from: "pricing", widget: business.action, go: "signup" },
    { from: "pricing", widget: pricingBack, back: true },
    { from: "signup", widget: createAccount, go: "welcome" },
    { from: "signup", widget: backToPricing, back: true },
    { from: "welcome", widget: backHome, go: "landing" },
  ];
  return createStarterFlow(project, "Landing page", [landing, features, pricing, signUp, welcome], links);
}
