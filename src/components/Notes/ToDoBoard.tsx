/* eslint-disable react/jsx-sort-props, react-memo/require-usememo, react-memo/require-memo, simple-import-sort/imports */
import React, {useMemo, useState, useCallback, useEffect, useRef} from 'react';
import {
  DndContext,
  DragOverlay,
  useDroppable,
  DragStartEvent,
  DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
  MeasuringStrategy,
} from '@dnd-kit/core';
import {SortableContext, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {IToDo} from '@/models/ToDo';
import {
  FlagIcon,
  PaperClipIcon,
  CalendarIcon,
  TrashIcon,
  PencilIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  ExclamationTriangleIcon,
  EnvelopeIcon,
  UserGroupIcon,
  ClockIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  StarIcon,
  ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import {INotePage} from '@/models/NotePage';
import {CheckCircleIcon as CheckCircleSolid, StarIcon as StarIconSolid} from '@heroicons/react/24/solid';
import {openLink} from '@/lib/driveFiles';

interface ToDoBoardProps {
  todos: IToDo[];
  onStatusChange: (id: string, newStatus: IToDo['status']) => void;
  onEdit: (todo: IToDo) => void;
  onDelete: (id: string) => void;
  onToggleComplete: (todo: IToDo) => void;
  onAddDays: (id: string, days: number) => void;
  onSubtasksChange?: (id: string, subtasks: NonNullable<IToDo['subtasks']>) => void;
  onNavigate: (page: INotePage, tabId?: string) => void;
  onCycleNeonColor?: (todo: IToDo) => void;
  onToggleMinimize?: (todo: IToDo) => void;
  onReorder?: (activeId: string, overId: string) => void;
  onClose: () => void;
  onCategoryChange?: (id: string, category: string) => void;
  onPriorityChange?: (id: string, priority: string) => void;
}

const TASK_CATEGORIES = [
  {value: '', label: 'None', color: 'bg-gray-50 text-gray-500'},
  {value: 'Urgent!', label: 'Urgent', color: 'bg-red-50 text-red-700'},
  {value: 'Sourcing!', label: 'Sourcing', color: 'bg-amber-50 text-amber-700'},
  {value: 'Boss!', label: 'Boss', color: 'bg-violet-50 text-violet-700'},
  {value: 'Staff! (Team)', label: 'Staff (Team)', color: 'bg-blue-50 text-blue-700'},
  {value: 'Projects!', label: 'Projects', color: 'bg-emerald-50 text-emerald-700'},
  {value: 'Admin!', label: 'Admin', color: 'bg-gray-100 text-gray-700'},
  {value: 'Personal!', label: 'Personal', color: 'bg-teal-50 text-teal-700'},
];

const COLUMNS: {
  id: string;
  title: string;
  icon: React.ReactNode;
  dotColor: string;
  headerGradient: string;
  headerText: string;
  borderColor: string;
  dropHighlight: string;
  emptyIcon: React.ReactNode;
  emptyText: string;
}[] = [
  {
    id: 'todo',
    title: 'To Do',
    icon: <div className="h-2.5 w-2.5 rounded-sm bg-gray-400" />,
    dotColor: 'bg-gray-400',
    headerGradient: 'from-gray-50 to-gray-100/50',
    headerText: 'text-gray-600',
    borderColor: 'border-gray-200',
    dropHighlight: 'ring-gray-300 bg-gray-50/50',
    emptyIcon: <ClockIcon className="h-6 w-6 text-gray-200" />,
    emptyText: 'No tasks yet',
  },
  {
    id: 'in-progress',
    title: 'In Progress',
    icon: <div className="h-2.5 w-2.5 rounded-sm bg-amber-400" />,
    dotColor: 'bg-amber-400',
    headerGradient: 'from-amber-50 to-amber-100/30',
    headerText: 'text-amber-700',
    borderColor: 'border-amber-200',
    dropHighlight: 'ring-amber-300 bg-amber-50/30',
    emptyIcon: <ArrowPathIcon className="h-6 w-6 text-amber-200" />,
    emptyText: 'Nothing in progress',
  },
  {
    id: 'action-with-others',
    title: 'Action w/ Others',
    icon: <div className="h-2.5 w-2.5 rounded-sm bg-sky-400" />,
    dotColor: 'bg-sky-400',
    headerGradient: 'from-sky-50 to-sky-100/30',
    headerText: 'text-sky-700',
    borderColor: 'border-sky-200',
    dropHighlight: 'ring-sky-300 bg-sky-50/30',
    emptyIcon: <UserGroupIcon className="h-6 w-6 text-sky-200" />,
    emptyText: 'Waiting on others',
  },
  {
    id: 'escalation-required',
    title: 'Escalation Required',
    icon: <div className="h-2.5 w-2.5 rounded-sm bg-rose-500" />,
    dotColor: 'bg-rose-500',
    headerGradient: 'from-rose-50 to-rose-100/30',
    headerText: 'text-rose-700',
    borderColor: 'border-rose-200',
    dropHighlight: 'ring-rose-300 bg-rose-50/30',
    emptyIcon: <ExclamationTriangleIcon className="h-6 w-6 text-rose-200" />,
    emptyText: 'Needs review',
  },
];

const WIP_LIMIT = 5;

const priorityAccent: Record<string, string> = {
  High: 'bg-red-500',
  Medium: 'bg-amber-400',
  Low: 'bg-emerald-400',
  None: 'bg-gray-200',
};

const priorityLabel: Record<string, {color: string; bg: string}> = {
  High: {color: 'text-red-700', bg: 'bg-red-50'},
  Medium: {color: 'text-amber-700', bg: 'bg-amber-50'},
  Low: {color: 'text-emerald-700', bg: 'bg-emerald-50'},
  None: {color: 'text-gray-500', bg: 'bg-gray-50'},
};

const getRelativeDate = (dateString: Date) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateString);
  target.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0)
    return {text: `${Math.abs(diffDays)}d overdue`, className: 'text-red-600 font-semibold', isOverdue: true};
  if (diffDays === 0) return {text: 'Today', className: 'text-amber-600 font-medium', isOverdue: false};
  if (diffDays === 1) return {text: 'Tomorrow', className: 'text-amber-500', isOverdue: false};
  if (diffDays <= 7) return {text: `${diffDays}d left`, className: 'text-gray-500', isOverdue: false};
  return {
    text: new Date(dateString).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}),
    className: 'text-gray-400',
    isOverdue: false,
  };
};

