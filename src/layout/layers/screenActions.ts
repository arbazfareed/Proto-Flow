/** Project edits made from the screen list: rename and duplicate. */
import { type Project, type Screen } from "../../project/schema";
import { useStore } from "../../store";

export function editProject(update: (project: Project) => Project): void {
  const current = useStore.getState();
  current.setProject({
    ...update(current.project),
    updatedAt: new Date().toISOString(),
  });
}

export function commitScreenRename(screenId: string, name: string): void {
  const normalized = name.trim().slice(0, 120);
  if (!normalized) return;
  if (useStore.getState().project.screens.find((screen) => screen.id === screenId)?.name === normalized) {
    return;
  }
  editProject((project) => ({
    ...project,
    screens: project.screens.map((screen) =>
      screen.id === screenId ? { ...screen, name: normalized } : screen,
    ),
  }));
}

export function duplicateScreen(screen: Screen): Screen {
  const groupIds = new Map<string, string>();
  const widgetIds = new Map<string, string>();
  const widgets = screen.widgets.map((widget) => {
    const id = crypto.randomUUID();
    widgetIds.set(widget.id, id);
    if (widget.groupId && !groupIds.has(widget.groupId)) {
      groupIds.set(widget.groupId, crypto.randomUUID());
    }
    return {
      ...widget,
      id,
      groupId: widget.groupId ? groupIds.get(widget.groupId) : undefined,
    };
  });
  return {
    ...screen,
    id: crypto.randomUUID(),
    name: `${screen.name} copy`.slice(0, 120),
    widgets,
    interactionRules: screen.interactionRules.map((rule) => ({
      ...rule,
      id: crypto.randomUUID(),
      actions: rule.actions.map((action) => ({
        ...action,
        target: widgetIds.get(action.target) ?? action.target,
      })),
    })),
  };
}
