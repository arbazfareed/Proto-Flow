import type { Project } from "../project/schema";
import {
  C,
  copy,
  createStarterFlow,
  field,
  icon,
  iconTile,
  make,
  outlineButton,
  panel,
  presetById,
  primaryButton,
  rule,
  strong,
  title,
  type StarterLink,
  type StarterScreenSpec,
} from "./templateKit";

const LEFT = 80;
const WIDTH = 1280;

export function createDataTableProject(project: Project): Project {
  const device = presetById("desktop-1440-900");

  // The row every team member is drawn with. Its text comes from the dataset ({{item.name}} and so on).
  const memberName = make("text", "Member name", 22, 16, 380, 28, { text: "{{item.name}}", fontFamily: "Inter Variable", fontSize: 16, fontWeight: "bold", align: "left", lineHeight: 1.2 }, { fill: C.ink, fillOpacity: 1, stroke: null, strokeWidth: 0 });
  const memberRole = make("text", "Member role", 420, 16, 380, 28, { text: "{{item.role}}", fontFamily: "Inter Variable", fontSize: 15, fontWeight: "normal", align: "left", lineHeight: 1.2 }, { fill: C.muted, fillOpacity: 1, stroke: null, strokeWidth: 0 });
  const memberStatus = make("badge", "Member status", 1082, 15, 150, 30, { label: "{{item.status}}", color: C.brandDark }, { fill: C.brandSoft, stroke: null, strokeWidth: 0, cornerRadius: 10 });
  const memberDivider = make("rectangle", "Member row divider", 0, 71, 1280, 1, {}, { fill: C.line, fillOpacity: 1, stroke: null, strokeWidth: 0 });
  const repeater = make(
    "repeater",
    "Team members",
    LEFT,
    312,
    WIDTH,
    216,
    {
      label: "Team members",
      rowTemplate: { widgets: [memberName, memberRole, memberStatus, memberDivider] },
      dataset: [
        { name: "Alex Morgan", role: "Product designer", status: "Active" },
        { name: "Sam Rivera", role: "Frontend engineer", status: "Active" },
        { name: "Taylor Kim", role: "Product manager", status: "Invited" },
      ],
      layout: "vertical",
      gap: 0,
      rowHeight: 72,
      itemBinding: {},
    },
    { fill: C.white, fillOpacity: 1, stroke: null, strokeWidth: 0 },
  );

  // 1. Data table
  const invite = primaryButton("Invite member", LEFT + WIDTH - 170, 40, 170, 48);
  const stats: Array<[string, string, string, string]> = [["Members", "12", "Users", C.brand], ["Active now", "9", "Activity", C.good], ["Pending invites", "3", "MailPlus", "#d9822b"]];
  const team: StarterScreenSpec = {
    key: "team",
    name: "Data table",
    device,
    widgets: [
      title("Team", LEFT, 44, 500, 44, 32),
      copy("Manage access and keep your workspace in sync.", LEFT, 96, 640, 26, 17),
      invite,
      ...stats.flatMap(([label, value, iconName, color], index) => [
        panel(`${label} card`, LEFT + index * 296, 150, 280, 84, { radius: 16 }),
        ...iconTile(iconName, LEFT + index * 296 + 18, 168, 48, C.soft, color),
        strong(value, LEFT + index * 296 + 82, 164, 160, 24, C.ink),
        copy(label, LEFT + index * 296 + 82, 196, 180, 20, 14, C.faint),
      ]),
      make("search", "Search team members", 980, 164, 380, 46, { label: "Search members", placeholder: "Search by name or role", textColor: C.ink }, { fill: C.white, stroke: "#d4cfe6", strokeWidth: 1, cornerRadius: 12 }),
      panel("Table card", LEFT, 262, WIDTH, 310, { radius: 18 }),
      panel("Table header", LEFT + 1, 263, WIDTH - 2, 48, { fill: C.soft, stroke: null, radius: 17 }),
      strong("NAME", LEFT + 22, 279, 380, 12, C.faint),
      strong("ROLE", LEFT + 420, 279, 380, 12, C.faint),
      strong("STATUS", LEFT + 1082, 279, 150, 12, C.faint),
      repeater,
      rule(LEFT, 528, WIDTH),
      copy("Showing 3 of 12 members", LEFT + 22, 544, 400, 20, 14, C.faint),
      strong("Next page \u2192", LEFT + WIDTH - 140, 544, 120, 14, C.brand, "right"),
      title("Pending invitations", LEFT, 610, 500, 30, 22),
      panel("Pending card", LEFT, 654, WIDTH, 160, { radius: 18 }),
      ...([["Jordan Lee", "jordan@company.com", "Invited 2 days ago"], ["Casey Wu", "casey@company.com", "Invited today"]] as const).flatMap(([name, email, when], index) => [
        icon("Mail", LEFT + 24, 684 + index * 56, 22, C.faint),
        strong(name, LEFT + 64, 682 + index * 56, 260, 15, C.ink),
        copy(email, LEFT + 340, 683 + index * 56, 320, 20, 14, C.muted),
        copy(when, LEFT + 700, 683 + index * 56, 260, 20, 14, C.faint),
        strong("Resend", LEFT + WIDTH - 100, 683 + index * 56, 76, 14, C.brand, "right"),
        ...(index === 0 ? [rule(LEFT + 24, 728, WIDTH - 48)] : []),
      ]),
    ],
  };

  // 2. Invite member
  const send = primaryButton("Send invite", 480, 584, 230, 52);
  const cancel = outlineButton("Cancel", 730, 584, 230, 52);
  const inviteScreen: StarterScreenSpec = {
    key: "invite",
    name: "Invite member",
    device,
    widgets: [
      panel("Page", 0, 0, 1440, 900, { fill: C.soft, stroke: null, radius: 0 }),
      panel("Card", 440, 90, 560, 560, { radius: 22 }),
      ...iconTile("UserPlus", 480, 130, 56),
      title("Invite a member", 480, 208, 480, 44, 30),
      copy("They will get an email with a link to join your workspace.", 480, 258, 480, 48, 16),
      field("Full name", "Jordan Lee", 480, 350, 480),
      field("Work email", "jordan@company.com", 480, 430, 480, "email"),
      field("Role", "e.g. Product designer", 480, 510, 480),
      send,
      cancel,
    ],
  };

  // 3. Invite sent
  const backToTeam = primaryButton("Back to team", 520, 440, 400, 52);
  const sent: StarterScreenSpec = {
    key: "sent",
    name: "Invite sent",
    device,
    widgets: [
      panel("Page", 0, 0, 1440, 900, { fill: C.soft, stroke: null, radius: 0 }),
      panel("Card", 440, 170, 560, 420, { radius: 22 }),
      ...iconTile("Check", 680, 216, 80, C.goodSoft, C.good),
      title("Invitation sent", 480, 322, 480, 44, 30, C.ink, "center"),
      copy("They will show as Invited until they join.", 480, 374, 480, 28, 16, C.muted, "center"),
      backToTeam,
    ],
  };

  const links: StarterLink[] = [
    { from: "team", widget: invite, go: "invite" },
    { from: "invite", widget: send, go: "sent" },
    { from: "invite", widget: cancel, back: true },
    { from: "sent", widget: backToTeam, go: "team" },
  ];
  return createStarterFlow(project, "Data table", [team, inviteScreen, sent], links);
}
