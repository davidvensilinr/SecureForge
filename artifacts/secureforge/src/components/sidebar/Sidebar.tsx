import { useListConversations, useGetConversationStats, getListConversationsQueryKey, getGetConversationStatsQueryKey } from "@workspace/api-client-react";
import { Link, useLocation } from "wouter";
import { Plus, TerminalSquare, ShieldAlert, BarChart3, Globe, MessageSquare, Trash2, Loader2, Code2, GitBranch } from "lucide-react";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { useDeleteConversation } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";

const MODE_ICONS: Record<string, React.ReactNode> = {
  "static-analysis": <TerminalSquare className="w-4 h-4" />,
  "attack-results": <ShieldAlert className="w-4 h-4" />,
  "security-score": <BarChart3 className="w-4 h-4" />,
  "url-scan": <Globe className="w-4 h-4" />,
  "general": <MessageSquare className="w-4 h-4" />,
};

export default function Sidebar() {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: conversations, isLoading } = useListConversations();
  const { data: stats } = useGetConversationStats();
  const deleteMutation = useDeleteConversation();

  const handleDelete = (id: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirm("Delete this conversation?")) {
      deleteMutation.mutate({ id }, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetConversationStatsQueryKey() });
          if (location === `/conversations/${id}`) {
            setLocation("/conversations");
          }
        }
      });
    }
  };

  return (
    <div className="w-64 h-full flex flex-col bg-sidebar text-sidebar-foreground flex-shrink-0">
      <div className="p-4 border-b border-sidebar-border">
        <h1 className="text-lg font-mono font-bold tracking-tight mb-4 text-primary">SECUREFORGE</h1>
        <div className="flex flex-col gap-1.5">
          <Button
            variant={location === "/editor" ? "default" : "outline"}
            className="w-full justify-start font-mono text-xs"
            onClick={() => setLocation("/editor")}
            data-testid="nav-code-editor"
          >
            <Code2 className="mr-2 h-4 w-4" />
            CODE EDITOR
          </Button>
          <Button
            variant={location === "/scanner" ? "default" : "outline"}
            className="w-full justify-start font-mono text-xs"
            onClick={() => setLocation("/scanner")}
            data-testid="nav-url-scanner"
          >
            <Globe className="mr-2 h-4 w-4" />
            URL SCANNER
          </Button>
          <Button
            variant={location === "/repo-scanner" ? "default" : "outline"}
            className="w-full justify-start font-mono text-xs"
            onClick={() => setLocation("/repo-scanner")}
            data-testid="nav-repo-scanner"
          >
            <GitBranch className="mr-2 h-4 w-4" />
            REPO SCANNER
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start font-mono text-xs text-muted-foreground hover:text-foreground border border-dashed border-sidebar-border mt-1.5"
            onClick={() => setLocation("/conversations")}
            data-testid="nav-new-session"
          >
            <Plus className="mr-2 h-4 w-4" />
            NEW SESSION
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {isLoading ? (
            <div className="flex justify-center p-4">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : conversations?.map((conv) => {
            const isActive = location === `/conversations/${conv.id}`;
            return (
              <Link key={conv.id} href={`/conversations/${conv.id}`}>
                <div 
                  className={`group flex items-center justify-between px-3 py-2 text-sm rounded-sm cursor-pointer transition-colors ${
                    isActive 
                      ? "bg-sidebar-accent text-sidebar-accent-foreground" 
                      : "hover:bg-sidebar-accent/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {MODE_ICONS[conv.mode]}
                    <span className="truncate font-mono text-xs">{conv.title}</span>
                  </div>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive shrink-0"
                    onClick={(e) => handleDelete(conv.id, e)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </Link>
            );
          })}
        </div>
      </ScrollArea>

      {stats && (
        <div className="p-4 border-t border-sidebar-border text-xs font-mono text-muted-foreground">
          <div className="flex justify-between mb-1">
            <span>SESSIONS</span>
            <span>{stats.totalConversations}</span>
          </div>
          <div className="flex justify-between">
            <span>MSGS</span>
            <span>{stats.totalMessages}</span>
          </div>
        </div>
      )}
    </div>
  );
}
