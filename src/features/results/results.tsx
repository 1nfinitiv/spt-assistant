import { useChoice } from "@/services/session";
import { workOptions } from "@/services/session";
import { latest, post } from "@/services/session";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState, useMemo } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, Eye, FilterX } from "lucide-react";
import { jobsQuery, resultsQuery } from "@/services/api";
import { filterResults, organizationName, priorityLabels } from "@/services/mock";
import type { StudentResult, Filters } from "@/types";
import {
  PageHeading,
  DemoNotice,
  Pill,
  DataFilters,
  SelectField,
  Empty,
  formatDate,
} from "@/components/common/shared";
import { useSettings } from "@/services/settings";
import { Button } from "@/components/ui/button";
export function Results() {
  const settings = useSettings();
  const { data } = useSuspenseQuery(resultsQuery);
  const navigate = useNavigate();
  const [filters, setFilters] = useChoice<Filters>("results.filters", {});
  const [sorting, setSorting] = useChoice<SortingState>("results.sort", []);
  const columns = useMemo<ColumnDef<StudentResult>[]>(
    () => [
      {
        accessorKey: "code",
        header: "Код учащегося",
        cell: (i) => (
          <>
            <strong>{String(i.getValue())}</strong>
            <div className="small-note">{i.row.original.cycle}</div>
          </>
        ),
      },
      {
        accessorKey: "organizationId",
        header: "Организация",
        cell: (i) => organizationName(String(i.getValue())),
      },
      { accessorKey: "group", header: "Класс / группа" },
      { accessorKey: "age", header: "Возраст" },
      {
        accessorKey: "date",
        header: "Дата импорта",
        cell: (i) => formatDate(String(i.getValue())),
      },
      {
        accessorKey: "workState",
        header: "Работа специалиста",
      },
      {
        accessorKey: "priority",
        header: "Основания для внимания",
        cell: (i) => <Pill value={String(i.getValue())} />,
      },
      {
        id: "actions",
        header: "",
        cell: () => <Eye size={15} className="text-muted-foreground" />,
      },
    ],
    [],
  );
  const [view, setView] = useChoice("results.view", "latest");
  const [batch, setBatch] = useChoice("results.batch", "");
  const [work, setWork] = useChoice("results.work", "");
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const filtered = useMemo(
    () =>
      filterResults(
        (view === "archive"
          ? data.filter((r) => r.archived)
          : view === "history"
            ? data.filter((r) => !r.archived)
            : latest(data)
        ).filter((r) => (!batch || r.batchId === batch) && (!work || r.workState === work)),
        filters,
      ),
    [data, filters, view, batch, work],
  );
  const { data: jobs } = useSuspenseQuery(jobsQuery);
  const archive = async () => {
    if (
      !confirm(
        (view === "archive" ? "Восстановить" : "Перенести в архив") +
          " все отфильтрованные анкеты (" +
          filtered.length +
          "), включая другие страницы? Последняя активная попытка попадёт в сводку.",
      )
    )
      return;
    setSaving(true);
    try {
      await post("spt/mark", {
        ids: filtered.map((r) => r.id),
        action: view === "archive" ? "restore" : "archive",
        user: settings.name,
      });
      await qc.invalidateQueries({ queryKey: ["results"] });
      toast.success("Выборка обновлена");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSaving(false);
    }
  };

  const [page, setPage] = useChoice("results.page", { pageIndex: 0, pageSize: settings.rows });
  const table = useReactTable({
    data: filtered,
    columns,
    state: {
      sorting,
      pagination: {
        pageIndex: Math.max(
          0,
          Math.min(page.pageIndex, Math.ceil(filtered.length / page.pageSize) - 1),
        ),
        pageSize: page.pageSize,
      },
    },
    onPaginationChange: setPage,
    autoResetPageIndex: false,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: settings.rows } },
  });
  const update = (f: Filters) => {
    setFilters(f);
    table.setPageIndex(0);
  };
  return (
    <>
      <PageHeading
        title="Результаты СПТ"
        subtitle={`Индивидуальные результаты тестирования · ${filtered.length} анкет`}
      />
      <DemoNotice />
      <div className="panel mb-6">
        <div className="filter-bar">
          <SelectField
            label="Раздел результатов"
            value={view}
            onChange={(v) => {
              setView(v);
              setBatch("");
              setWork("");
              update({});
            }}
            options={[
              { value: "latest", label: "Последние попытки" },
              { value: "history", label: "Все попытки" },
              { value: "archive", label: "Архив" },
            ]}
          />
          <SelectField
            label="Файл импорта"
            value={batch}
            onChange={(v) => {
              setBatch(v);
              table.setPageIndex(0);
            }}
            options={[
              { value: "", label: "Все загрузки" },
              ...jobs
                .filter((j) => data.some((r) => r.batchId === j.id))
                .map((j) => ({ value: j.id, label: j.name + " · " + j.date })),
            ]}
          />
          <Button variant="outline" disabled={!filtered.length || saving} onClick={archive}>
            {view === "archive" ? "Восстановить выборку" : "В архив"} · {filtered.length}
          </Button>
        </div>
        <div className="filter-bar">
          <div className="search-field">
            <Search />
            <input
              className="field"
              placeholder="Поиск по коду учащегося"
              aria-label="Поиск по коду учащегося"
              value={filters.search ?? ""}
              onChange={(e) => update({ ...filters, search: e.target.value })}
            />
          </div>
          <SelectField
            label="Работа специалиста"
            value={work}
            onChange={(v) => {
              setWork(v);
              table.setPageIndex(0);
            }}
            options={[{ value: "", label: "Все этапы работы" }, ...workOptions]}
          />
          <DataFilters
            includeArchive={view !== "latest"}
            cycle
            group
            filters={filters}
            setFilters={update}
          />

          <SelectField
            label="Приоритет"
            value={filters.priority ?? ""}
            onChange={(v) => update({ ...filters, priority: v })}
            options={[
              { value: "", label: "Все приоритеты" },
              ...Object.entries(priorityLabels).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Button
            variant="ghost"
            size="icon"
            title="Сбросить фильтры"
            aria-label="Сбросить фильтры"
            onClick={() => {
              setBatch("");
              setWork("");
              update({});
            }}
          >
            <FilterX />
          </Button>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              {table.getHeaderGroups().map((h) => (
                <tr key={h.id}>
                  {h.headers.map((c) => (
                    <th key={c.id}>
                      {c.column.getCanSort() ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="p-0 h-auto text-[10px]"
                          onClick={c.column.getToggleSortingHandler()}
                        >
                          {flexRender(c.column.columnDef.header, c.getContext())}
                          <ArrowUpDown size={11} />
                        </Button>
                      ) : (
                        flexRender(c.column.columnDef.header, c.getContext())
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((r) => (
                <tr
                  className="clickable-row"
                  key={r.id}
                  tabIndex={0}
                  aria-label={`Открыть ${r.original.code}`}
                  onClick={() => navigate({ to: "/results/$id", params: { id: r.original.id } })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      navigate({ to: "/results/$id", params: { id: r.original.id } });
                  }}
                >
                  {r.getVisibleCells().map((c) => (
                    <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && <Empty />}
        <div className="panel-footer flex-wrap gap-3">
          <span>
            Показано{" "}
            {filtered.length
              ? table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1
              : 0}
            –
            {Math.min(
              (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
              filtered.length,
            )}{" "}
            из {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <span>Строк на странице</span>
            <SelectField
              label="Строк на странице"
              value={String(table.getState().pagination.pageSize)}
              onChange={(v) => table.setPageSize(Number(v))}
              options={[10, 20, 50].map((n) => ({ value: String(n), label: String(n) }))}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Предыдущая страница"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              <ChevronLeft />
            </Button>
            <span>
              {table.getState().pagination.pageIndex + 1} / {Math.max(1, table.getPageCount())}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Следующая страница"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
