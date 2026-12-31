import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getSession } from "@/lib/roles";
import { projectChat } from "@/lib/ai.functions";
import { getConsultationHistory } from "@/lib/records.functions";
import { useCurrentProject } from "@/hooks/use-current-project";

import { PageHeader } from "@/routes/_authenticated/route";
import { EmptyState, Markdown } from "@/components/ui-blocks";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";

type Msg = { role: "user" | "assistant"; content: string };

export const Route = createFileRoute("/_authenticated/modules/assistant")({ component: Assistant });

function Assistant() {
  const { projectId } = useCurrentProject();
  return <AssistantWorkspace key={projectId || "none"} />;
}

function AssistantWorkspace() {
  const { projectId, current } = useCurrentProject();
  const chatFn = useServerFn(projectChat);
  const fetchHistory = useServerFn(getConsultationHistory);
  const qc = useQueryClient();
  const session = getSession();
  const historyKey = ["consultations", "assistant", projectId, session?.userId, session?.roleId];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: () => fetchHistory({ data: { project_id: projectId!, module: "assistant" } }),
    enabled: !!projectId,
  });
  const [previous, setPrevious] = useState<typeof history.data>();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const m = useMutation({
    mutationFn: (next: Msg[]) =>
      chatFn({
        data: {
          project_id: projectId!,
          messages: next.slice(-7).map((msg) => ({ ...msg, content: msg.content.slice(0, 6000) })),
        },
      }),
    onSuccess: (r) => {
      setMessages((prev) => [...prev, { role: "assistant", content: r.reply }]);
      qc.invalidateQueries({ queryKey: historyKey });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 1e9, behavior: "smooth" });
  }, [messages]);

  const send = () => {
    if (m.isPending || !input.trim() || !projectId) return;
    if (!messages.length) setPrevious(history.data ?? []);
    const next: Msg[] = [...messages, { role: "user", content: input.trim() }];
    setMessages(next);
    setInput("");
    m.mutate(next);
  };

  return (
    <>
      <PageHeader title="Assistant" />
      <div className="flex w-full flex-1 flex-col px-4 py-4 space-y-4">
        {!current ? (
          <EmptyState
            icon={MessageSquare}
            title="Select a project"
            description="Choose a project to start chatting."
          />
        ) : (
          <div className="flex flex-col flex-1">
            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto pb-4">
              <p className="text-sm text-muted-foreground">
                Ask about a saved title, code or owner. Your history is saved for this account and
                role. When enabled, the AI provider receives your current and recent questions and
                matching project records. Otherwise, you see local matches and their links.
              </p>
              {history.isPending && (
                <p role="status" className="text-sm text-muted-foreground">
                  Loading conversations…
                </p>
              )}
              {history.isError && <p role="alert">Could not load saved consultations.</p>}
              {messages.length === 0 && history.isSuccess && !history.data?.length && (
                <p className="text-sm">Ask a question about {current.name}.</p>
              )}
              {(previous ?? history.data)
                ?.slice(0, 5)
                .reverse()
                .map((item) => (
                  <div key={item.id} className="space-y-3">
                    <p className="rounded-lg bg-muted p-3">{item.content.prompt}</p>
                    <Markdown>{item.content.response}</Markdown>
                  </div>
                ))}
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-xl border p-4 ${msg.role === "user" ? "bg-secondary" : "bg-card"}`}
                >
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {msg.role === "user" ? "You" : "Assistant"}
                  </div>
                  {msg.role === "user" ? (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <Markdown>{msg.content}</Markdown>
                  )}
                </div>
              ))}
              {m.isPending && (
                <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                  Thinking…
                </div>
              )}
            </div>
            <div className="sticky bottom-0 border-t bg-background pt-3">
              <div className="flex gap-2">
                <Textarea
                  rows={2}
                  maxLength={6000}
                  aria-label="Message"
                  placeholder="Ask about this project…"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
                  }}
                />
                <Button
                  aria-label="Send message"
                  onClick={send}
                  disabled={m.isPending || !input.trim()}
                  className="self-end"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">Cmd/Ctrl + Enter to send</div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