/* ═══════════════════════════════════════════════════════════════════════════ */
/*  BOARD                                                                      */
/* ═══════════════════════════════════════════════════════════════════════════ */

const ToDoBoard: React.FC<ToDoBoardProps> = ({
  todos,
  onStatusChange,
  onEdit,
  onDelete,
  onToggleComplete,
  onAddDays,
  onSubtasksChange,
  onNavigate,
  onCycleNeonColor,
  onToggleMinimize,
  onReorder,
  onClose,
  onCategoryChange,
  onPriorityChange,
}) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [minimizedCols, setMinimizedCols] = useState<Record<string, boolean>>({});

  // Star feature — persisted via localStorage (same key as list view)
  const [starredIds, setStarredIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('todo_starred_ids');
      return saved ? new Set(JSON.parse(saved)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });

  const toggleStar = useCallback((id: string) => {
    setStarredIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem('todo_starred_ids', JSON.stringify([...next]));
      } catch {}
      return next;
    });
  }, []);

  // Load minimized columns state from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('todo_minimized_cols');
      if (saved) {
        setMinimizedCols(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Error loading minimized columns', e);
    }
  }, []);

  const toggleColumnMinimize = useCallback((colId: string) => {
    setMinimizedCols(prev => {
      const next = {...prev, [colId]: !prev[colId]};
      try {
        localStorage.setItem('todo_minimized_cols', JSON.stringify(next));
      } catch (e) {
        console.error('Error saving minimized columns', e);
      }
      return next;
    });
  }, []);

  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const colsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const savedWidths = localStorage.getItem('todo_col_widths');
      if (savedWidths) {
        setColWidths(JSON.parse(savedWidths));
      }
    } catch (e) {
      console.error('Error loading col widths', e);
    }
  }, []);

  const handleFitColumns = useCallback(() => {
    const container = colsContainerRef.current;
    if (!container) return;
    const visibleCols = COLUMNS.filter(c => !minimizedCols[c.id]);
    const count = visibleCols.length;
    if (count === 0) return;
    // gap-3 = 12px per gap, (count - 1) gaps total
    const totalGap = (count - 1) * 12;
    const colW = Math.floor((container.offsetWidth - totalGap) / count);
    const next: Record<string, number> = {};
    visibleCols.forEach(c => {
      next[c.id] = colW;
    });
    setColWidths(next);
    try {
      localStorage.setItem('todo_col_widths', JSON.stringify(next));
    } catch {}
  }, [minimizedCols]);

  const handleWidthChange = useCallback((colId: string, w: number) => {
    setColWidths(prev => {
      const next = {...prev, [colId]: Math.max(240, Math.min(800, w))};
      try {
        localStorage.setItem('todo_col_widths', JSON.stringify(next));
      } catch (e) {
        console.error('Error saving col widths', e);
      }
      return next;
    });
  }, []);

  // PointerSensor requires 8px movement before activating → separates click from drag
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {distance: 8},
    }),
  );

  const activeTodo = useMemo(() => todos.find(t => t._id === activeId), [todos, activeId]);

  const getStatus = useCallback((todo: IToDo): string => todo.status || (todo.isCompleted ? 'done' : 'todo'), []);

  const filteredTodos = useMemo(() => {
    if (!searchQuery.trim()) return todos;
    const q = searchQuery.toLowerCase();
    return todos.filter(
      t =>
        t.title.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q),
    );
  }, [todos, searchQuery]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const {active, over} = event;
      if (over && active.id !== over.id) {
        let newStatus = over.id as IToDo['status'];
        const targetColumn = COLUMNS.find(c => c.id === newStatus);

        if (!targetColumn) {
          const overTask = todos.find(t => t._id === over.id);
          const activeTask = todos.find(t => t._id === active.id);

          if (overTask && activeTask) {
            newStatus = getStatus(overTask) as IToDo['status'];

            // Check if within the same column
            if (getStatus(activeTask) === newStatus) {
              if (onReorder) {
                onReorder(active.id as string, over.id as string);
              }
              setActiveId(null);
              return; // Skip status change
            }
          }
        }

        const validColumn = COLUMNS.find(c => c.id === newStatus);
        if (validColumn) {
          const todo = todos.find(t => t._id === active.id);
          if (todo && getStatus(todo) !== newStatus) {
            onStatusChange(active.id as string, newStatus);
          }
        }
      }
      setActiveId(null);
    },
    [todos, getStatus, onStatusChange, onReorder],
  );

  // Column task counts
  const columnCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    COLUMNS.forEach(col => {
      counts[col.id] = filteredTodos.filter(t => getStatus(t) === col.id).length;
    });
    return counts;
  }, [filteredTodos, getStatus]);

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Top bar: search + column summary */}
      <div className="flex items-center gap-4 flex-shrink-0">
        <div className="relative flex-1 max-w-xs">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-200 focus:border-gray-300 transition-all"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-3 ml-auto">
          <div className="flex items-center gap-5 text-xs text-gray-400">
            {COLUMNS.map(col => (
              <div key={col.id} className="flex items-center gap-1.5">
                {col.icon}
                <span className="font-medium">{columnCounts[col.id]}</span>
              </div>
            ))}
          </div>
          <button
            onClick={handleFitColumns}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/60 border border-white/60 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50/60 hover:border-indigo-200 transition-all backdrop-blur-sm shadow-sm"
            title="Fit all columns evenly to window width">
            <ViewColumnsIcon className="h-3.5 w-3.5" />
            Fit
          </button>
        </div>
      </div>

      {/* Kanban columns */}
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        measuring={{droppable: {strategy: MeasuringStrategy.Always}}}>
        <div ref={colsContainerRef} className="flex gap-3 flex-1 overflow-x-auto pb-2 min-h-0">
          {COLUMNS.map(col => (
            <Column
              key={col.id}
              col={col}
              todos={filteredTodos.filter(t => getStatus(t) === col.id)}
              onEdit={onEdit}
              onDelete={onDelete}
              onToggleComplete={onToggleComplete}
              onAddDays={onAddDays}
              onSubtasksChange={onSubtasksChange}
              onNavigate={onNavigate}
              onCycleNeonColor={onCycleNeonColor}
              onToggleMinimize={onToggleMinimize} // this is for task minimize
              onClose={onClose}
              activeId={activeId}
              isColumnMinimized={minimizedCols[col.id] || false}
              onToggleColumnMinimize={() => toggleColumnMinimize(col.id)}
              colWidth={colWidths[col.id]}
              onWidthChange={w => handleWidthChange(col.id, w)}
              starredIds={starredIds}
              onToggleStar={toggleStar}
              onCategoryChange={onCategoryChange}
              onPriorityChange={onPriorityChange}
            />
          ))}
        </div>

        {/* Drag Overlay — this is the ONLY visible dragged element */}
        <DragOverlay dropAnimation={null}>
          {activeTodo ? <TaskCard todo={activeTodo} isOverlay isStarred={starredIds.has(activeTodo._id)} /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════ */
/*  COLUMN                                                                     */
/* ═══════════════════════════════════════════════════════════════════════════ */

const Column = ({
  col,
  todos,
  onEdit,
  onDelete,
  onToggleComplete,
  onAddDays,
  onSubtasksChange,
  onNavigate,
  onCycleNeonColor,
  onToggleMinimize,
  onClose,
  activeId,
  isColumnMinimized,
  onToggleColumnMinimize,
  colWidth,
  onWidthChange,
  starredIds,
  onToggleStar,
  onCategoryChange,
  onPriorityChange,
}: {
  col: (typeof COLUMNS)[0];
  todos: IToDo[];
  onEdit: (t: IToDo) => void;
  onDelete: (id: string) => void;
  onToggleComplete: (t: IToDo) => void;
  onAddDays: (id: string, days: number) => void;
  onSubtasksChange?: (id: string, subtasks: NonNullable<IToDo['subtasks']>) => void;
  onNavigate: (page: INotePage, tabId?: string) => void;
  onCycleNeonColor?: (todo: IToDo) => void;
  onToggleMinimize?: (todo: IToDo) => void;
  onClose: () => void;
  activeId: string | null;
  isColumnMinimized: boolean;
  onToggleColumnMinimize: () => void;
  colWidth?: number;
  onWidthChange: (w: number) => void;
  starredIds: Set<string>;
  onToggleStar: (id: string) => void;
  onCategoryChange?: (id: string, category: string) => void;
  onPriorityChange?: (id: string, priority: string) => void;
}) => {
  const {setNodeRef, isOver} = useDroppable({id: col.id});
  const isOverWipLimit = col.id === 'in-progress' && todos.length > WIP_LIMIT;

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col relative rounded-2xl border transition-all duration-300 backdrop-blur-md ${
        isColumnMinimized ? 'min-w-[60px] max-w-[60px]' : colWidth ? '' : 'flex-1 min-w-[240px] max-w-[320px]'
      } ${isOver ? `${col.borderColor} ring-2 ${col.dropHighlight}` : `border-white/40 bg-white/20 shadow-lg`}`}
      style={{
        width: !isColumnMinimized && colWidth ? `${colWidth}px` : undefined,
        flex: !isColumnMinimized && colWidth ? 'none' : undefined,
        minWidth: !isColumnMinimized && colWidth ? '240px' : undefined,
      }}>
      {!isColumnMinimized && (
        <div
          className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-indigo-500/50 z-10 transition-colors rounded-r-2xl"
          onPointerDown={e => {
            e.preventDefault();
            const startX = e.clientX;
            const startWidth = colWidth || e.currentTarget.parentElement?.offsetWidth || 320;

            const onMove = (moveEvent: PointerEvent) => {
              const newWidth = Math.max(240, startWidth + (moveEvent.clientX - startX));
              onWidthChange(newWidth);
            };

            const onUp = () => {
              document.removeEventListener('pointermove', onMove);
              document.removeEventListener('pointerup', onUp);
            };

            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', onUp);
          }}
        />
      )}

      {/* Header */}
      <div
        className={`px-3 py-2.5 rounded-t-2xl flex ${
          isColumnMinimized ? 'flex-col gap-2' : 'justify-between'
        } items-center bg-white/30 backdrop-blur-sm border-b border-white/40`}>
        <div className={`flex items-center gap-2 ${isColumnMinimized ? 'flex-col' : ''}`}>
          <div className="flex items-center gap-1.5 flex-col">
            {col.icon}
            {isColumnMinimized && (
              <span
                className={`text-[10px] font-bold min-w-[20px] text-center py-0.5 px-1 rounded-md ${
                  isOverWipLimit ? 'bg-amber-200 text-amber-800' : 'bg-white/70 text-gray-400 border border-gray-100'
                }`}>
                {todos.length}
              </span>
            )}
          </div>
          {!isColumnMinimized && (
            <h3 className={`font-semibold text-[11px] uppercase tracking-widest ${col.headerText}`}>{col.title}</h3>
          )}
        </div>

        <div className={`flex items-center gap-1.5 ${isColumnMinimized ? 'flex-col mt-2' : ''}`}>
          {!isColumnMinimized && isOverWipLimit && (
            <ExclamationTriangleIcon
              className="h-3.5 w-3.5 text-amber-500"
              title={`WIP: ${todos.length}/${WIP_LIMIT}`}
            />
          )}

          {!isColumnMinimized && (
            <span
              className={`text-[10px] font-bold min-w-[20px] text-center py-0.5 px-1.5 rounded-md ${
                isOverWipLimit ? 'bg-amber-200 text-amber-800' : 'bg-white/70 text-gray-400 border border-gray-100'
              }`}>
              {todos.length}
            </span>
          )}

          <button
            onClick={onToggleColumnMinimize}
            className={`p-1 rounded-md hover:bg-white/50 text-gray-400 transition-colors ${
              isColumnMinimized ? 'rotate-180' : ''
            }`}
            title={isColumnMinimized ? 'Expand column' : 'Minimize column'}>
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Cards container */}
      <div
        className={`flex-1 p-2 space-y-2 overflow-y-auto overflow-x-hidden ${
          isColumnMinimized ? 'opacity-0 invisible hidden' : 'opacity-100 visible'
        }`}>
        {!isColumnMinimized && todos.length === 0 && (
          <div
            className={`flex flex-col items-center justify-center h-28 rounded-xl border-2 border-dashed ${col.borderColor} gap-1.5`}>
            {col.emptyIcon}
            <span className="text-[11px] text-gray-300">{col.emptyText}</span>
          </div>
        )}
        {!isColumnMinimized && (
          <SortableContext items={todos.map(t => t._id)} strategy={verticalListSortingStrategy}>
            {todos.map(todo => (
              <DraggableTask
                key={todo._id}
                todo={todo}
                onEdit={onEdit}
                onDelete={onDelete}
                onToggleComplete={onToggleComplete}
                onAddDays={onAddDays}
                onSubtasksChange={onSubtasksChange}
                onNavigate={onNavigate}
                onCycleNeonColor={onCycleNeonColor}
                onToggleMinimize={onToggleMinimize}
                onClose={onClose}
                isBeingDragged={activeId === todo._id}
                isStarred={starredIds.has(todo._id)}
                onToggleStar={() => onToggleStar(todo._id)}
                onCategoryChange={onCategoryChange ? (cat: string) => onCategoryChange(todo._id, cat) : undefined}
              onPriorityChange={onPriorityChange ? (p: string) => onPriorityChange(todo._id, p) : undefined}
              />
            ))}
          </SortableContext>
        )}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════ */
/*  DRAGGABLE WRAPPER                                                          */
/* ═══════════════════════════════════════════════════════════════════════════ */

const DraggableTask = ({
  todo,
  onEdit,
  onDelete,
  onToggleComplete,
  onAddDays,
  onSubtasksChange,
  onNavigate,
  onCycleNeonColor,
  onToggleMinimize,
  onClose,
  isBeingDragged,
  isStarred,
  onToggleStar,
  onCategoryChange,
  onPriorityChange,
}: {
  todo: IToDo;
  onEdit: (t: IToDo) => void;
  onDelete: (id: string) => void;
  onToggleComplete: (t: IToDo) => void;
  onAddDays: (id: string, days: number) => void;
  onSubtasksChange?: (id: string, subtasks: NonNullable<IToDo['subtasks']>) => void;
  onNavigate: (page: INotePage, tabId?: string) => void;
  onCycleNeonColor?: (todo: IToDo) => void;
  onToggleMinimize?: (todo: IToDo) => void;
  onClose: () => void;
  isBeingDragged: boolean;
  isStarred: boolean;
  onToggleStar: () => void;
  onCategoryChange?: (category: string) => void;
  onPriorityChange?: (priority: string) => void;
}) => {
  const {attributes, listeners, setNodeRef, transform, transition} = useSortable({
    id: todo._id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  // When dragging: show a faded placeholder. The DragOverlay renders the visible card.
  if (isBeingDragged) {
    return (
      <div ref={setNodeRef} style={style} className="opacity-20 pointer-events-none">
        <TaskCard todo={todo} isStarred={isStarred} />
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes}>
      <TaskCard
        todo={todo}
        onEdit={() => onEdit(todo)}
        onDelete={() => onDelete(todo._id)}
        onToggleComplete={() => onToggleComplete(todo)}
        onAddDays={days => onAddDays(todo._id, days)}
        onSubtasksChange={subtasks => onSubtasksChange?.(todo._id, subtasks)}
        onNavigate={onNavigate}
        onCycleNeonColor={() => onCycleNeonColor?.(todo)}
        onToggleMinimize={() => onToggleMinimize?.(todo)}
        onClose={onClose}
        isStarred={isStarred}
        onToggleStar={onToggleStar}
        onCategoryChange={onCategoryChange}
        onPriorityChange={onPriorityChange}
      />
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════ */
/*  CHECKLIST SECTION (inline on card)                                         */
/* ═══════════════════════════════════════════════════════════════════════════ */

const ChecklistSection = ({
  todo,
  onSubtasksChange,
}: {
  todo: IToDo;
  onSubtasksChange?: (subtasks: NonNullable<IToDo['subtasks']>) => void;
}) => {
  const [newItemText, setNewItemText] = useState('');
  const subtasks = todo.subtasks || [];
  const doneCount = subtasks.filter(s => s.isCompleted).length;
  const pct = subtasks.length > 0 ? Math.round((doneCount / subtasks.length) * 100) : 0;

  const handleAdd = () => {
    const text = newItemText.trim();
    if (!text || !onSubtasksChange) return;
    onSubtasksChange([...subtasks, {title: text, isCompleted: false}]);
    setNewItemText('');
  };

  const handleToggle = (idx: number) => {
    if (!onSubtasksChange) return;
    const updated = [...subtasks];
    updated[idx] = {...updated[idx], isCompleted: !updated[idx].isCompleted};
    onSubtasksChange(updated);
  };

  const handleDelete = (idx: number) => {
    if (!onSubtasksChange) return;
    onSubtasksChange(subtasks.filter((_, i) => i !== idx));
  };

  const handleMoveUp = (idx: number) => {
    if (!onSubtasksChange || idx === 0) return;
    const updated = [...subtasks];
    const temp = updated[idx - 1];
    updated[idx - 1] = updated[idx];
    updated[idx] = temp;
    onSubtasksChange(updated);
  };

  const handleMoveDown = (idx: number) => {
    if (!onSubtasksChange || idx === subtasks.length - 1) return;
    const updated = [...subtasks];
    const temp = updated[idx + 1];
    updated[idx + 1] = updated[idx];
    updated[idx] = temp;
    onSubtasksChange(updated);
  };

  return (
    <div className="mt-3 space-y-2" onPointerDown={e => e.stopPropagation()}>
      <div className="flex items-center justify-between text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
        <span>Checklist</span>
        {subtasks.length > 0 && (
          <span className={pct === 100 ? 'text-emerald-500' : ''}>
            {doneCount}/{subtasks.length}
          </span>
        )}
      </div>

      {/* Progress bar */}
      {subtasks.length > 0 && (
        <div className="h-1 rounded-full bg-gray-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              pct === 100 ? 'bg-emerald-400' : 'bg-indigo-400'
            }`}
            style={{width: `${pct}%`}}
          />
        </div>
      )}

      {/* Items */}
      <div className="space-y-1 max-h-48 overflow-y-auto no-scrollbar">
        {subtasks.map((st, idx) => (
          <div key={st._id || idx} className="flex items-start gap-2 group/st">
            <button
              onClick={e => {
                e.stopPropagation();
                handleToggle(idx);
              }}
              className={`flex-shrink-0 mt-0.5 transition-colors ${
                st.isCompleted ? 'text-emerald-500' : 'text-gray-300 hover:text-emerald-400'
              }`}>
              {st.isCompleted ? (
                <CheckIcon className="h-3.5 w-3.5 stroke-[3]" />
              ) : (
                <div className="h-3 w-3 rounded-sm border border-gray-300" />
              )}
            </button>
            <span
              className={`text-[11px] leading-tight flex-1 ${
                st.isCompleted ? 'text-gray-400 line-through' : 'text-gray-600'
              }`}>
              {st.title}
            </span>
            <div className="opacity-0 group-hover/st:opacity-100 flex flex-col -m-1">
              <button
                onClick={e => {
                  e.stopPropagation();
                  handleMoveUp(idx);
                }}
                disabled={idx === 0}
                className={`p-0.5 transition-all ${
                  idx === 0 ? 'text-gray-100 cursor-not-allowed' : 'text-gray-300 hover:text-indigo-400'
                }`}
                title="Move Up">
                <ChevronUpIcon className="h-2.5 w-2.5" />
              </button>
              <button
                onClick={e => {
                  e.stopPropagation();
                  handleMoveDown(idx);
                }}
                disabled={idx === subtasks.length - 1}
                className={`p-0.5 transition-all ${
                  idx === subtasks.length - 1
                    ? 'text-gray-100 cursor-not-allowed'
                    : 'text-gray-300 hover:text-indigo-400'
                }`}
                title="Move Down">
                <ChevronDownIcon className="h-2.5 w-2.5" />
              </button>
            </div>
            <button
              onClick={e => {
                e.stopPropagation();
                handleDelete(idx);
              }}
              className="opacity-0 group-hover/st:opacity-100 p-0.5 text-gray-300 hover:text-red-400 transition-all ml-0.5"
              title="Remove">
              <TrashIcon className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Add new item */}
      {onSubtasksChange && (
        <div className="flex items-center gap-1.5">
          <PlusIcon className="h-3 w-3 text-gray-300 flex-shrink-0" />
          <input
            type="text"
            value={newItemText}
            onChange={e => setNewItemText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Add item..."
            className="flex-1 text-[11px] bg-transparent border-none outline-none text-gray-600 placeholder:text-gray-300 py-0.5"
          />
          {newItemText.trim() && (
            <button
              onClick={handleAdd}
              className="text-[10px] font-semibold text-indigo-500 hover:text-indigo-600 transition-colors">
              Add
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════ */
/*  TASK CARD                                                                  */
/* ═══════════════════════════════════════════════════════════════════════════ */

const TaskCard = ({
  todo,
  isOverlay,
  onEdit,
  onDelete,
  onToggleComplete,
  onAddDays,
  onSubtasksChange,
  onNavigate,
  onCycleNeonColor,
  onToggleMinimize,
  onClose,
  isStarred,
  onToggleStar,
  onCategoryChange,
  onPriorityChange,
}: {
  todo: IToDo;
  isOverlay?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onToggleComplete?: () => void;
  onAddDays?: (days: number) => void;
  onSubtasksChange?: (subtasks: NonNullable<IToDo['subtasks']>) => void;
  onNavigate?: (page: INotePage, tabId?: string) => void;
  onCycleNeonColor?: () => void;
  onToggleMinimize?: () => void;
  onClose?: () => void;
  isStarred?: boolean;
  onToggleStar?: () => void;
  onCategoryChange?: (category: string) => void;
  onPriorityChange?: (priority: string) => void;
}) => {
  const isDone = todo.status === 'done' || todo.isCompleted;
  const isMinimized = todo.isMinimized ?? true;
  const dateInfo = todo.dueDate ? getRelativeDate(todo.dueDate) : null;
  const subtaskCount = todo.subtasks?.length || 0;
  const subtaskDone = todo.subtasks?.filter(s => s.isCompleted).length || 0;
  const subtaskPct = subtaskCount > 0 ? Math.round((subtaskDone / subtaskCount) * 100) : 0;
  const prio = priorityLabel[todo.priority] || priorityLabel.None;
  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const catRef = React.useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  React.useEffect(() => {
    if (!catDropdownOpen) return;
    const handler = (e: MouseEvent) => {
      if (catRef.current && !catRef.current.contains(e.target as Node)) setCatDropdownOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [catDropdownOpen]);

  const neonColors = {
    red: 'before:bg-[conic-gradient(from_0deg,transparent,#ff3333,transparent)]',
    blue: 'before:bg-[conic-gradient(from_0deg,transparent,#3366ff,transparent)]',
    green: 'before:bg-[conic-gradient(from_0deg,transparent,#33ff33,transparent)]',
  };

  return (
    <div
      onContextMenu={e => {
        if (!isOverlay && onCycleNeonColor) {
          e.preventDefault();
          onCycleNeonColor();
        }
      }}
      className={`relative group rounded-xl border transition-all duration-150 overflow-hidden ${
        todo.neonColor && neonColors[todo.neonColor]
          ? `isolate ring-0 border-transparent bg-white/80 backdrop-blur-md shadow-sm hover:shadow-md before:absolute before:-z-20 before:-inset-[100%] before:animate-[spin_3s_linear_infinite] ${
              neonColors[todo.neonColor]
            } before:content-[""] after:absolute after:inset-[3.5px] after:-z-10 after:bg-white/80 after:backdrop-blur-md after:rounded-[10px] after:content-[""]`
          : isOverlay
          ? 'shadow-2xl ring-2 ring-gray-900/10 rotate-[1.5deg] scale-[1.03] bg-white/90 backdrop-blur-md'
          : isDone
          ? 'bg-white/40 backdrop-blur-sm border-white/30 opacity-55'
          : dateInfo?.isOverdue
          ? 'bg-white/75 backdrop-blur-md border-red-200/60 hover:border-red-300/80 hover:shadow-md hover:shadow-red-100/30'
          : 'bg-white/75 backdrop-blur-md border-white/50 hover:border-white/70 hover:shadow-md hover:shadow-gray-200/40'
      } ${!isOverlay ? 'cursor-grab active:cursor-grabbing' : ''}`}>
      {/* Priority top accent line */}
      <div className={`h-[3px] w-full ${priorityAccent[todo.priority] || priorityAccent.None}`} />

      <div className="px-3 py-2.5">
        {/* Title row with actions */}
        <div className="flex items-start gap-2">
          {/* Complete checkbox */}
          {onToggleComplete && (
            <button
              onClick={e => {
                e.stopPropagation();
                e.preventDefault();
                onToggleComplete();
              }}
              onPointerDown={e => e.stopPropagation()}
              className={`flex-shrink-0 mt-0.5 transition-all ${
                isDone ? 'text-emerald-500 scale-110' : 'text-gray-300 hover:text-emerald-400'
              }`}
              title={isDone ? 'Mark incomplete' : 'Mark complete'}>
              {isDone ? (
                <CheckCircleSolid className="h-[18px] w-[18px]" />
              ) : (
                <div className="h-[18px] w-[18px] rounded-full border-2 border-gray-300 hover:border-emerald-400 transition-colors" />
              )}
            </button>
          )}

          <div className="flex-1 min-w-0">
            <h4
              className={`text-[13px] font-medium leading-snug line-clamp-2 ${
                isDone ? 'line-through text-gray-400' : 'text-gray-800'
              }`}>
              {todo.title}
            </h4>
            {/* Next Task Preview (only if minimized and has pending subtasks) */}
            {isMinimized && todo.subtasks && todo.subtasks.some(s => !s.isCompleted) && (
              <div className="mt-1 flex items-center gap-1.5 py-1 px-2 rounded-lg bg-indigo-50/50 border border-indigo-100/50">
                <div className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-pulse" />
                <span className="text-[10px] font-medium text-indigo-600 truncate">
                  {todo.subtasks.find(s => !s.isCompleted)?.title}
                </span>
              </div>
            )}
          </div>

          {/* Right column: minimize · priority dots · actions */}
          {!isOverlay && (
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0" onPointerDown={e => e.stopPropagation()}>
              {/* Minimize toggle */}
              {onToggleMinimize && (
                <button
                  onClick={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleMinimize();
                  }}
                  className="p-1 text-gray-400 hover:text-gray-700 rounded-md transition-colors self-end"
                  title={isMinimized ? 'Expand' : 'Collapse'}>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`h-4 w-4 transition-transform duration-200 ${isMinimized ? 'rotate-180' : ''}`}>
                    <path
                      fillRule="evenodd"
                      d="M14.77 12.79a.75.75 0 01-1.06-.02L10 8.832 6.29 12.77a.75.75 0 11-1.08-1.04l4.25-4.5a.75.75 0 011.08 0l4.25 4.5a.75.75 0 01-.02 1.06z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              )}

              {/* Mac-style priority dots — red=High, amber=Medium, green=Low */}
              {onPriorityChange && (
                <div className="flex items-center gap-[5px]">
                  {(
                    [
                      {p: 'High', active: 'bg-red-400 shadow-[0_0_6px_1px_rgba(248,113,113,0.7)]', inactive: 'bg-red-200/50 hover:bg-red-300/70', ring: 'ring-red-300'},
                      {p: 'Medium', active: 'bg-amber-400 shadow-[0_0_6px_1px_rgba(251,191,36,0.7)]', inactive: 'bg-amber-200/50 hover:bg-amber-300/70', ring: 'ring-amber-300'},
                      {p: 'Low', active: 'bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.7)]', inactive: 'bg-emerald-200/50 hover:bg-emerald-300/70', ring: 'ring-emerald-300'},
                    ] as const
                  ).map(({p, active, inactive, ring}) => {
                    const isActive = todo.priority === p;
                    return (
                      <button
                        key={p}
                        onClick={e => {
                          e.stopPropagation();
                          e.preventDefault();
                          onPriorityChange(isActive ? 'None' : p);
                        }}
                        className={`h-[11px] w-[11px] rounded-full transition-all duration-150 ${
                          isActive ? `${active} ring-1 ${ring} ring-offset-[1.5px]` : inactive
                        }`}
                        title={isActive ? `Remove ${p} priority` : `Set ${p} priority`}
                      />
                    );
                  })}
                </div>
              )}

              {/* Edit · Delete · Star */}
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                {onEdit && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      e.preventDefault();
                      onEdit();
                    }}
                    className="p-1 text-gray-400 hover:text-gray-700 rounded-md hover:bg-gray-100/80 transition-colors"
                    title="Edit">
                    <PencilIcon className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDelete && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      e.preventDefault();
                      onDelete();
                    }}
                    className="p-1 text-gray-400 hover:text-red-500 rounded-md hover:bg-red-50/80 transition-colors"
                    title="Delete">
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                )}
                {onToggleStar && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      e.preventDefault();
                      onToggleStar();
                    }}
                    className={`p-1 rounded-md transition-all duration-200 ${
                      isStarred ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    title={isStarred ? 'Unstar' : 'Star this task'}>
                    {isStarred ? (
                      <StarIconSolid
                        className="h-3.5 w-3.5 transition-all duration-300"
                        style={{
                          color: '#ff1744',
                          filter: 'drop-shadow(0 0 6px #ff1744) drop-shadow(0 0 14px #ff174488)',
                        }}
                      />
                    ) : (
                      <StarIcon className="h-3.5 w-3.5 text-gray-300/40 hover:text-gray-400 transition-colors duration-200" />
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {!isMinimized && (
          <>
            {/* Metadata row */}
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {/* Priority badge */}
              {todo.priority && todo.priority !== 'None' && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded-md font-medium ${prio.bg} ${prio.color}`}>
                  <FlagIcon className="h-2.5 w-2.5" />
                  {todo.priority}
                </span>
              )}
              {/* Category badge — clickable to change */}
              {onCategoryChange ? (
                <div className="relative" ref={catRef} onPointerDown={e => e.stopPropagation()}>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      e.preventDefault();
                      setCatDropdownOpen(v => !v);
                    }}
                    className={`inline-block px-1.5 py-0.5 text-[10px] rounded-md font-medium cursor-pointer hover:ring-1 hover:ring-gray-300 transition-all ${
                      todo.category
                        ? 'bg-gray-100 text-gray-500'
                        : 'bg-gray-50 text-gray-300 border border-dashed border-gray-200'
                    }`}
                    title="Change category">
                    {todo.category ? todo.category.replace('!', '') : '+ Category'}
                  </button>
                  {catDropdownOpen && (
                    <div className="absolute top-full mt-1 left-0 z-50 min-w-[140px] bg-white rounded-xl shadow-xl border border-gray-100 py-1 overflow-hidden">
                      {TASK_CATEGORIES.map(cat => (
                        <button
                          key={cat.value}
                          onClick={e => {
                            e.stopPropagation();
                            e.preventDefault();
                            onCategoryChange(cat.value);
                            setCatDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-[11px] font-medium transition-colors ${
                            todo.category === cat.value
                              ? 'bg-indigo-600 text-white'
                              : `text-gray-700 hover:${cat.color}`
                          }`}>
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                todo.category && (
                  <span className="inline-block px-1.5 py-0.5 text-[10px] rounded-md bg-gray-100 text-gray-500 font-medium">
                    {todo.category.replace('!', '')}
                  </span>
                )
              )}
              {todo.aiGenerated && (
                <span className="text-[9px] text-violet-500 font-bold px-1 rounded bg-violet-50">AI</span>
              )}
              {/* Attachment indicators */}
              {todo.attachments &&
                todo.attachments.length > 0 &&
                (() => {
                  const emailCount = todo.attachments.filter(a => /\.(msg|eml)$/i.test(a.name)).length;
                  const otherCount = todo.attachments.length - emailCount;
                  return (
                    <>
                      {emailCount > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded-md bg-blue-50 text-blue-600 font-medium cursor-pointer hover:bg-blue-100 transition-colors"
                          onClick={e => {
                            e.stopPropagation();
                            e.preventDefault();
                            if (onEdit) onEdit();
                          }}
                          onPointerDown={e => e.stopPropagation()}
                          title="Open to view email attachments">
                          <EnvelopeIcon className="h-3 w-3" />
                          {emailCount}
                        </span>
                      )}
                      {otherCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] rounded-md bg-gray-100 text-gray-500 font-medium">
                          <PaperClipIcon className="h-3 w-3" />
                          {otherCount}
                        </span>
                      )}
                    </>
                  );
                })()}
            </div>

            {/* Checklist Section – Inline Editable */}
            <ChecklistSection todo={todo} onSubtasksChange={onSubtasksChange} />

            <div className="mt-2.5 flex items-center justify-between text-[11px] text-gray-400">
              <div className="flex items-center gap-3">
                {dateInfo && (
                  <span className={`flex items-center gap-1 ${dateInfo.className}`}>
                    <CalendarIcon className="h-3 w-3" />
                    {dateInfo.text}
                  </span>
                )}
                {!isOverlay && onAddDays && (
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        e.preventDefault();
                        onAddDays(1);
                      }}
                      onPointerDown={e => e.stopPropagation()}
                      className="px-1 py-0.5 text-[9px] font-medium text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                      title="Add 1 Day">
                      +1
                    </button>
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        e.preventDefault();
                        onAddDays(3);
                      }}
                      onPointerDown={e => e.stopPropagation()}
                      className="px-1 py-0.5 text-[9px] font-medium text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                      title="Add 3 Days">
                      +3
                    </button>
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        e.preventDefault();
                        onAddDays(7);
                      }}
                      onPointerDown={e => e.stopPropagation()}
                      className="px-1 py-0.5 text-[9px] font-medium text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                      title="Add 7 Days">
                      +7
                    </button>
                  </div>
                )}
                {todo.attachments && todo.attachments.length > 0 && (
                  <div className="flex items-center gap-1">
                    {todo.attachments.map((att, idx) => {
                      const isDrive = att.storageType === 'drive';
                      const link = isDrive ? openLink(att.webViewLink, att.fileId) : `/api/todos/attachment?todoId=${todo._id}&index=${idx}`;
                      return (
                        <a
                          key={idx}
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`transition-colors ${
                            isDrive ? 'text-blue-400 hover:text-blue-600' : 'text-gray-300 hover:text-gray-500'
                          }`}
                          title={`${isDrive ? 'Drive' : 'Download'} - ${att.name}`}
                          onClick={e => e.stopPropagation()}
                          onPointerDown={e => e.stopPropagation()}>
                          <PaperClipIcon className="h-3 w-3" />
                        </a>
                      );
                    })}
                  </div>
                )}
                {!isOverlay && onNavigate && typeof todo.sourcePageId !== 'string' && todo.sourcePageId?.title && (
                  <button
                    className="flex items-center gap-0.5 text-[10px] text-gray-400 hover:text-indigo-500 transition-colors"
                    onClick={e => {
                      e.stopPropagation();
                      e.preventDefault();
                      const targetId =
                        todo.tabId && !todo.tabId.startsWith('new-') && !todo.tabId.startsWith('default-')
                          ? todo.tabId
                          : todo.tabName;
                      onNavigate(todo.sourcePageId as unknown as INotePage, targetId);
                      onClose?.();
                    }}
                    onPointerDown={e => e.stopPropagation()}
                    title="Go to Note">
                    <ArrowTopRightOnSquareIcon className="h-2.5 w-2.5" />
                    <span className="truncate max-w-[80px]"> {todo.sourcePageId.title}</span>
                  </button>
                )}
              </div>

              {/* Subtask progress micro-bar */}
              {subtaskCount > 0 && (
                <div className="flex items-center gap-1.5">
                  <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                      style={{width: `${subtaskPct}%`}}
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                    <CheckIcon className="h-2.5 w-2.5" />
                    {subtaskDone}/{subtaskCount}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
export default ToDoBoard;
