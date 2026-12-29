import { type ReactNode, useRef } from "react";
import ReactMarkdown from "react-markdown";
import { Sheet, SheetContent, SheetHeader, SheetDescription, SheetTitle } from "./ui/sheet";
import { Skeleton } from "./ui/skeleton";

export function RecordPanel({
  open,
  close,
  title,
  context,
  children,
  returnFocus,
}: {
  open: boolean;
  close: () => void;
  title: string;
  context: string;
  children: ReactNode;
  returnFocus?: HTMLElement | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <SheetContent
        side="right"
        className="flex h-dvh w-full flex-col gap-0 p-0 sm:max-w-xl lg:max-w-2xl motion-reduce:animate-none"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (returnFocus?.isConnected) {
            event.preventDefault();
            returnFocus.focus({ preventScroll: true });
          }
        }}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b py-5 pl-6 pr-14 text-left">
          <SheetDescription className="truncate text-xs font-medium">{context}</SheetDescription>
          <SheetTitle
            tabIndex={-1}
            ref={heading}
            className="max-h-[20dvh] overflow-y-auto text-balance text-xl leading-snug [overflow-wrap:anywhere] outline-none"
          >
            {title}
          </SheetTitle>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function RecordContent({ text }: { text: string }) {
  return (
    <div className="prose-notion min-w-0 [overflow-wrap:anywhere] [&_h1]:text-xl [&_h2]:text-lg [&_pre]:max-w-full">
      <ReactMarkdown
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) => (
            <a href={href} rel="noreferrer" target="_blank">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export function RecordsLoading({ label = "Loading records" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="space-y-3 motion-safe:animate-in motion-safe:fade-in"
    >
      <span className="text-sm text-muted-foreground">{label}…</span>
      <div className="divide-y rounded-lg border" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-8 px-4 py-4">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-1/5" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
