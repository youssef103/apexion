"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  CollisionDetection,
  DndContext,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  CalendarIcon,
  CheckIcon,
  EllipsisVerticalIcon,
  ListIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SquareKanbanIcon,
  TagIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@systemcraft/design-system/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/ui/table";
import { Checkbox } from "@systemcraft/design-system/ui/checkbox";
import type {
  CrmTask,
  CrmTaskBoard,
  CrmTaskColumn,
  CrmTaskPriority,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { crmErrorMessage } from "../crm-errors";
import { formatDate } from "../format";
import { TaskDrawer } from "./task-drawer";
import {
  formatTaskDue,
  taskPriorityLabels,
  taskStatusLabels,
} from "./task-status";

/** The tabs' views; `done` is the server's all-view filtered client-side. */
const TASK_TABS = ["all", "due_today", "overdue", "upcoming", "done"] as const;
type TaskTab = (typeof TASK_TABS)[number];

const TASK_TAB_LABELS = (
  t: (key: string) => string,
): Record<TaskTab, string> => ({
  all: t("all"),
  due_today: t("dueToday"),
  overdue: t("overdue"),
  upcoming: t("upcoming"),
  done: t("done"),
});

function isTaskTab(value: string): value is TaskTab {
  return TASK_TABS.includes(value as TaskTab);
}

const EMPTY_MESSAGES = (
  t: (key: string) => string,
): Record<TaskTab, string> => ({
  all: t("noTasksYetAddOneToKeepWorkOnYourContactsMoving"),
  due_today: t("nothingIsDueToday"),
  overdue: t("nothingIsOverdue"),
  upcoming: t("noUpcomingTasks"),
  done: t("noFinishedTasksYet"),
});

/** One tone per urgency, in the dashboard's status hues. */
const TASK_PRIORITY_TONES: Record<CrmTaskPriority, string> = {
  none: "border-border text-muted-foreground",
  low: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  medium:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  high: "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200",
  urgent:
    "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

/**
 * The optimistic shape of a column move: the completion timestamp follows
 * the target column's terminal flag so the checkbox, dot, and strikethrough
 * keep telling the truth until the server answer invalidates the list.
 */
function optimisticTaskMove(
  task: CrmTask,
  column: CrmTaskColumn,
  boardId: string,
): CrmTask {
  const enterDone = column.terminal && !task.doneAt;
  const leaveDone = !column.terminal && task.doneAt;
  if (!enterDone && !leaveDone) {
    return { ...task, columnId: column.id, boardId, columnName: column.name };
  }
  if (enterDone) {
    return {
      ...task,
      columnId: column.id,
      boardId,
      columnName: column.name,
      status: "done",
      doneAt: new Date().toISOString(),
    };
  }
  let status: CrmTask["status"] = "no_due_date";
  if (task.dueAt) {
    const due = new Date(task.dueAt);
    const now = new Date();
    status =
      due < now
        ? "overdue"
        : due.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
          ? "due_today"
          : "upcoming";
  }
  return {
    ...task,
    columnId: column.id,
    boardId,
    columnName: column.name,
    status,
    doneAt: null,
  };
}

type TaskSnapshot = [readonly unknown[], { tasks: CrmTask[] } | undefined][];

/**
 * Moves a task between board columns, optimistic like the Opportunities
 * board: the card lands in the new column at once and a failed write
 * restores the list.
 */
function useTaskColumnMove(boardId: string | null) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const key = orpc.crm.listTasks.key();
  const listQueryKey = orpc.crm.listTasks.key({ type: "query" });

  return useMutation({
    mutationFn: async (input: { id: string; column: CrmTaskColumn }) => {
      const [error, task] = await safe(
        client.crm.setTaskColumn({ id: input.id, columnId: input.column.id }),
      );
      if (!task) throw error ?? new Error(t("couldnTSaveThisTaskTryAgain"));
      return task;
    },
    onMutate: async (input): Promise<TaskSnapshot> => {
      if (!boardId) return [];
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueriesData<{ tasks: CrmTask[] }>({
        queryKey: listQueryKey,
      });
      const targetBoardId = boardId;
      queryClient.setQueriesData<{ tasks: CrmTask[] }>(
        { queryKey: listQueryKey },
        (current) =>
          current
            ? {
                tasks: current.tasks.map((task) =>
                  task.id === input.id
                    ? optimisticTaskMove(task, input.column, targetBoardId)
                    : task,
                ),
              }
            : current,
      );
      return previous;
    },
    onError: (_error, _input, previous) => {
      if (previous) {
        for (const [queryKey, data] of previous) {
          queryClient.setQueryData(queryKey, data, { updatedAt: Date.now() });
        }
      }
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

function useTaskColumnReorder() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { boardId: string; ids: readonly string[] }) => {
      const [error, board] = await safe(
        client.crm.reorderTaskColumns({
          boardId: input.boardId,
          ids: [...input.ids],
        }),
      );
      if (!board) throw error ?? new Error(t("theColumnCouldnTSavedTryAgain"));
      return board;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTaskBoards.key(),
      });
    },
  });
}

