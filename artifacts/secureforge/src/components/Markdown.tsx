import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge } from "./ui/badge";

interface MarkdownProps {
  content: string;
}

export function Markdown({ content }: MarkdownProps) {
  // Pre-process common severity patterns to make them easier to style
  // We'll just rely on the custom components below to style strong text that matches severities.

  return (
    <div className="prose prose-sm dark:prose-invert max-w-none prose-pre:bg-sidebar prose-pre:border prose-pre:border-border prose-pre:text-primary prose-a:text-primary">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ node, inline, className, children, ...props }: any) {
            const match = /language-(\w+)/.exec(className || "");
            return !inline ? (
              <pre className="p-4 rounded-md border border-border bg-sidebar overflow-x-auto text-xs font-mono">
                <code className={match ? `language-${match[1]}` : ""} {...props}>
                  {children}
                </code>
              </pre>
            ) : (
              <code className="bg-sidebar-accent text-sidebar-accent-foreground px-1.5 py-0.5 rounded-sm text-[11px] font-mono" {...props}>
                {children}
              </code>
            );
          },
          strong({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) {
            const text = String(children);
            if (text.includes("Critical") || text.includes("CRITICAL")) {
              return <Badge variant="destructive" className="mx-1 font-mono text-[10px]">CRITICAL</Badge>;
            }
            if (text.includes("High") || text.includes("HIGH")) {
              return <Badge className="mx-1 bg-orange-600 text-white hover:bg-orange-700 font-mono text-[10px]">HIGH</Badge>;
            }
            if (text.includes("Medium") || text.includes("MEDIUM")) {
              return <Badge className="mx-1 bg-yellow-600 text-white hover:bg-yellow-700 font-mono text-[10px]">MEDIUM</Badge>;
            }
            if (text.includes("Low") || text.includes("LOW")) {
              return <Badge className="mx-1 bg-blue-600 text-white hover:bg-blue-700 font-mono text-[10px]">LOW</Badge>;
            }
            return <strong className="font-bold text-foreground">{children}</strong>;
          },
          table({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) {
            return (
              <div className="overflow-x-auto my-4 border border-border rounded-md">
                <table className="w-full text-sm text-left border-collapse">
                  {children}
                </table>
              </div>
            );
          },
          th({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) {
            return <th className="bg-sidebar-accent border-b border-border p-2 font-mono text-xs uppercase text-muted-foreground">{children}</th>;
          },
          td({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) {
            return <td className="border-b border-border p-2">{children}</td>;
          }
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
