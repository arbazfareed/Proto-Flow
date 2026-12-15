import type { Project, Widget } from "../project/schema";
import {
  copy,
  createStarterFlow,
  field,
  icon,
  iconTile,
  make,
  panel,
  presetById,
  rule,
  strong,
  title,
  type StarterLink,
  type StarterScreenSpec,
} from "./templateKit";

/** A warm palette for a home-goods shop. */
const W = { cream: "#f5f1e8", sand: "#e8dcc6", bronze: "#a48a63", ink: "#1f1b16", muted: "#6d655a", faint: "#9a9184", line: "#e5ddd0", good: "#3f7d5a", goodSoft: "#e2efe6" } as const;

function inkButton(label: string, x: number, y: number, width: number, height = 56) {
  return make("button", label, x, y, width, height, { label, fontSize: 16, fontWeight: "bold" }, { fill: W.ink, stroke: null, strokeWidth: 0, cornerRadius: 12 });
}

function lightButton(label: string, x: number, y: number, width: number, height = 48) {
  return make("button", label, x, y, width, height, { label, fontSize: 15, fontWeight: "bold", variant: "ghost", textColor: W.ink }, { fill: "#ffffff", stroke: W.ink, strokeWidth: 1.5, cornerRadius: 12 });
}

const text = (value: string, x: number, y: number, width: number, size = 15, color: string = W.muted, align = "left") =>
  copy(value, x, y, width, Math.ceil(size * 1.5), size, color, align);

function navigation() {
  const bag = make("icon-button", "Shopping bag", 1316, 24, 48, 48, { label: "Shopping bag", iconName: "ShoppingBag", iconColor: W.ink }, { fill: W.cream, stroke: W.line, strokeWidth: 1, cornerRadius: 14 });
  const widgets: Widget[] = [
    strong("FORMA", 64, 34, 140, 24, W.ink),
    text("Shop", 520, 38, 70, 15, W.ink),
    text("Collections", 620, 38, 110, 15, W.muted),
    text("About", 760, 38, 80, 15, W.muted),
    bag,
    rule(64, 92, 1312, W.line),
  ];
  return { widgets, bag };
}

/** A small lamp drawn from shapes, for the bag and the checkout. */
function miniLamp(x: number, y: number, size = 120): Widget[] {
  const k = size / 120;
  const part = (type: string, name: string, px: number, py: number, w: number, h: number, fill: string) =>
    make(type, name, x + px * k, y + py * k, w * k, h * k, { label: "" }, { fill, fillOpacity: 1, stroke: null, strokeWidth: 0, ...(type === "rectangle" ? { cornerRadius: 2 } : {}) });
  return [
    panel("Item picture", x, y, size, size, { fill: W.cream, stroke: null, radius: 16 }),
    part("rectangle", "Item stem", 56, 54, 8, 40, W.bronze),
    part("ellipse", "Item base", 38, 92, 44, 10, W.bronze),
    part("ellipse", "Item shade", 28, 18, 64, 46, W.sand),
  ];
}

function totals(x: number, y: number, width: number, rows: Array<[string, string]>, total: string): Widget[] {
  return [
    ...rows.flatMap(([label, value], index) => [text(label, x, y + index * 34, width / 2, 15, W.muted), strong(value, x + width / 2, y + index * 34, width / 2, 15, W.ink, "right")]),
    rule(x, y + rows.length * 34 + 6, width, W.line),
    strong("Total", x, y + rows.length * 34 + 24, width / 2, 18, W.ink),
    strong(total, x + width / 2, y + rows.length * 34 + 24, width / 2, 20, W.ink, "right"),
  ];
}