/**
 * The workspace's CRM tasks on named boards. The server serves the all,
 * due-today, overdue, and upcoming views; the done tab filters the all view
 * by task status. The board groups tasks by column and drags between them;
 * rows and cards share one ordering: due date first, priority second.
 */
export function TasksTab() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [view, setView] = useState<TaskTab>("all");
  const [layout, setLayout] = useState<"list" | "board">("board");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CrmTask | null>(null);
  const [deleting, setDeleting] = useState<CrmTask | null>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [boardDialog, setBoardDialog] = useState<{
    board: CrmTaskBoard | null;
  } | null>(null);
  const [renamingBoard, setRenamingBoard] = useState<CrmTaskBoard | null>(null);
  const [deletingBoard, setDeletingBoard] = useState<CrmTaskBoard | null>(null);
  const [columnDialog, setColumnDialog] = useState<{
    column: CrmTaskColumn | null;
  } | null>(null);
  const [renamingColumn, setRenamingColumn] = useState<CrmTaskColumn | null>(
    null,
  );
  const [deletingColumn, setDeletingColumn] = useState<CrmTaskColumn | null>(
    null,
  );

  const {
    data: { tasks },
  } = useSuspenseQuery(
    orpc.crm.listTasks.queryOptions({
      input: { view: view === "done" ? "all" : view },
    }),
  );
  const { data: boardsData, isPending: boardsPending } = useQuery(
    orpc.crm.listTaskBoards.queryOptions(),
  );
  const boards = boardsData?.boards ?? [];
  const activeBoard =
    boards.find((board) => board.id === boardId) ?? boards[0] ?? null;
  const boardColumns = activeBoard?.columns ?? [];

  const invalidateBoards = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listTaskBoards.key(),
    });
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTasks.key() });
  };
  const createBoard = useMutation({
    mutationFn: async (name: string) => {
      const [error, board] = await safe(client.crm.createTaskBoard({ name }));
      if (!board) throw error ?? new Error(t("theBoardCouldnTSavedTryAgain"));
      return board;
    },
    onSuccess: (board) => {
      setBoardId(board.id);
      setBoardDialog(null);
      invalidateBoards();
    },
  });
  const renameBoard = useMutation({
    mutationFn: async (input: { id: string; name: string }) => {
      const [error, board] = await safe(client.crm.renameTaskBoard(input));
      if (!board) throw error ?? new Error(t("theBoardCouldnTSavedTryAgain"));
      return board;
    },
    onSuccess: () => {
      setRenamingBoard(null);
      invalidateBoards();
    },
  });
  const deleteBoard = useMutation({
    mutationFn: async (id: string) => {
      const [error, result] = await safe(client.crm.deleteTaskBoard({ id }));
      if (!result) throw error ?? new Error(t("theBoardCouldnTBeDeleted"));
      return result;
    },
    onSuccess: () => {
      setBoardId(null);
      setDeletingBoard(null);
      invalidateBoards();
    },
  });
  const createColumn = useMutation({
    mutationFn: async (input: { boardId: string; name: string }) => {
      const [error, column] = await safe(client.crm.createTaskColumn(input));
      if (!column) throw error ?? new Error(t("theColumnCouldnTSavedTryAgain"));
      return column;
    },
    onSuccess: () => {
      setColumnDialog(null);
      invalidateBoards();
    },
  });
  const renameColumn = useMutation({
    mutationFn: async (input: { id: string; name: string }) => {
      const [error, result] = await safe(client.crm.renameTaskColumn(input));
      if (!result) throw error ?? new Error(t("theColumnCouldnTSavedTryAgain"));
      return result;
    },
    onSuccess: () => {
      setRenamingColumn(null);
      invalidateBoards();
    },
  });
  const deleteColumn = useMutation({
    mutationFn: async (id: string) => {
      const [error, result] = await safe(client.crm.deleteTaskColumn({ id }));
      if (!result) throw error ?? new Error(t("theColumnCouldnTBeDeleted"));
      return result;
    },
    onSuccess: () => {
      setDeletingColumn(null);
      invalidateBoards();
    },
  });

  const needle = search.trim().toLowerCase();
  const rows = tasks.filter(
    (task) =>
      (view !== "done" || task.status === "done") &&
      (needle === "" || task.title.toLowerCase().includes(needle)),
  );
  const boardColumnIds = new Set(boardColumns.map((column) => column.id));
  const boardRows = rows.filter(
    (task) => task.columnId !== null && boardColumnIds.has(task.columnId),
  );

  return (
    <section aria-label={t("tasks")} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-3xl tracking-[-0.04em]">
            {t("tasks")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("workToDoAcrossYourContacts")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setEditing(null);
            setAdding(true);
          }}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />

          {t("addTask")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={view}
          onValueChange={(value) => {
            if (typeof value === "string" && isTaskTab(value)) setView(value);
          }}
        >
          <TabsList>
            {TASK_TABS.map((tab) => (
              <TabsTrigger key={tab} value={tab}>
                {TASK_TAB_LABELS(t)[tab]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          {layout === "board" ? (
            <div className="flex items-center gap-1.5">
              <Select
                value={activeBoard?.id ?? ""}
                onValueChange={(value) => {
                  if (typeof value === "string" && value !== "") {
                    setBoardId(value);
                  }
                }}
              >
                <SelectTrigger
                  aria-label={t("taskBoard")}
                  className="w-44 max-w-44"
                >
                  <span className="truncate">
                    {activeBoard?.name ?? t("loading")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {boards.map((board) => (
                    <SelectItem key={board.id} value={board.id}>
                      {board.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <IconButton
                label={t("newBoard")}
                variant="ghost"
                size="icon-sm"
                onClick={() => setBoardDialog({ board: null })}
              >
                <PlusIcon />
              </IconButton>
              {activeBoard ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <IconButton
                        label={t("actionsForTmpl", {
                          name: activeBoard.name,
                        })}
                        variant="ghost"
                        size="icon-sm"
                      />
                    }
                  >
                    <EllipsisVerticalIcon aria-hidden />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" sideOffset={4}>
                    <DropdownMenuItem
                      onClick={() => setRenamingBoard(activeBoard)}
                    >
                      <PencilIcon aria-hidden />

                      {t("renameBoard")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={boards.length <= 1}
                      onClick={() => setDeletingBoard(activeBoard)}
                    >
                      <Trash2Icon aria-hidden />

                      {t("deleteBoard")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          ) : null}
          <div className="relative w-full max-w-64">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("searchByTitle")}
              aria-label={t("searchTasksByTitle")}
              className="ps-8"
            />
          </div>
          <div
            role="group"
            aria-label={t("viewLayout")}
            className="flex shrink-0 items-center gap-1 rounded-lg border p-0.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("listView")}
              aria-pressed={layout === "list"}
              className="aria-pressed:bg-muted aria-pressed:text-foreground"
              onClick={() => setLayout("list")}
            >
              <ListIcon />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("boardView")}
              aria-pressed={layout === "board"}
              className="aria-pressed:bg-muted aria-pressed:text-foreground"
              onClick={() => setLayout("board")}
            >
              <SquareKanbanIcon />
            </Button>
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {needle !== "" ? t("noMatchingTasks") : t("noTasksHere")}
            </EmptyTitle>
            <EmptyDescription>
              {needle !== ""
                ? t("tryADifferentTitle")
                : EMPTY_MESSAGES(t)[view]}
            </EmptyDescription>
          </EmptyHeader>
          {view === "all" && needle === "" ? (
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing(null);
                  setAdding(true);
                }}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />

                {t("addTask")}
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : layout === "board" ? (
        boardsPending && boards.length === 0 ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : (
          <TaskBoard
            tasks={boardRows}
            columns={boardColumns}
            boardId={activeBoard?.id ?? null}
            onEdit={setEditing}
            onDelete={setDeleting}
            onAddColumn={() => setColumnDialog({ column: null })}
            onRenameColumn={setRenamingColumn}
            onDeleteColumn={setDeletingColumn}
          />
        )
      ) : (
        <TaskTable tasks={rows} onEdit={setEditing} onDelete={setDeleting} />
      )}
      <TaskDrawer
        key={adding ? "add" : (editing?.id ?? "closed")}
        task={adding ? null : editing}
        defaultBoardId={activeBoard?.id ?? null}
        open={adding || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
      />
      {deleting ? (
        <TaskDeleteDialog task={deleting} onClose={() => setDeleting(null)} />
      ) : null}
      {boardDialog ? (
        <BoardNameDialog
          open
          initialName=""
          title={t("newBoard")}
          error={createBoard.isError ? createBoard.error : null}
          pending={createBoard.isPending}
          onClose={() => {
            if (createBoard.isPending) return;
            setBoardDialog(null);
            createBoard.reset();
          }}
          onSubmit={(name) => createBoard.mutate(name)}
        />
      ) : null}
      {renamingBoard ? (
        <BoardNameDialog
          open
          initialName={renamingBoard.name}
          title={t("renameBoard")}
          error={renameBoard.isError ? renameBoard.error : null}
          pending={renameBoard.isPending}
          onClose={() => {
            if (renameBoard.isPending) return;
            setRenamingBoard(null);
            renameBoard.reset();
          }}
          onSubmit={(name) =>
            renameBoard.mutate({ id: renamingBoard.id, name })
          }
        />
      ) : null}
      {deletingBoard ? (
        <ConfirmDialog
          open
          title={t("deleteThisBoard")}
          description={
            <>
              <span className="font-medium text-foreground">
                {deletingBoard.name}
              </span>{" "}
              {t("theTasksOnThisBoardWillMoveToAnotherBoardsColumns")}
            </>
          }
          error={deleteBoard.isError ? deleteBoard.error : null}
          pending={deleteBoard.isPending}
          onClose={() => {
            if (deleteBoard.isPending) return;
            setDeletingBoard(null);
            deleteBoard.reset();
          }}
          onConfirm={() => deleteBoard.mutate(deletingBoard.id)}
        />
      ) : null}
      {columnDialog ? (
        <ColumnNameDialog
          open
          initialName=""
          title={t("addColumn")}
          error={createColumn.isError ? createColumn.error : null}
          pending={createColumn.isPending}
          onClose={() => {
            if (createColumn.isPending) return;
            setColumnDialog(null);
            createColumn.reset();
          }}
          onSubmit={(name) => {
            if (!activeBoard) return;
            createColumn.mutate({ boardId: activeBoard.id, name });
          }}
        />
      ) : null}
      {renamingColumn ? (
        <ColumnNameDialog
          open
          initialName={renamingColumn.name}
          title={t("renameColumn")}
          error={renameColumn.isError ? renameColumn.error : null}
          pending={renameColumn.isPending}
          onClose={() => {
            if (renameColumn.isPending) return;
            setRenamingColumn(null);
            renameColumn.reset();
          }}
          onSubmit={(name) =>
            renameColumn.mutate({ id: renamingColumn.id, name })
          }
        />
      ) : null}
      {deletingColumn ? (
        <ConfirmDialog
          open
          title={t("deleteThisColumn")}
          description={
            <>
              <span className="font-medium text-foreground">
                {deletingColumn.name}
              </span>{" "}
              {t("theTasksInThisColumnWillMoveToTheFirstRemainingOne")}
            </>
          }
          error={deleteColumn.isError ? deleteColumn.error : null}
          pending={deleteColumn.isPending}
          onClose={() => {
            if (deleteColumn.isPending) return;
            setDeletingColumn(null);
            deleteColumn.reset();
          }}
          onConfirm={() => deleteColumn.mutate(deletingColumn.id)}
        />
      ) : null}
    </section>
  );
}

function TaskBoard({
  tasks,
  columns,
  boardId,
  onEdit,
  onDelete,
  onAddColumn,
  onRenameColumn,
  onDeleteColumn,
}: {
  tasks: readonly CrmTask[];
  columns: readonly CrmTaskColumn[];
  boardId: string | null;
  onEdit: (task: CrmTask) => void;
  onDelete: (task: CrmTask) => void;
  onAddColumn: () => void;
  onRenameColumn: (column: CrmTaskColumn) => void;
  onDeleteColumn: (column: CrmTaskColumn) => void;
}) {
  const t = useTranslations("crm");
  const moveTask = useTaskColumnMove(boardId);
  const reorderColumns = useTaskColumnReorder();
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<string | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  const dragDeltaX = useRef(0);
  const dragPreviewRef = useRef<HTMLDivElement | null>(null);
  const activeTask = tasks.find((task) => task.id === activeDragId) ?? null;
  const activeColumn =
    columns.find((column) => column.id === activeColumnId) ?? null;

  // Prefer the column under the pointer; fall back to the nearest column for
  // keyboard drags, which have no pointer coordinates.
  const collisionDetection: CollisionDetection = (args) => {
    const pointer = pointerWithin(args);
    return pointer.length > 0 ? pointer : closestCenter(args);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragStart({ active }: DragStartEvent) {
    if (active.data.current?.type === "column") {
      setActiveColumnId(String(active.id));
    } else {
      setActiveDragId(String(active.id));
    }
    dragDeltaX.current = 0;
  }

  function handleDragMove({ delta }: DragMoveEvent) {
    dragDeltaX.current = delta.x;
    const angle = Math.max(-8, Math.min(8, delta.x / 10));
    if (activeTask && dragPreviewRef.current) {
      dragPreviewRef.current.style.transform = `rotate(${angle}deg)`;
    }
  }

  function handleDragOver({ over }: DragOverEvent) {
    setOverColumnId(over ? String(over.id) : null);
  }

  function handleDragCancel() {
    setActiveDragId(null);
    setActiveColumnId(null);
    dragDeltaX.current = 0;
    setOverColumnId(null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveDragId(null);
    const draggedColumnId = activeColumnId;
    setActiveColumnId(null);
    dragDeltaX.current = 0;
    setOverColumnId(null);
    if (!over) return;
    if (draggedColumnId) {
      const targetColumnId = String(over.id);
      if (draggedColumnId === targetColumnId || !boardId) return;
      const nextIds = columns.map((column) => column.id);
      const from = nextIds.indexOf(draggedColumnId);
      const to = nextIds.indexOf(targetColumnId);
      if (from === -1 || to === -1) return;
      const [moved] = nextIds.splice(from, 1);
      if (!moved) return;
      nextIds.splice(to, 0, moved);
      reorderColumns.mutate({ boardId, ids: nextIds });
      return;
    }
    const task = tasks.find((entry) => entry.id === active.id);
    const column = columns.find((entry) => entry.id === over.id);
    if (!task || !column || task.columnId === column.id) return;
    moveTask.mutate({ id: task.id, column });
  }

  const boardError = moveTask.isError
    ? crmErrorMessage(moveTask.error, t("theTaskCouldnTSavedTryAgain"))
    : null;

  return (
    <DndContext
      id="crm-tasks-board"
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragOver={handleDragOver}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      {boardError !== null ? (
        <p role="alert" className="mb-2 text-sm text-destructive">
          {boardError}
        </p>
      ) : null}
      {reorderColumns.isError ? (
        <p role="alert" className="mb-2 text-sm text-destructive">
          {crmErrorMessage(
            reorderColumns.error,
            t("theColumnCouldnTSavedTryAgain"),
          )}
        </p>
      ) : null}
      <div className="-mx-1 min-h-64 overflow-x-auto px-1 pt-4 pb-4">
        <div className="flex min-w-max items-start gap-3">
          {columns.map((column) => (
            <TaskBoardColumn
              key={column.id}
              column={column}
              removable={columns.length > 1}
              tasks={tasks.filter((task) => task.columnId === column.id)}
              dropTarget={overColumnId === column.id && activeDragId !== null}
              onEdit={onEdit}
              onDelete={onDelete}
              onRename={onRenameColumn}
              onDeleteColumn={onDeleteColumn}
            />
          ))}
          <button
            type="button"
            onClick={onAddColumn}
            className="flex h-10 w-40 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-dashed text-sm text-muted-foreground transition-colors duration-200 ease-out hover:bg-muted/40 hover:text-foreground motion-reduce:transition-none"
          >
            <PlusIcon className="size-4" aria-hidden />

            {t("addColumn")}
          </button>
        </div>
      </div>
      <DragOverlay
        dropAnimation={{
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        }}
      >
        {activeTask ? (
          <div
            className="w-66 rounded-lg border border-slate-300 bg-card p-4 text-start shadow-2xl ring-2 ring-primary/50 dark:border-border dark:bg-sidebar"
            ref={dragPreviewRef}
          >
            <TaskCardBody task={activeTask} />
          </div>
        ) : null}
        {activeColumn ? (
          <div className="w-72 rounded-2xl bg-muted px-3 py-3 text-sm font-semibold shadow-xl ring-2 ring-primary/50">
            {activeColumn.name}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function TaskBoardColumn({
  column,
  removable,
  tasks,
  dropTarget,
  onEdit,
  onDelete,
  onRename,
  onDeleteColumn,
}: {
  column: CrmTaskColumn;
  removable: boolean;
  tasks: readonly CrmTask[];
  dropTarget: boolean;
  onEdit: (task: CrmTask) => void;
  onDelete: (task: CrmTask) => void;
  onRename: (column: CrmTaskColumn) => void;
  onDeleteColumn: (column: CrmTaskColumn) => void;
}) {
  const t = useTranslations("crm");
  const { isOver, setNodeRef } = useDroppable({ id: column.id });
  const {
    attributes: dragAttributes,
    listeners: dragListeners,
    setNodeRef: setDragNodeRef,
  } = useDraggable({ id: column.id, data: { type: "column" } });

  return (
    <section
      ref={setNodeRef}
      aria-label={t("columnTmpl", { name: column.name })}
      className="flex w-72 shrink-0 flex-col"
    >
      <div
        className={cn(
          "flex max-h-[calc(100svh-24rem)] min-h-[36rem] flex-col overflow-hidden rounded-2xl bg-muted/30 ring-1 ring-foreground/10 transition-[box-shadow,background-color,transform] duration-200 motion-reduce:transition-none",
          (isOver || dropTarget) && "bg-primary/5 ring-2 ring-primary/60",
        )}
      >
        <header className="flex shrink-0 items-center gap-1 border-b border-foreground/5 bg-muted px-3 py-2 ps-3.5">
          <div
            ref={setDragNodeRef}
            {...dragAttributes}
            {...dragListeners}
            className="flex min-w-0 flex-1 cursor-grab items-center gap-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
          >
            <h3 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-[-0.01em]">
              {column.name}
              {column.terminal ? (
                <span className="sr-only"> · {t("done")}</span>
              ) : null}
            </h3>
            <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
              {tasks.length}
            </span>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  label={t("actionsForTmpl", { name: column.name })}
                  variant="ghost"
                  size="icon-sm"
                  className="-me-1.5"
                />
              }
            >
              <EllipsisVerticalIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={4}>
              <DropdownMenuItem onClick={() => onRename(column)}>
                <PencilIcon aria-hidden />

                {t("renameColumn")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!removable}
                onClick={() => onDeleteColumn(column)}
              >
                <Trash2Icon aria-hidden />

                {t("deleteColumn")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function TaskCard({
  task,
  onEdit,
  onDelete,
}: {
  task: CrmTask;
  onEdit: (task: CrmTask) => void;
  onDelete: (task: CrmTask) => void;
}) {
  const t = useTranslations("crm");
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: task.id,
    attributes: { role: "group" },
    data: { type: "task" },
  });

  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t("move", { title: task.title })}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) listeners?.onKeyDown?.(event);
      }}
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const control = event.target.closest(
          "button, a, [role=menuitem], [tabindex]",
        );
        if (control && control !== event.currentTarget) return;
        onEdit(task);
      }}
      className={cn(
        "group shrink-0 cursor-grab touch-none rounded-lg border border-slate-300 bg-card p-4 text-start transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px active:cursor-grabbing motion-reduce:transition-none dark:border-border dark:bg-sidebar dark:hover:border-muted-foreground/45",
        isDragging && "invisible",
      )}
    >
      <TaskCardBody
        task={task}
        onEdit={() => onEdit(task)}
        onDelete={() => onDelete(task)}
      />
    </article>
  );
}

function TaskCardBody({
  task,
  onEdit,
  onDelete,
}: {
  task: CrmTask;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations("crm");
  const firstContact = task.contacts[0];
  const extraContacts = task.contacts.length - 1;

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-medium tracking-[-0.01em]">
            {onEdit ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onEdit}
                className="block min-h-6 max-w-full cursor-pointer truncate rounded-sm text-start underline-offset-4 transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
              >
                {task.title}
              </button>
            ) : (
              <span className="block truncate">{task.title}</span>
            )}
          </h4>
        </div>
        {onEdit && onDelete ? (
          <div
            className="-me-1 -mt-1 shrink-0"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <IconButton
                    label={t("actionsForTmpl2", { name: task.title })}
                    variant="ghost"
                    size="icon-sm"
                  />
                }
              >
                <EllipsisVerticalIcon aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={4}>
                <DropdownMenuItem onClick={onEdit}>
                  <PencilIcon aria-hidden />

                  {t("edit")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onDelete}>
                  <Trash2Icon aria-hidden />

                  {t("delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs">
        <span className="text-muted-foreground">{t("contacts")}</span>
        <span className="flex min-w-0 items-center gap-1">
          {firstContact ? (
            <>
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
                {firstContact.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate">{firstContact.name}</span>
              {extraContacts > 0 ? (
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  +{extraContacts}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </span>
        <span className="text-muted-foreground">{t("assignee")}</span>
        <span className="truncate">{task.assigneeName ?? t("unassigned")}</span>
        <span className="text-muted-foreground">{t("priority")}</span>
        <span>
          {task.priority === "none" ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <Badge
              variant="outline"
              className={cn(
                "px-1.5 py-0 text-xs",
                TASK_PRIORITY_TONES[task.priority],
              )}
            >
              {taskPriorityLabels(t)[task.priority]}
            </Badge>
          )}
        </span>
        <span className="text-muted-foreground">{t("due")}</span>
        <span className="truncate tabular-nums">
          {task.dueAt ? formatTaskDue(task.dueAt) : "—"}
        </span>
        <span className="text-muted-foreground">{t("createdOn")}</span>
        <span className="truncate">{formatDate(task.createdAt)}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
        <CardIcon
          label={t("tagTmpl", { count: task.tagIds.length })}
          icon={<TagIcon aria-hidden />}
          badge={task.tagIds.length || undefined}
        />
        <CardIcon
          label={t("contactTmpl", { total: task.contacts.length })}
          icon={<UsersIcon aria-hidden />}
          badge={task.contacts.length || undefined}
        />
        <CardIcon
          label={task.columnName ?? t("toDo")}
          icon={<CheckIcon aria-hidden />}
        />
        <CardIcon
          label={task.dueAt ? formatTaskDue(task.dueAt) : t("noDueDate")}
          icon={<CalendarIcon aria-hidden />}
        />
      </div>
    </>
  );
}

/** A quiet read-only icon in the card's footer row, like Opportunities. */
function CardIcon({
  label,
  icon,
  badge,
}: {
  label: string;
  icon: ReactNode;
  badge?: number;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="inline-flex rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5"
          />
        }
      >
        {icon}
        {badge !== undefined && badge > 0 ? (
          <Badge className="-ms-0.5 size-3.5 justify-center px-0 text-[8px] tabular-nums">
            {badge}
          </Badge>
        ) : null}
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Small name prompt for creating or renaming a board or a column. */
function NameDialog({
  open,
  title,
  label,
  initialName,
  maxLength,
  pending,
  error,
  onClose,
  onSubmit,
  createLabel,
}: {
  open: boolean;
  title: string;
  label: string;
  initialName: string;
  maxLength: number;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (name: string) => void;
  createLabel: string;
}) {
  const t = useTranslations("crm");
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();
  const submit = () => {
    if (trimmed === "" || pending) return;
    onSubmit(trimmed);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Field data-invalid={error != null}>
          <FieldLabel htmlFor="crm-board-name">{label}</FieldLabel>
          <Input
            id="crm-board-name"
            value={name}
            maxLength={maxLength}
            autoFocus
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
          />
          {error != null ? (
            <FieldError>
              {crmErrorMessage(error, t("theNameCouldNotBeSavedTryAgain"))}
            </FieldError>
          ) : null}
        </Field>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            disabled={pending || trimmed === ""}
            onClick={submit}
          >
            {pending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}

            {createLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BoardNameDialog({
  open,
  initialName,
  title,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialName: string;
  title: string;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const t = useTranslations("crm");
  return (
    <NameDialog
      key={initialName}
      open={open}
      title={title}
      label={t("boardName")}
      initialName={initialName}
      maxLength={120}
      pending={pending}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
      createLabel={t("save")}
    />
  );
}

function ColumnNameDialog({
  open,
  initialName,
  title,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialName: string;
  title: string;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const t = useTranslations("crm");
  return (
    <NameDialog
      key={initialName}
      open={open}
      title={title}
      label={t("columnName")}
      initialName={initialName}
      maxLength={60}
      pending={pending}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
      createLabel={t("save")}
    />
  );
}

function ConfirmDialog({
  open,
  title,
  description,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription className="break-words">
            {description}
          </DialogDescription>
        </DialogHeader>
        {error != null ? (
          <FieldError>
            {crmErrorMessage(error, t("thisCouldNotBeDeletedTryAgain"))}
          </FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={pending}
          >
            {t("cancel")}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}

            {t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TaskTable({
  tasks,
  onEdit,
  onDelete,
}: {
  tasks: readonly CrmTask[];
  onEdit: (task: CrmTask) => void;
  onDelete: (task: CrmTask) => void;
}) {
  const t = useTranslations("crm");
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">{t("status")}</TableHead>
            <TableHead>{t("title")}</TableHead>
            <TableHead>{t("priority")}</TableHead>
            <TableHead>{t("tags")}</TableHead>
            <TableHead>{t("description")}</TableHead>
            <TableHead>{t("associatedContacts")}</TableHead>
            <TableHead>{t("assignee")}</TableHead>
            <TableHead>{t("due")}</TableHead>
            <TableHead className="text-end">{t("actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((task) => (
            <TableRow
              key={task.id}
              tabIndex={0}
              className="group cursor-pointer transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 motion-reduce:transition-none"
              onClick={(event) => {
                if (!(event.target instanceof Element)) return;
                if (event.target.closest("button, a, [role=menuitem]")) {
                  return;
                }
                onEdit(task);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onEdit(task);
                }
              }}
            >
              <TableCell>
                <div className="flex items-center gap-2">
                  <TaskDoneCheckbox task={task} />
                  <span className="text-xs font-medium text-muted-foreground">
                    {task.columnName ?? taskStatusLabels(t)[task.status]}
                  </span>
                </div>
              </TableCell>
              <TableCell className="max-w-56 truncate font-medium">
                {task.title}
              </TableCell>
              <TableCell>
                {task.priority === "none" ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-1.5 py-0 text-xs",
                      TASK_PRIORITY_TONES[task.priority],
                    )}
                  >
                    {taskPriorityLabels(t)[task.priority]}
                  </Badge>
                )}
              </TableCell>
              <TableCell>
                {task.tagIds.length > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                    <TagIcon className="size-3.5" aria-hidden />
                    {task.tagIds.length}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="max-w-64 truncate text-muted-foreground">
                {task.description || "—"}
              </TableCell>
              <TableCell className="max-w-48 truncate">
                {task.contacts.map((contact) => contact.name).join(", ") || "—"}
              </TableCell>
              <TableCell>{task.assigneeName ?? "—"}</TableCell>
              <TableCell className="whitespace-nowrap">
                {task.dueAt ? formatTaskDue(task.dueAt) : "—"}
              </TableCell>
              <TableCell className="text-end whitespace-nowrap">
                <div className="flex justify-end gap-1 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onEdit(task)}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(task)}
                  >
                    {t("delete")}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Marks a task done or reopens it; the dot next to it shows the server status. */
function TaskDoneCheckbox({ task }: { task: CrmTask }) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const setDone = useMutation({
    mutationFn: async (done: boolean) => {
      const [error, result] = await safe(
        client.crm.setTaskDone({ id: task.id, done }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTasks.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTaskBoards.key(),
      });
    },
  });

  return (
    <Checkbox
      checked={task.status === "done"}
      disabled={setDone.isPending}
      onCheckedChange={(checked) => {
        if (typeof checked === "boolean") setDone.mutate(checked);
      }}
      aria-label={task.status === "done" ? t("reopenTask") : t("markTaskDone")}
    />
  );
}

function TaskDeleteDialog({
  task,
  onClose,
}: {
  task: CrmTask;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteTask({ id: task.id }),
      );
      if (!result) throw error ?? new Error(t("couldnTDeleteThisTaskTryAgain"));
      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTasks.key(),
      });
      onClose();
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !remove.isPending) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {t("deleteThisTask")}
          </DialogTitle>
          <DialogDescription className="break-words">
            <span className="font-medium text-foreground">{task.title}</span>{" "}
            will be removed. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        {remove.isError ? (
          <FieldError>
            {crmErrorMessage(remove.error, t("couldnTDeleteThisTaskTryAgain"))}
          </FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={remove.isPending}
          >
            {t("cancel")}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}

            {t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
