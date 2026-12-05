import type { Project, Widget } from "../project/schema";
import {
  artBlob,
  avatar,
  badge,
  bar,
  C,
  copy,
  createStarterFlow,
  field,
  icon,
  iconTile,
  make,
  panel,
  picture,
  presetById,
  primaryButton,
  strong,
  title,
  type StarterLink,
  type StarterScreenSpec,
} from "./templateKit";

const W = 393;

/** A small light button for the top corners of a phone screen. */
function cornerButton(label: string, x: number, width: number) {
  return make("button", label, x, 62, width, 40, { label, fontSize: 14, fontWeight: "bold", variant: "ghost", textColor: C.brand }, { fill: C.brandSoft, stroke: null, strokeWidth: 0, cornerRadius: 12 });
}

/** The tab bar at the bottom of the phone. */
function tabBar(active: "Home" | "Today" | "Profile"): Widget[] {
  const tabs: Array<["Home" | "Today" | "Profile", string]> = [["Home", "Home"], ["Today", "CalendarCheck"], ["Profile", "User"]];
  return [
    panel("Tab bar", 0, 736, W, 116, { fill: C.white, stroke: C.line, radius: 0 }),
    ...tabs.flatMap(([name, iconName], index) => {
      const x = 24 + index * 115;
      const color = name === active ? C.brand : C.faint;
      return [icon(iconName, x + 44, 752, 26, color), strong(name, x, 784, 115, 12, color, "center")];
    }),
  ];
}

export function createMobileProject(project: Project): Project {
  const device = presetById("iphone-15");
  const tasks: Array<[string, string, string]> = [["Design review", "10:30  \u00b7  Product team", "CalendarDays"], ["Send the weekly update", "Due today", "Mail"], ["Plan the next sprint", "Tomorrow", "ListChecks"]];

  // 1. Mobile app
  const summary = picture("Today", artBlob("#7d5df0", "#4f8df0"), 24, 140, 345, 168, 24);
  const getStarted = primaryButton("Get started", 24, 656, 345, 52);
  const seeAll = strong("See all", 280, 336, 89, 14, C.brand, "right");
  const home: StarterScreenSpec = {
    key: "home",
    name: "Mobile app",
    device,
    widgets: [
      avatar("AM", 24, 66, 44),
      copy("Good morning,", 80, 68, 200, 18, 14, C.muted),
      strong("Alex", 80, 88, 200, 22, C.ink),
      make("icon-button", "Notifications", 321, 66, 48, 48, { label: "Notifications", iconName: "Bell", iconColor: C.ink }, { fill: C.soft, stroke: C.line, strokeWidth: 1, cornerRadius: 24 }),
      summary,
      copy("Today", 48, 160, 200, 18, 14, "#e6dfff"),
      title("3 tasks, 1 done", 48, 184, 300, 34, 26, C.white),
      ...bar(48, 240, 297, 33, "#ffffff", "#8c78ee", 8),
      copy("Nice start. Keep it going.", 48, 260, 297, 20, 13, "#e6dfff"),
      title("Up next", 24, 332, 200, 28, 20),
      seeAll,
      ...tasks.flatMap(([name, when, iconName], index) => [
        panel(`${name} row`, 24, 372 + index * 88, 345, 76, { radius: 18 }),
        ...iconTile(iconName, 40, 388 + index * 88, 44),
        strong(name, 100, 390 + index * 88, 220, 15),
        copy(when, 100, 414 + index * 88, 220, 18, 13, C.faint),
        icon("ChevronRight", 337, 398 + index * 88, 20, C.faint),
      ]),
      getStarted,
      ...tabBar("Home"),
    ],
  };

  // 2. Today's list
  const listBack = cornerButton("Back", 24, 80);
  const addTask = primaryButton("Add a task", 24, 656, 345, 52);
  const items: Array<[string, string, boolean]> = [["Review pull requests", "9:00  \u00b7  Done", true], ["Design review", "10:30  \u00b7  Product team", false], ["Send the weekly update", "Due today", false], ["Plan the next sprint", "4:00 PM", false]];
  const list: StarterScreenSpec = {
    key: "list",
    name: "Today's list",
    device,
    widgets: [
      listBack,
      title("Today", 24, 120, 345, 40, 32),
      copy("Thursday, November 26", 24, 164, 345, 20, 15, C.muted),
      badge("All 4", 24, 204, 70, C.brandSoft, 30),
      badge("To do 3", 106, 204, 84, C.soft, 30),
      badge("Done 1", 202, 204, 80, C.soft, 30),
      ...items.flatMap(([name, when, done], index) => [
        panel(`${name} row`, 24, 256 + index * 92, 345, 80, { fill: done ? C.soft : C.white, radius: 18 }),
        done
          ? panel("Checked", 44, 282 + index * 92, 28, 28, { fill: C.brand, stroke: null, radius: 14 })
          : panel("Unchecked", 44, 282 + index * 92, 28, 28, { fill: C.white, stroke: "#c9c3de", strokeWidth: 2, radius: 14 }),
        ...(done ? [icon("Check", 49, 287 + index * 92, 18, C.white)] : []),
        strong(name, 92, 280 + index * 92, 250, 15, done ? C.faint : C.ink),
        copy(when, 92, 306 + index * 92, 250, 18, 13, C.faint),
      ]),
      addTask,
      ...tabBar("Today"),
    ],
  };

  // 3. New task
  const cancel = cornerButton("Cancel", 24, 90);
  const save = primaryButton("Save task", 24, 656, 345, 52);
  const newTask: StarterScreenSpec = {
    key: "new",
    name: "New task",
    device,
    widgets: [
      cancel,
      title("New task", 24, 120, 345, 40, 32),
      copy("Add something to your list for today.", 24, 164, 345, 20, 15, C.muted),
      field("Task name", "What needs doing?", 24, 232, 345),
      field("Date", "Today", 24, 318, 160),
      field("Time", "10:30 AM", 209, 318, 160),
      strong("Priority", 24, 396, 200, 14, C.ink),
      badge("Low", 24, 424, 80, C.soft, 36),
      badge("Medium", 116, 424, 100, C.brandSoft, 36),
      badge("High", 228, 424, 80, C.soft, 36),
      strong("Reminder", 24, 492, 200, 14, C.ink),
      panel("Reminder row", 24, 520, 345, 60, { radius: 14 }),
      icon("Bell", 44, 538, 24, C.brand),
      copy("15 minutes before", 84, 540, 240, 20, 15, C.text),
      save,
    ],
  };

  // 4. Task added
  const backToList = primaryButton("Back to today's list", 24, 656, 345, 52);
  const added: StarterScreenSpec = {
    key: "added",
    name: "Task added",
    device,
    widgets: [
      ...iconTile("Check", 148, 230, 96, C.goodSoft, C.good),
      title("Task added", 24, 360, 345, 40, 30, C.ink, "center"),
      copy("It is on your list for today at 10:30 AM, with a reminder 15 minutes before.", 40, 412, 313, 70, 16, C.muted, "center"),
      backToList,
    ],
  };

  const links: StarterLink[] = [
    { from: "home", widget: getStarted, go: "list" },
    { from: "home", widget: summary, go: "list" },
    { from: "home", widget: seeAll, go: "list" },
    { from: "list", widget: addTask, go: "new" },
    { from: "list", widget: listBack, back: true },
    { from: "new", widget: save, go: "added" },
    { from: "new", widget: cancel, back: true },
    { from: "added", widget: backToList, go: "list" },
  ];
  return createStarterFlow(project, "Mobile app", [home, list, newTask, added], links);
}

