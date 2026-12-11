"use client";

import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import { PlayIcon, SquareIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { WorkflowDocument, WorkflowSettings } from "@systemcraft/shared";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { client, orpc } from "@/lib/orpc/client";

// ---------------------------------------------------------------------------
// Settings tab

export function WorkflowSettingsTab({
  document,
  onChange,
}: {
  document: WorkflowDocument;
  onChange: (settings: WorkflowSettings) => void;
}) {
  const settings = document.settings;
  const set = (patch: Partial<WorkflowSettings>) =>
    onChange({ ...settings, ...patch });

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-6 py-8">
      <div>
        <h2 className="font-display text-2xl tracking-[-0.03em]">
          Workflow settings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure how this workflow runs, including its default options and
          behavior.
        </p>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="border-b px-5 py-3 text-sm font-medium">Contact</div>
        <div className="divide-y">
          <SettingRow
            title="Allow re-entry"
            description="Allow a contact to re-enter this workflow after they've left it."
            checked={settings.allowReentry}
            onChange={(value) => set({ allowReentry: value })}
          />
          <SettingRow
            title="Allow multiple opportunities"
            description="Allow a contact with multiple opportunities to enter as separate executions."
            checked={settings.allowMultipleOpportunities}
            onChange={(value) => set({ allowMultipleOpportunities: value })}
          />
          <SettingRow
            title="Stop on response"
            description="End this workflow when the contact responds to a message."
            checked={settings.stopOnResponse}
            onChange={(value) => set({ stopOnResponse: value })}
          />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="border-b px-5 py-3 text-sm font-medium">
          Communication
        </div>
        <div className="divide-y">
          <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="buildertabs-timezone">Timezone</FieldLabel>
              <Select
                value={settings.timezone}
                onValueChange={(value) =>
                  set({ timezone: value ?? "Account timezone" })
                }
              >
                <SelectTrigger id="buildertabs-timezone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Account timezone">
                    Account timezone
                  </SelectItem>
                  <SelectItem value="UTC">UTC</SelectItem>
                  <SelectItem value="Europe/Berlin">Europe/Berlin</SelectItem>
                  <SelectItem value="America/New_York">
                    America/New_York
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <SettingRow
            title="Specific time"
            description="Restrict actions from being sent outside the window you define."
            checked={settings.specificTime}
            onChange={(value) => set({ specificTime: value })}
          />
          <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="buildertabs-fromname">From name</FieldLabel>
              <Input
                id="buildertabs-fromname"
                value={settings.fromName}
                onChange={(event) => set({ fromName: event.target.value })}
                placeholder="Sender name"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="buildertabs-fromemail">
                From email
              </FieldLabel>
              <Input
                id="buildertabs-fromemail"
                value={settings.fromEmail}
                onChange={(event) => set({ fromEmail: event.target.value })}
                placeholder="sender@example.com"
              />
            </Field>
          </div>
        </div>
      </Card>
    </div>
  );
}

function SettingRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="max-w-xl">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Enrollment history and execution logs

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

