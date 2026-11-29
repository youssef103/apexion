type NavigationClickEvent = Pick<
  MouseEvent,
  | "defaultPrevented"
  | "button"
  | "metaKey"
  | "ctrlKey"
  | "shiftKey"
  | "altKey"
  | "preventDefault"
  | "stopImmediatePropagation"
>;

type WorkflowAnchor = {
  href: string;
  target: string;
  download: boolean;
};

export function shouldGuardWorkflowNavigation(input: {
  event: NavigationClickEvent;
  anchor: WorkflowAnchor;
  currentHref: string;
  dirty: boolean;
  message: string;
  confirm: (message: string) => boolean;
}): boolean {
  const { event, anchor, currentHref, dirty, message, confirm } = input;
  if (
    !dirty ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    anchor.download ||
    (anchor.target !== "" && anchor.target !== "_self") ||
    new URL(anchor.href, currentHref).href === currentHref
  ) {
    return false;
  }

  if (confirm(message)) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}
