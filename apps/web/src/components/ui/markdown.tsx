import ReactMarkdown from "react-markdown";

// react-markdown does not render raw HTML unless rehype-raw is added, so the text cannot carry
// markup through to the DOM and needs no separate sanitiser. Links open in a new tab with
// noreferrer, because a description can hold anything a capture arrived with.
export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm break-words">
      <ReactMarkdown
        components={{
          a: ({ children: text, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="break-all underline underline-offset-4 hover:text-primary"
            >
              {text}
            </a>
          ),
          p: ({ children: text }) => <p className="whitespace-pre-wrap">{text}</p>,
          ul: ({ children: items }) => (
            <ul className="flex list-disc flex-col gap-1 pl-5">{items}</ul>
          ),
          // A list written as "3." means to start at three, so the number has to survive.
          ol: ({ children: items, start }) => (
            <ol start={start} className="flex list-decimal flex-col gap-1 pl-5">
              {items}
            </ol>
          ),
          h1: ({ children: text }) => <h3 className="font-medium">{text}</h3>,
          h2: ({ children: text }) => <h3 className="font-medium">{text}</h3>,
          h3: ({ children: text }) => <h3 className="font-medium">{text}</h3>,
          code: ({ children: text }) => (
            <code className="rounded-sm bg-muted px-1 py-0.5 text-[0.9em]">{text}</code>
          ),
          blockquote: ({ children: text }) => (
            <blockquote className="border-l-2 pl-3 text-muted-foreground">{text}</blockquote>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
