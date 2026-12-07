import assert from "node:assert/strict";
import test from "node:test";
import { shouldGuardWorkflowNavigation } from "./workflow-navigation-guard.ts";

function clickEvent(
  overrides: Partial<
    Parameters<typeof shouldGuardWorkflowNavigation>[0]["event"]
  > = {},
) {
  let prevented = false;
  let stopped = false;
  return {
    event: {
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      preventDefault: () => {
        prevented = true;
      },
      stopImmediatePropagation: () => {
        stopped = true;
      },
      ...overrides,
    },
    wasPrevented: () => prevented,
    wasStopped: () => stopped,
  };
}

const currentHref = "https://app.example/en/dashboard/workflows/123";
const anchor = {
  href: "https://app.example/en/dashboard/workflows",
  target: "",
  download: false,
};

test("blocks client navigation when dirty changes should be kept", () => {
  const click = clickEvent();
  let prompt = "";

  const blocked = shouldGuardWorkflowNavigation({
    event: click.event,
    anchor,
    currentHref,
    dirty: true,
    message: "Unsaved changes. Leave this page?",
    confirm: (message) => {
      prompt = message;
      return false;
    },
  });

  assert.equal(blocked, true);
  assert.equal(prompt, "Unsaved changes. Leave this page?");
  assert.equal(click.wasPrevented(), true);
  assert.equal(click.wasStopped(), true);
});

test("allows client navigation after the user confirms discarding changes", () => {
  const click = clickEvent();
  const blocked = shouldGuardWorkflowNavigation({
    event: click.event,
    anchor,
    currentHref,
    dirty: true,
    message: "Unsaved changes. Leave this page?",
    confirm: () => true,
  });

  assert.equal(blocked, false);
  assert.equal(click.wasPrevented(), false);
});

test("does not prompt for clean, modified, same-page, or new-tab clicks", () => {
  let prompts = 0;
  const confirm = () => {
    prompts += 1;
    return false;
  };
  const common = {
    currentHref,
    message: "Unsaved changes. Leave this page?",
    confirm,
  };

  assert.equal(
    shouldGuardWorkflowNavigation({
      ...common,
      event: clickEvent().event,
      anchor,
      dirty: false,
    }),
    false,
  );
  assert.equal(
    shouldGuardWorkflowNavigation({
      ...common,
      event: clickEvent({ metaKey: true }).event,
      anchor,
      dirty: true,
    }),
    false,
  );
  assert.equal(
    shouldGuardWorkflowNavigation({
      ...common,
      event: clickEvent().event,
      anchor: { ...anchor, href: currentHref },
      dirty: true,
    }),
    false,
  );
  assert.equal(
    shouldGuardWorkflowNavigation({
      ...common,
      event: clickEvent().event,
      anchor: { ...anchor, target: "_blank" },
      dirty: true,
    }),
    false,
  );
  assert.equal(prompts, 0);
});
