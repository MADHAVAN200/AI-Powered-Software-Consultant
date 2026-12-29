import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getFormOptions } from "@/lib/records.functions";
import { useCurrentProject } from "@/hooks/use-current-project";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RecordPanel, RecordContent } from "./record-panel";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { AppConnection } from "./app-connection";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

export type Entry = Record<string, unknown> & { id: string };
type Field = {
  key: string;
  label: string;
  required?: boolean;
  type?: "email" | "long" | "date" | "url" | "number";
  hint?: string;
  min?: number;
  max?: number;
  choices?: string[];
  limit?: number;
  initial?: string;
};
export type Layout = {
  item: string;
  fields: Field[];
  columns: string[];
  provider?: "github" | "jira";
};
export type Values = Record<string, string>;
const readable = (s: string) => s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const display = (value: unknown) => (value == null || value === "" ? "—" : String(value));

export function MainList({
  layout,
  rows,
  total,
  canWrite,
  queryKey,
  save,
  remove,
}: {
  layout: Layout;
  rows: Entry[];
  total?: number;
  canWrite: boolean;
  queryKey: readonly string[];
  save: (values: Values, row?: Entry) => Promise<unknown>;
  remove?: (id: string) => Promise<unknown>;
}) {
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<{ row?: Entry; preview?: boolean } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function openPanel(button: HTMLElement, row?: Entry, preview = false) {
    trigger.current = button;
    setEditor({ row, preview });
  }
  const qc = useQueryClient();
  const { projectId, current } = useCurrentProject();
  const fetchOptions = useServerFn(getFormOptions);
  const options = useQuery({
    queryKey: ["form-options", projectId],
    enabled: !!editor && !!projectId && canWrite,
    queryFn: () => fetchOptions({ data: { project_id: projectId! } }),
    retry: false,
  });
  const linked = layout.fields.some((f) => f.key === "related_requirement_id");
  const change = useMutation({
    mutationFn: async (action: { values: Values } | { deleteId: string }) => {
      if ("deleteId" in action) return remove!(action.deleteId);
      return save(action.values, editor?.row);
    },
    onSuccess: async (_, action) => {
      setEditor(null);
      if (!editor?.row) setSearch("");
      toast.success("deleteId" in action ? "Deleted" : "Saved");
      await Promise.all([
        qc.invalidateQueries({ queryKey }),
        qc.invalidateQueries({ queryKey: ["form-options", projectId] }),
      ]);
    },
    onError: (error) => toast.error(error.message),
  });
  const { item, fields, columns, provider } = layout;
  const term = search.trim().toLowerCase();
  const matches = term
    ? rows.filter(
        (row) =>
          String(row.code ?? "")
            .toLowerCase()
            .includes(term) ||
          fields.some((field) =>
            String(row[field.key] ?? "")
              .toLowerCase()
              .includes(term),
          ),
      )
    : rows;
  const row = editor?.row;
  const names = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <Search
            aria-hidden
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            className="pl-9"
            type="search"
            aria-label="Search records"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {provider && (
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">{provider === "jira" ? "Jira" : "GitHub"}</Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>{provider === "jira" ? "Jira" : "GitHub"}</DialogTitle>
              </DialogHeader>
              <AppConnection provider={provider} />
            </DialogContent>
          </Dialog>
        )}
        {canWrite && !(provider === "github" && rows.length) && (
          <Button onClick={(event) => openPanel(event.currentTarget)}>
            <Plus aria-hidden className="size-4" />
            Add {item}
          </Button>
        )}
      </div>
      {total != null && total > rows.length && (
        <p className="text-sm text-muted-foreground">
          Showing and searching the latest {rows.length} of {total} records.
        </p>
      )}
      {!matches.length ? (
        <p
          role="status"
          className="rounded-lg border border-dashed px-4 py-12 text-center text-sm text-muted-foreground"
        >
          {term ? "No matches found." : "No records yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                {columns.map((key) => (
                  <th scope="col" key={key} className="px-4 py-3 font-medium">
                    {names[key]}
                  </th>
                ))}
                <th scope="col" className="sr-only">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {matches.map((entry) => (
                <tr
                  key={entry.id}
                  className="group cursor-pointer border-t transition-colors hover:bg-muted/50 focus-within:bg-muted/50"
                  onClick={(event) => {
                    if (window.getSelection()?.toString()) return;
                    const button = event.currentTarget.querySelector("button");
                    if (button) openPanel(button, entry, true);
                  }}
                >
                  {columns.map((key, index) => {
                    const value = display(entry[key]);
                    return (
                      <td
                        key={key}
                        className={
                          index === 0 ? "px-4 py-3 font-medium" : "px-4 py-3 text-muted-foreground"
                        }
                      >
                        {index === 0 ? (
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            className="block max-w-80 cursor-pointer rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={(event) => {
                              event.stopPropagation();
                              openPanel(event.currentTarget, entry, true);
                            }}
                          >
                            {typeof entry.code === "string" && entry.code && (
                              <span className="block text-xs text-muted-foreground">
                                {entry.code}
                              </span>
                            )}
                            <span
                              className="block truncate group-hover:underline underline-offset-4"
                              title={value}
                            >
                              {value}
                            </span>
                          </button>
                        ) : (
                          <span className="block max-w-80 truncate" title={value}>
                            {fields.find((f) => f.key === key)?.choices ? readable(value) : value}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="w-20 px-3 py-2 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`${canWrite ? "Edit" : "View"} ${display(entry[columns[0]])}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        openPanel(event.currentTarget, entry, !canWrite);
                      }}
                    >
                      {canWrite ? "Edit" : "View"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RecordPanel
        open={!!editor}
        close={() => {
          if (!change.isPending) setEditor(null);
        }}
        context={[current?.name, readable(item), row?.code].filter(Boolean).join(" · ")}
        title={editor?.preview && row ? display(row[columns[0]]) : (row ? "Edit " : "Add ") + item}
        returnFocus={trigger.current}
      >
        {editor?.preview && row ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-2">
              <dl className="divide-y">
                {fields.map((field) => {
                  const raw = row[field.key];
                  if (field.key === columns[0] || raw == null || raw === "") return null;
                  const related = field.key === "related_requirement_id";
                  if (related && !canWrite) return null;
                  const requirement = related
                    ? options.data?.requirements.find((r) => r.id === raw)
                    : null;
                  const value = related
                    ? requirement
                      ? [requirement.code, requirement.title].join(" · ")
                      : options.isPending
                        ? "Loading…"
                        : "Requirement unavailable"
                    : field.choices
                      ? readable(String(raw))
                      : display(raw);
                  return (
                    <div
                      key={field.key}
                      className={
                        field.type === "long"
                          ? "space-y-2 py-4"
                          : "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-3.5"
                      }
                    >
                      <dt className="text-sm font-medium text-muted-foreground">{field.label}</dt>
                      <dd className="min-w-0 text-sm leading-6 [overflow-wrap:anywhere]">
                        {field.key === "content_md" ? (
                          <RecordContent text={value} />
                        ) : (
                          <span className="whitespace-pre-wrap">{value}</span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
            {canWrite && (
              <div className="flex justify-end border-t px-6 py-4">
                <Button onClick={() => setEditor({ row })}>Edit {item}</Button>
              </div>
            )}
          </>
        ) : (
          editor && (
            <form
              key={row?.id ?? "create"}
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(e) => {
                e.preventDefault();
                if (!canWrite || change.isPending || (linked && !options.data)) return;
                const form = new FormData(e.currentTarget);
                const values: Values = {};
                for (const field of fields) {
                  const value = String(form.get(field.key) ?? "");
                  if (field.required && !value.trim()) {
                    toast.error(`Enter ${field.label.toLowerCase()}`);
                    return;
                  }
                  values[field.key] = field.type === "long" ? value : value.trim();
                }
                change.mutate({ values });
              }}
            >
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
                {options.error && (
                  <p role="alert" className="text-sm text-destructive">
                    Could not load related records.{" "}
                    <button type="button" className="underline" onClick={() => options.refetch()}>
                      Retry
                    </button>
                  </p>
                )}
                <datalist id="project-people">
                  {options.data?.people.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                {fields.map((field) => {
                  if (!canWrite && field.key === "related_requirement_id") return null;
                  const value = String(row?.[field.key] ?? (row ? "" : (field.initial ?? "")));
                  const props = {
                    name: field.key,
                    defaultValue: value,
                    required: field.required,
                    disabled: !canWrite || change.isPending,
                  };
                  return (
                    <label key={field.key} className="block space-y-1.5 text-sm font-medium">
                      <span>
                        {field.label}
                        {field.required ? " *" : ""}
                      </span>
                      {field.hint && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {field.hint}
                        </span>
                      )}
                      {field.key === "related_requirement_id" ? (
                        <select
                          key={options.data ? "loaded" : "loading"}
                          {...props}
                          disabled={!options.data || props.disabled}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="">No linked requirement</option>
                          {value && !options.data?.requirements.some((r) => r.id === value) && (
                            <option value={value}>Existing link</option>
                          )}
                          {options.data?.requirements.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.code} · {r.title}
                            </option>
                          ))}
                        </select>
                      ) : field.choices ? (
                        <select
                          {...props}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          {!field.required && <option value="">Unspecified</option>}
                          {value && !field.choices.includes(value) && (
                            <option value={value}>{readable(value)}</option>
                          )}
                          {field.choices.map((choice) => (
                            <option key={choice} value={choice}>
                              {readable(choice)}
                            </option>
                          ))}
                        </select>
                      ) : field.type === "long" ? (
                        <Textarea
                          {...props}
                          maxLength={field.limit}
                          className={field.key === "content_md" ? "min-h-56" : "min-h-24"}
                        />
                      ) : (
                        <Input
                          {...props}
                          list={
                            ["owner", "responsible", "tester"].includes(field.key)
                              ? "project-people"
                              : undefined
                          }
                          type={field.type}
                          min={field.min}
                          max={field.max}
                          maxLength={field.limit ?? 300}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-4">
                {canWrite && row && remove && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    disabled={change.isPending}
                    onClick={() => {
                      if (window.confirm(`Delete this ${item} and its related records?`))
                        change.mutate({ deleteId: row.id });
                    }}
                  >
                    Delete
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={change.isPending}
                  onClick={() => setEditor(null)}
                >
                  {canWrite ? "Cancel" : "Close"}
                </Button>
                {canWrite && (
                  <Button type="submit" disabled={change.isPending || (linked && !options.data)}>
                    {change.isPending ? "Saving…" : "Save"}
                  </Button>
                )}
              </div>
            </form>
          )
        )}
      </RecordPanel>
    </div>
  );
}