export function createStorefrontProject(project: Project): Project {
  const device = presetById("desktop-1440-900");
  const nav = () => navigation();

  // 1. Storefront
  const a = nav();
  const addToBag = inkButton("Add to bag", 912, 566, 464, 56);
  const swatches: Array<[string, string]> = [["Ivory", "#efe6d6"], ["Sand", "#d8c7a8"], ["Charcoal", "#3a352e"]];
  const storefront: StarterScreenSpec = {
    key: "storefront",
    name: "Storefront",
    device,
    canvasFill: W.cream,
    widgets: [
      ...a.widgets,
      panel("Product illustration", 64, 124, 640, 700, { fill: W.cream, stroke: null, radius: 24 }),
      make("ellipse", "Backdrop", 124, 190, 520, 520, { label: "" }, { fill: "#efe7d8", fillOpacity: 1, stroke: null, strokeWidth: 0 }),
      make("ellipse", "Floor shadow", 214, 716, 340, 44, { label: "" }, { fill: "#e7dccb", fillOpacity: 1, stroke: null, strokeWidth: 0 }),
      make("rectangle", "Lamp stem", 373, 420, 22, 300, { label: "" }, { fill: W.bronze, fillOpacity: 1, stroke: null, strokeWidth: 0, cornerRadius: 6 }),
      make("ellipse", "Lamp base", 264, 692, 240, 48, { label: "" }, { fill: W.bronze, fillOpacity: 1, stroke: null, strokeWidth: 0 }),
      make("ellipse", "Lamp shade", 234, 250, 300, 210, { label: "" }, { fill: W.sand, fillOpacity: 1, stroke: null, strokeWidth: 0 }),
      text("Home   /   Lighting", 760, 128, 400, 14, W.faint),
      make("badge", "New arrival", 760, 160, 116, 28, { label: "New arrival" }, { fill: W.sand, stroke: null, strokeWidth: 0 }),
      title("Sculpted ceramic table lamp", 760, 206, 616, 52, 38, W.ink),
      ...[0, 1, 2, 3, 4].map((index) => icon("Star", 760 + index * 24, 280, 20, "#d9a441")),
      text("4.9  (212 reviews)", 890, 280, 240, 14, W.muted),
      title("$148", 760, 324, 200, 52, 44, W.ink),
      text("Free delivery over $100", 880, 342, 260, 14, W.good),
      copy("Hand-glazed in small batches, with a linen shade that softens the light. Made for warm, quiet evenings.", 760, 400, 600, 64, 17, W.muted),
      strong("Finish", 760, 482, 200, 15, W.ink),
      ...swatches.flatMap(([name, color], index) => [
        make("ellipse", `${name} swatch`, 760 + index * 110, 512, 36, 36, { label: "" }, { fill: color, fillOpacity: 1, stroke: index === 0 ? W.ink : W.line, strokeWidth: index === 0 ? 2 : 1 }),
        text(name, 804 + index * 110, 520, 70, 14, W.muted),
      ]),
      panel("Quantity box", 760, 566, 130, 56, { fill: "#ffffff", stroke: W.line, radius: 12 }),
      strong("\u2212", 776, 582, 24, 20, W.ink, "center"),
      strong("1", 812, 584, 28, 17, W.ink, "center"),
      strong("+", 850, 582, 24, 20, W.ink, "center"),
      addToBag,
      rule(760, 660, 616, W.line),
      ...([["Truck", "Free delivery", "On orders over $100"], ["RotateCcw", "30-day returns", "No questions asked"], ["ShieldCheck", "2-year warranty", "Against defects"]] as const).flatMap(([iconName, name, note], index) => [
        icon(iconName, 760 + index * 210, 692, 24, W.bronze),
        strong(name, 794 + index * 210, 690, 170, 14, W.ink),
        text(note, 794 + index * 210, 712, 170, 12, W.faint),
      ]),
    ],
  };

  // 2. Bag
  const b = nav();
  const checkout = inkButton("Checkout", 936, 478, 424, 56);
  const keepShopping = lightButton("Continue shopping", 936, 546, 424, 50);
  const suggestions: Array<[string, string]> = [["Linen throw", "$64"], ["Oak side table", "$210"], ["Wool rug", "$320"]];
  const bag: StarterScreenSpec = {
    key: "bag",
    name: "Bag",
    device,
    canvasFill: W.cream,
    widgets: [
      ...b.widgets,
      title("Your bag", 64, 124, 500, 48, 34, W.ink),
      text("1 item", 64, 178, 200, 15, W.faint),
      panel("Bag item", 64, 214, 820, 168, { stroke: W.line, radius: 18 }),
      ...miniLamp(88, 238, 120),
      strong("Sculpted ceramic table lamp", 236, 244, 460, 17, W.ink),
      text("Ivory finish, linen shade", 236, 274, 420, 14, W.muted),
      text("Qty 1", 236, 304, 100, 14, W.muted),
      text("Remove", 236, 332, 100, 13, W.faint),
      strong("$148.00", 720, 246, 140, 17, W.ink, "right"),
      title("You might also like", 64, 420, 500, 32, 22, W.ink),
      ...suggestions.flatMap(([name, price], index) => [
        panel(`${name} card`, 64 + index * 280, 470, 260, 190, { fill: W.cream, stroke: null, radius: 18 }),
        make("ellipse", `${name} picture`, 64 + index * 280 + 90, 494, 80, 80, { label: "" }, { fill: W.sand, fillOpacity: 1, stroke: null, strokeWidth: 0 }),
        strong(name, 64 + index * 280 + 20, 596, 220, 15, W.ink),
        text(price, 64 + index * 280 + 20, 620, 220, 14, W.muted),
      ]),
      panel("Order summary", 912, 214, 464, 400, { stroke: W.line, radius: 20 }),
      strong("Order summary", 936, 240, 380, 18, W.ink),
      ...totals(936, 292, 424, [["Subtotal", "$148.00"], ["Delivery", "Free"], ["Estimated tax", "$11.84"]], "$159.84"),
      checkout,
      keepShopping,
    ],
  };

  // 3. Checkout
  const c = nav();
  const placeOrder = inkButton("Place order", 936, 420, 424, 56);
  const backToBag = lightButton("Back to bag", 936, 488, 424, 50);
  const checkoutScreen: StarterScreenSpec = {
    key: "checkout",
    name: "Checkout",
    device,
    canvasFill: W.cream,
    widgets: [
      ...c.widgets,
      title("Checkout", 64, 124, 500, 48, 34, W.ink),
      strong("Contact", 64, 196, 300, 17, W.ink),
      field("Email address", "alex@example.com", 64, 248, 800, "email"),
      strong("Shipping", 64, 326, 300, 17, W.ink),
      field("Full name", "Alex Morgan", 64, 378, 800),
      field("Street address", "123 Maple Street", 64, 468, 800),
      field("City", "Portland", 64, 558, 392),
      field("ZIP code", "97201", 472, 558, 392),
      strong("Payment", 64, 640, 300, 17, W.ink),
      field("Card number", "1234 5678 9012 3456", 64, 692, 800),
      field("Expiry", "MM / YY", 64, 782, 392),
      field("CVC", "123", 472, 782, 392),
      panel("Summary", 912, 124, 464, 420, { stroke: W.line, radius: 20 }),
      ...miniLamp(936, 148, 88),
      strong("Ceramic table lamp", 1040, 166, 320, 16, W.ink),
      text("Ivory  \u00b7  Qty 1", 1040, 192, 320, 14, W.muted),
      ...totals(936, 280, 424, [["Subtotal", "$148.00"], ["Delivery", "Free"], ["Estimated tax", "$11.84"]], "$159.84"),
      placeOrder,
      backToBag,
    ],
  };

  // 4. Order confirmed
  const c4 = nav();
  const backToShop = inkButton("Back to the shop", 520, 640, 400, 56);
  const confirmed: StarterScreenSpec = {
    key: "confirmed",
    name: "Order confirmed",
    device,
    canvasFill: W.cream,
    widgets: [
      ...c4.widgets,
      ...iconTile("Check", 656, 140, 128, W.goodSoft, W.good),
      title("Thank you, Alex!", 320, 300, 800, 56, 42, W.ink, "center"),
      text("Order #2048 is confirmed. A receipt is on its way to alex@example.com.", 320, 372, 800, 17, W.muted, "center"),
      panel("Order card", 440, 436, 560, 170, { fill: W.cream, stroke: null, radius: 20 }),
      ...miniLamp(468, 462, 118),
      strong("Ceramic table lamp", 612, 474, 360, 16, W.ink),
      text("Ivory  \u00b7  Qty 1", 612, 500, 360, 14, W.muted),
      icon("Truck", 612, 544, 20, W.bronze),
      text("Arrives Thursday, December 3", 642, 545, 320, 14, W.muted),
      backToShop,
    ],
  };

  const links: StarterLink[] = [
    { from: "storefront", widget: addToBag, go: "bag" },
    { from: "storefront", widget: a.bag, go: "bag" },
    { from: "bag", widget: checkout, go: "checkout" },
    { from: "bag", widget: keepShopping, go: "storefront" },
    { from: "bag", widget: b.bag, go: "bag" },
    { from: "checkout", widget: placeOrder, go: "confirmed" },
    { from: "checkout", widget: backToBag, go: "bag" },
    { from: "confirmed", widget: backToShop, go: "storefront" },
  ];
  return createStarterFlow(project, "Storefront", [storefront, bag, checkoutScreen, confirmed], links);
}
