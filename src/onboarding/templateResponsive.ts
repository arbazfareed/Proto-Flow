import type { Project, Widget } from "../project/schema";
import {
  artBlob,
  badge,
  C,
  copy,
  createStarterFlow,
  field,
  fluid,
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

const LEFT = 120;
const MOBILE_X = 24;
const MOBILE_W = 342;
const TABLET_X = 56;
const TABLET_W = 656;

/** For a single-column screen: on a phone and a tablet every widget keeps its row and just narrows. */
function narrowing(items: Widget[]): Widget[] {
  return items.map((item) =>
    fluid(
      item,
      { x: MOBILE_X, width: Math.min(item.width, MOBILE_W) },
      { x: TABLET_X, width: Math.min(item.width, TABLET_W) },
    ),
  );
}

/** The top bar. On a phone the links are hidden and the button moves to the corner. */
function navigation(current: string) {
  const work = strong("Work", 880, 44, 80, 16, current === "Work" ? C.brand : C.text);
  const about = strong("Studio", 980, 44, 80, 16, C.text);
  const contact = strong("Contact", 1080, 44, 80, 16, current === "Contact" ? C.brand : C.text);
  const talk = primaryButton("Let's talk", 1200, 30, 120, 44);
  const widgets = [
    fluid(panel("Logo mark", LEFT, 38, 28, 28, { fill: C.brand, stroke: null, radius: 9 }), { x: MOBILE_X }, { x: TABLET_X }),
    fluid(strong("Fern", LEFT + 40, 38, 120, 24), { x: MOBILE_X + 40 }, { x: TABLET_X + 40 }),
    fluid(work, { visible: false }, { x: 330 }),
    fluid(about, { visible: false }, { x: 420 }),
    fluid(contact, { visible: false }, { x: 510 }),
    fluid(talk, { x: 262, width: 104 }, { x: 612, width: 100 }),
    fluid(rule(LEFT, 100, 1200), { x: MOBILE_X, width: MOBILE_W }, { x: TABLET_X, width: TABLET_W }),
  ];
  return { widgets, contact, talk };
}

export function createResponsiveProject(project: Project): Project {
  const device = presetById("desktop-1440-900");

  // 1. Responsive web
  const nav = navigation("Home");
  const headline = fluid(title("Design that adapts to every screen.", LEFT, 160, 640, 150, 46), { x: MOBILE_X, y: 112, width: MOBILE_W, height: 160 }, { x: TABLET_X, y: 130, width: TABLET_W, height: 112 });
  const lead = fluid(copy("Fern is a small studio that builds calm, fast websites. Switch the viewport above to watch this page reflow.", LEFT, 326, 540, 84, 18), { x: MOBILE_X, y: 288, width: MOBILE_W, height: 100 }, { x: TABLET_X, y: 258, width: TABLET_W, height: 60 });
  const getStarted = fluid(primaryButton("Get started", LEFT, 430, 170, 52), { x: MOBILE_X, y: 408, width: 168 }, { x: TABLET_X, y: 342 });
  const seeWork = fluid(outlineButton("See the work", LEFT + 190, 430, 170, 52), { x: 204, y: 408, width: 162 }, { x: 246, y: 342 });
  // A picture keeps its own size, so each layout has its own: only one is shown at a time.
  const art = artBlob("#3fc6a2", "#4f8df0");
  const hero = fluid(picture("Hero picture", art, 800, 150, 520, 420, 28), { visible: false }, { visible: false });
  const heroPhone = fluid({ ...picture("Hero picture (phone)", art, MOBILE_X, 488, MOBILE_W, 280, 24), visible: false }, { visible: true });
  const heroTablet = fluid({ ...picture("Hero picture (tablet)", art, TABLET_X, 430, TABLET_W, 320, 24), visible: false }, { visible: false }, { visible: true });
  const columns: Array<[string, string, string]> = [["Layers", "Fluid layouts", "Sections that stretch, stack and wrap without breaking."], ["Smartphone", "Made for phones", "Large tap targets and readable text at every size."], ["Gauge", "Quick to load", "Light pages that feel instant, even on a slow network."]];
  const features: Widget[] = columns.flatMap(([iconName, name, note], index) => {
    const x = LEFT + index * 400;
    const tabletX = TABLET_X + index * 232;
    return [
      fluid(icon(iconName, x, 640, 30, C.brand), { visible: false }, { x: tabletX, y: 790 }),
      fluid(strong(name, x, 688, 340, 19), { visible: false }, { x: tabletX, y: 836, width: 216 }),
      fluid(copy(note, x, 720, 340, 54, 16), { visible: false }, { x: tabletX, y: 868, width: 216, height: 80 }),
    ];
  });
  const home: StarterScreenSpec = {
    key: "home",
    name: "Responsive web",
    device,
    widgets: [headline, ...nav.widgets, lead, getStarted, seeWork, hero, heroPhone, heroTablet, ...features],
  };

  // 2. Features
  const featuresNav = navigation("Work");
  const toContact = primaryButton("Contact us", LEFT, 700, 180, 52);
  const featuresBack = outlineButton("Back", LEFT + 200, 700, 120, 52);
  const rows: Array<[string, string, string]> = [["Layers", "Fluid layouts", "Sections stretch, stack and wrap, so nothing breaks on any screen."], ["Smartphone", "Made for phones", "Large tap targets, readable text and thumb-friendly navigation at every size."], ["Gauge", "Quick to load", "Light pages and sharp images that feel instant, even on a slow network."]];
  const featuresScreen: StarterScreenSpec = {
    key: "features",
    name: "Features",
    device,
    widgets: [
      ...featuresNav.widgets,
      ...narrowing([
        badge("What we do", LEFT, 150, 118, C.brandSoft, 30),
        title("Built to flex", LEFT, 196, 700, 56, 44),
        copy("Three ideas behind every site we make.", LEFT, 262, 700, 28, 18),
      ]),
      ...rows.flatMap(([iconName, name, note], index) =>
        narrowing([
          panel(`${name} card`, LEFT, 320 + index * 124, 700, 108, { radius: 18 }),
        ]).concat([
          fluid(iconTile(iconName, LEFT + 24, 346 + index * 124, 52)[0], { x: MOBILE_X + 16 }, { x: TABLET_X + 16 }),
          fluid(iconTile(iconName, LEFT + 24, 346 + index * 124, 52)[1], { x: MOBILE_X + 29 }, { x: TABLET_X + 29 }),
          fluid(strong(name, LEFT + 100, 340 + index * 124, 560, 17), { x: MOBILE_X + 84, width: 250 }, { x: TABLET_X + 84, width: 560 }),
          fluid(copy(note, LEFT + 100, 366 + index * 124, 560, 44, 14), { x: MOBILE_X + 84, width: 250 }, { x: TABLET_X + 84, width: 560 }),
        ]),
      ),
      ...narrowing([toContact]),
      fluid(featuresBack, { x: MOBILE_X + 196, width: 100 }, { x: TABLET_X + 196, width: 120 }),
    ],
  };

  // 3. Contact
  const contactNav = navigation("Contact");
  const send = primaryButton("Send message", LEFT, 560, 220, 52);
  const contactBack = outlineButton("Back", LEFT + 240, 560, 120, 52);
  const contact: StarterScreenSpec = {
    key: "contact",
    name: "Contact",
    device,
    widgets: [
      ...contactNav.widgets,
      ...narrowing([
        title("Get in touch", LEFT, 160, 700, 56, 44),
        copy("Tell us a little about your project and we will reply within a day.", LEFT, 226, 600, 56, 18),
        field("Your name", "Alex Morgan", LEFT, 340, 560),
        field("Email address", "you@company.com", LEFT, 430, 560, "email"),
        field("About the project", "A new site for our shop", LEFT, 520, 560),
      ]),
      fluid(send, { x: MOBILE_X, y: 600, width: 200 }, { x: TABLET_X, y: 600, width: 220 }),
      fluid(contactBack, { x: MOBILE_X + 216, y: 600, width: 100 }, { x: TABLET_X + 240, y: 600, width: 120 }),
    ],
  };

  // 4. Thanks
  const backHome = primaryButton("Back to home", 520, 520, 400, 52);
  const thanks: StarterScreenSpec = {
    key: "thanks",
    name: "Thanks",
    device,
    widgets: [
      panel("Page", 0, 0, 1440, 900, { fill: C.soft, stroke: null, radius: 0 }),
      ...iconTile("Check", 656, 190, 128, C.goodSoft, C.good).map((item) => fluid(item, { x: item.x - 656 + 131 }, { x: item.x - 656 + 320 })),
      fluid(title("Thanks, we will be in touch", 360, 360, 720, 56, 40, C.ink, "center"), { x: MOBILE_X, y: 360, width: MOBILE_W, height: 100 }, { x: TABLET_X, y: 360, width: TABLET_W, height: 56 }),
      fluid(copy("Your message is on its way. Expect a reply from a real person within one working day.", 440, 436, 560, 60, 18, C.muted, "center"), { x: MOBILE_X, y: 476, width: MOBILE_W }, { x: TABLET_X + 40, y: 436, width: 576 }),
      fluid(backHome, { x: MOBILE_X, y: 580, width: MOBILE_W }, { x: TABLET_X + 128, y: 520, width: 400 }),
    ],
  };

  const links: StarterLink[] = [
    { from: "home", widget: getStarted, go: "features" },
    { from: "home", widget: seeWork, go: "features" },
    { from: "home", widget: nav.contact, go: "contact" },
    { from: "home", widget: nav.talk, go: "contact" },
    { from: "features", widget: toContact, go: "contact" },
    { from: "features", widget: featuresBack, back: true },
    { from: "features", widget: featuresNav.talk, go: "contact" },
    { from: "contact", widget: send, go: "thanks" },
    { from: "contact", widget: contactBack, back: true },
    { from: "thanks", widget: backHome, go: "home" },
  ];
  return createStarterFlow(project, "Responsive web", [home, featuresScreen, contact, thanks], links);
}
