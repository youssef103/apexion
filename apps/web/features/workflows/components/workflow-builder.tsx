"use client";

import { Card, SidebarProvider } from "@systemcraft/design-system/components";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { TestWorkflowDialog } from "./builder-tabs";
import { useWorkflowBuilder } from "@/features/workflows/hooks/use-workflow-builder";
import {
  WorkflowBuilderHeader,
  WorkflowPreflightBanner,
  WorkflowBuilderTabs,
  WorkflowConflictBanner,
  WorkflowBuilderBody,
  WorkflowAutosaveDialog,
} from "./workflow-builder-sections";

export function WorkflowBuilder({ id }: { id: string }) {
  const ctx = useWorkflowBuilder({ id });
  const {
    tA11y,
    document,
    mainMenuOpen,
    setMainMenuOpen,
    showTest,
    setShowTest,
  } = ctx;
  return (
    <div className="flex h-dvh min-h-0 flex-col">
      <WorkflowBuilderHeader ctx={ctx} />

      <WorkflowPreflightBanner ctx={ctx} />

      <WorkflowBuilderTabs ctx={ctx} />

      <WorkflowConflictBanner ctx={ctx} />

      <WorkflowBuilderBody ctx={ctx} />

      <WorkflowAutosaveDialog ctx={ctx} />

      {showTest ? (
        <div className="absolute inset-x-0 top-16 z-30 mx-auto max-w-2xl">
          <Card className="shadow-lg">
            <TestWorkflowDialog
              workflowId={id}
              document={document}
              open={showTest}
              onOpenChange={setShowTest}
            />
          </Card>
        </div>
      ) : null}

      {mainMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-label={tA11y("mainMenu")}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a"))
              setMainMenuOpen(false);
          }}
        >
          <button
            type="button"
            aria-label={tA11y("closeMainMenu")}
            className="absolute inset-0 bg-black/50"
            onClick={() => setMainMenuOpen(false)}
          />
          <div className="relative z-10 h-full shadow-xl">
            <SidebarProvider defaultOpen>
              <AppSidebar variant="inset" />
            </SidebarProvider>
          </div>
        </div>
      ) : null}
    </div>
  );
}