export function EnrollmentHistoryTab({ workflowId }: { workflowId: string }) {
  const { data } = useSuspenseQuery(
    orpc.workflows.enrollments.queryOptions({
      input: { workflowId, page: 1, pageSize: 30 },
    }),
  );
  const cols = useTableColumns("workflow-enrollment-history", [
    { id: "contact", label: "Contact", locked: true },
    { id: "status", label: "Status" },
    { id: "started", label: "Started" },
    { id: "finished", label: "Finished" },
  ]);
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl tracking-[-0.03em]">
            Enrollment history
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Contacts that entered this workflow.
          </p>
        </div>
        <ManageFieldsButton manager={cols.managerProps} />
      </div>
      <Card className="mt-5 overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Contact</TableHead>
              {cols.isVisible("status") && <TableHead>Status</TableHead>}
              {cols.isVisible("started") && <TableHead>Started</TableHead>}
              {cols.isVisible("finished") && <TableHead>Finished</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={cols.visibleIds.length}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  No enrollments yet. Publish the workflow to start enrolling
                  contacts.
                </TableCell>
              </TableRow>
            ) : (
              data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">
                    {item.contactKey}
                  </TableCell>
                  {cols.isVisible("status") && (
                    <TableCell>
                      <Badge variant="secondary">{item.status}</Badge>
                    </TableCell>
                  )}
                  {cols.isVisible("started") && (
                    <TableCell>{formatDate(item.startedAt)}</TableCell>
                  )}
                  {cols.isVisible("finished") && (
                    <TableCell>
                      {item.finishedAt ? formatDate(item.finishedAt) : "—"}
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

export function ExecutionLogsTab({ workflowId }: { workflowId: string }) {
  const { data } = useSuspenseQuery(
    orpc.workflows.logs.queryOptions({
      input: { workflowId, page: 1, pageSize: 50 },
    }),
  );
  const cols = useTableColumns("workflow-execution-logs", [
    { id: "time", label: "Time", locked: true },
    { id: "step", label: "Step" },
    { id: "status", label: "Status" },
    { id: "detail", label: "Detail" },
  ]);
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl tracking-[-0.03em]">
            Execution logs
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            What happened on each run, in order.
          </p>
        </div>
        <ManageFieldsButton manager={cols.managerProps} />
      </div>
      <Card className="mt-5 overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              {cols.isVisible("step") && <TableHead>Step</TableHead>}
              {cols.isVisible("status") && <TableHead>Status</TableHead>}
              {cols.isVisible("detail") && <TableHead>Detail</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={cols.visibleIds.length}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  No steps have run yet.
                </TableCell>
              </TableRow>
            ) : (
              data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{formatDate(item.createdAt)}</TableCell>
                  {cols.isVisible("step") && (
                    <TableCell className="font-medium">
                      <span className="inline-flex items-center gap-2">
                        {item.status === "waiting" ? (
                          <SquareIcon
                            className="size-3.5 text-primary"
                            aria-hidden="true"
                          />
                        ) : null}
                        {item.stepName}
                      </span>
                    </TableCell>
                  )}
                  {cols.isVisible("status") && (
                    <TableCell>
                      <Badge
                        variant={
                          item.status === "failed" ? "destructive" : "secondary"
                        }
                      >
                        {item.status}
                      </Badge>
                    </TableCell>
                  )}
                  {cols.isVisible("detail") && (
                    <TableCell className="max-w-md truncate text-muted-foreground">
                      {item.message}
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Test workflow

export function TestWorkflowDialog({
  workflowId,
  document,
  open,
  onOpenChange,
}: {
  workflowId: string;
  document: WorkflowDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  void open;
  const [email, setEmail] = useState("test@example.com");
  const test = useMutation({
    mutationFn: () =>
      client.workflows.test({
        id: workflowId,
        document,
        contact: {
          email,
          firstName: "Test",
          lastName: "Contact",
          tags: ["test"],
        },
      }),
  });
  const steps = useMemo(() => test.data?.steps ?? [], [test.data]);

  return (
    <Card className="mx-auto w-full max-w-2xl p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold">Test workflow</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Run a simulation with fake contact data. Nothing is saved.
          </p>
        </div>
        <Button
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate()}
        >
          <PlayIcon className="size-4" />{" "}
          {test.isPending ? "Running…" : "Run test"}
        </Button>
      </div>
      <div className="mt-4">
        <Field>
          <FieldLabel htmlFor="buildertabs-testcontactemail">
            Test contact email
          </FieldLabel>
          <Input
            id="buildertabs-testcontactemail"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
      </div>
      {test.data ? (
        <div className="mt-4 rounded-lg border bg-muted/30 p-3">
          <p className="text-sm font-medium">{test.data.message}</p>
          <ol className="mt-2 space-y-1 text-sm">
            {steps.map((step) => (
              <li
                key={step.nodeId}
                className="flex items-center gap-2 text-muted-foreground"
              >
                <Badge variant="secondary">{step.status}</Badge>
                <span>{step.name}</span>
                <span className="text-xs">— {step.detail}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {test.isError ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {test.error instanceof Error
            ? test.error.message
            : "The test failed."}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end">
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      </div>
    </Card>
  );
}
