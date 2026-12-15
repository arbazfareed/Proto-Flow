import type { Project, Widget } from "../project/schema";
import {
  artBlob,
  avatar,
  C,
  copy,
  createStarterFlow,
  field,
  iconTile,
  make,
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

const FORM = 860;
const WIDE = 420;

/** The dark brand half shared by Sign in and Create account. */
function brandPanel(headline: string, quote: string, author: string, role: string): Widget[] {
  return [
    panel("Brand panel", 0, 0, 720, 900, { fill: C.night, stroke: null, radius: 0 }),
    panel("Logo mark", 80, 80, 34, 34, { fill: C.brand, stroke: null, radius: 11 }),
    strong("ProtoFlow", 126, 85, 200, 24, C.white),
    title(headline, 80, 300, 540, 150, 46, C.white),
    copy(quote, 80, 490, 520, 100, 18, "#cfc9ea"),
    avatar(author.split(" ").map((part) => part[0]).join(""), 80, 640, 48, C.brand),
    strong(author, 144, 642, 300, 16, C.white),
    copy(role, 144, 666, 300, 20, 14, "#a9a3c9"),
  ];
}

/** A text link (the `link` element), so it reads as clickable. */
function textLink(text: string, x: number, y: number, width: number, align = "left", size = 14) {
  return make("link", text, x, y, width, Math.ceil(size * 1.4), { text, fontFamily: "Inter Variable", fontSize: size, fontWeight: "bold", align }, { fill: C.brand, fillOpacity: 1, stroke: null, strokeWidth: 0 });
}

export function createLoginProject(project: Project): Project {
  const device = presetById("desktop-1440-900");

  // 1. Sign in
  const signIn = primaryButton("Sign in", FORM, 492, WIDE, 52);
  const forgot = textLink("Forgot password?", FORM + 268, 446, 152, "right", 13);
  const toCreate = textLink("New to ProtoFlow?  Create an account", FORM, 690, WIDE, "center");
  const signInScreen: StarterScreenSpec = {
    key: "signin",
    name: "Sign in",
    device,
    widgets: [
      ...brandPanel("Pick up right where you left off.", "\u201cProtoFlow is the first tool our whole team opens every morning, designers and engineers alike.\u201d", "Maya Chen", "Head of Product, Northwind"),
      title("Welcome back", FORM, 150, WIDE, 52, 38),
      copy("Enter your details to open your workspace.", FORM, 212, WIDE, 24, 16),
      field("Email address", "you@company.com", FORM, 292, WIDE, "email"),
      field("Password", "Enter your password", FORM, 382, WIDE, "password"),
      panel("Remember me box", FORM, 446, 18, 18, { fill: C.white, stroke: "#c9c3de", radius: 5 }),
      copy("Remember me", FORM + 28, 445, 150, 20, 14, C.text),
      forgot,
      signIn,
      rule(FORM, 580, 190),
      copy("or", FORM + 200, 571, 20, 20, 13, C.faint, "center"),
      rule(FORM + 230, 580, 190),
      outlineButton("Continue with Google", FORM, 606, WIDE, 50),
      toCreate,
    ],
  };

  // 2. Home
  const signOut = outlineButton("Sign out", 1240, 28, 120, 40);
  const projects: Array<[string, string, string, string]> = [["Mobile checkout", "Edited 2 minutes ago", "#8b6cf0", "#4f8df0"], ["Marketing site", "Edited yesterday", "#f09a6c", "#e0568f"], ["Onboarding flow", "Edited 3 days ago", "#3fc6a2", "#4f8df0"]];
  const home: StarterScreenSpec = {
    key: "home",
    name: "Home",
    device,
    widgets: [
      panel("Logo mark", 80, 34, 28, 28, { fill: C.brand, stroke: null, radius: 9 }),
      strong("ProtoFlow", 120, 37, 180, 22),
      signOut,
      avatar("AM", 1380, 28, 40, C.brand),
      rule(0, 96, 1440),
      title("Good to see you, Alex", 80, 144, 700, 52, 36),
      copy("Pick up one of your recent projects or start something new.", 80, 206, 700, 26, 17),
      primaryButton("New project", 1200, 150, 160, 48),
      ...projects.flatMap(([name, when, from, to], index) => [
        panel(`${name} card`, 80 + index * 432, 276, 400, 330, { radius: 18 }),
        picture(`${name} preview`, artBlob(from, to), 80 + index * 432 + 1, 277, 398, 200, 18),
        strong(name, 80 + index * 432 + 24, 500, 340, 18),
        copy(when, 80 + index * 432 + 24, 530, 340, 20, 14, C.faint),
        avatar("AM", 80 + index * 432 + 24, 556, 30, C.brand),
        avatar("SR", 80 + index * 432 + 54, 556, 30, C.good),
      ]),
      title("Start from a template", 80, 650, 600, 32, 22),
      ...([["Smartphone", "Mobile app", "Screens sized for a phone"], ["LayoutDashboard", "Dashboard", "Charts, tables and menus"], ["Megaphone", "Landing page", "A page that explains and sells"]] as const).flatMap(([iconName, name, note], index) => [
        panel(`${name} template`, 80 + index * 432, 704, 400, 104, { radius: 16 }),
        ...iconTile(iconName, 80 + index * 432 + 24, 730, 52),
        strong(name, 80 + index * 432 + 96, 736, 280, 17),
        copy(note, 80 + index * 432 + 96, 764, 280, 20, 14, C.faint),
      ]),
    ],
  };

  // 3. Reset password
  const send = primaryButton("Send reset link", 510, 476, 420, 52);
  const backToSignIn = outlineButton("Back to sign in", 510, 546, 420, 48);
  const reset: StarterScreenSpec = {
    key: "reset",
    name: "Reset password",
    device,
    widgets: [
      panel("Page", 0, 0, 1440, 900, { fill: C.soft, stroke: null, radius: 0 }),
      panel("Card", 450, 170, 540, 480, { radius: 22 }),
      ...iconTile("Lock", 510, 214, 56),
      title("Reset your password", 510, 292, 420, 44, 30),
      copy("Enter the email you signed up with and we will send you a link to choose a new password.", 510, 344, 420, 70, 16),
      field("Email address", "you@company.com", 510, 432, 420, "email"),
      send,
      backToSignIn,
    ],
  };

  // 4. Check your email
  const done = primaryButton("Back to sign in", 510, 440, 420, 52);
  const checkEmail: StarterScreenSpec = {
    key: "check",
    name: "Check your email",
    device,
    widgets: [
      panel("Page", 0, 0, 1440, 900, { fill: C.soft, stroke: null, radius: 0 }),
      panel("Card", 450, 190, 540, 400, { radius: 22 }),
      ...iconTile("Mail", 510, 234, 56, C.goodSoft, C.good),
      title("Check your email", 510, 312, 420, 44, 30),
      copy("We sent a password reset link to alex@company.com. It expires in one hour.", 510, 364, 420, 60, 16),
      done,
      copy("Did not get it? Check your spam folder.", 510, 520, 420, 22, 14, C.faint, "center"),
    ],
  };

  // 5. Create account
  const create = primaryButton("Create account", FORM, 540, WIDE, 52);
  const haveAccount = textLink("I already have an account", FORM, 620, WIDE, "center");
  const createAccount: StarterScreenSpec = {
    key: "create",
    name: "Create account",
    device,
    widgets: [
      ...brandPanel("Start with an idea. Finish with a prototype.", "\u201cI had a clickable flow to show my team before lunch. That used to take me a week.\u201d", "Jonas Weber", "Product Designer, Fable"),
      title("Create your account", FORM, 130, WIDE, 52, 36),
      copy("Free for 14 days. No credit card needed.", FORM, 190, WIDE, 24, 16),
      field("Full name", "Alex Morgan", FORM, 270, WIDE),
      field("Work email", "you@company.com", FORM, 360, WIDE, "email"),
      field("Password", "At least 8 characters", FORM, 450, WIDE, "password"),
      create,
      copy("By creating an account you agree to our Terms and Privacy Policy.", FORM, 600, WIDE, 20, 12, C.faint, "center"),
      haveAccount,
    ],
  };

  const links: StarterLink[] = [
    { from: "signin", widget: signIn, go: "home" },
    { from: "signin", widget: forgot, go: "reset" },
    { from: "signin", widget: toCreate, go: "create" },
    { from: "home", widget: signOut, go: "signin" },
    { from: "reset", widget: send, go: "check" },
    { from: "reset", widget: backToSignIn, back: true },
    { from: "check", widget: done, go: "signin" },
    { from: "create", widget: create, go: "home" },
    { from: "create", widget: haveAccount, go: "signin" },
  ];
  return createStarterFlow(project, "Sign in", [signInScreen, home, reset, checkEmail, createAccount], links);
}
