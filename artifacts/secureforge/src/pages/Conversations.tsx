import { useCreateConversation, getListConversationsQueryKey, getGetConversationStatsQueryKey } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { TerminalSquare, ShieldAlert, BarChart3, Globe, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MODES = [
  { id: "static-analysis", label: "Static Analysis", icon: <TerminalSquare className="w-5 h-5 mb-2" />, desc: "Code vulnerability scanner" },
  { id: "attack-results", label: "Attack Results", icon: <ShieldAlert className="w-5 h-5 mb-2" />, desc: "Explain runtime findings" },
  { id: "security-score", label: "Security Score", icon: <BarChart3 className="w-5 h-5 mb-2" />, desc: "Score application risk" },
  { id: "url-scan", label: "URL Scan", icon: <Globe className="w-5 h-5 mb-2" />, desc: "Black-box scan results" },
  { id: "general", label: "General", icon: <MessageSquare className="w-5 h-5 mb-2" />, desc: "Security questions" },
] as const;

export default function Conversations() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const createMutation = useCreateConversation();
  
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<typeof MODES[number]["id"]>("general");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    createMutation.mutate({
      data: { title, mode }
    }, {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetConversationStatsQueryKey() });
        setLocation(`/conversations/${data.id}`);
      }
    });
  };

  return (
    <div className="flex-1 h-full flex items-center justify-center p-8 bg-card">
      <div className="max-w-2xl w-full">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-mono font-bold tracking-tight text-foreground mb-2">SECUREFORGE AI</h1>
          <p className="text-muted-foreground font-mono text-sm">Security Engineering Assistant v1.0.0</p>
        </div>

        <form onSubmit={handleCreate} className="space-y-8">
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-2 uppercase tracking-widest">Session Title</label>
            <Input 
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Auth Service Review"
              className="font-mono text-sm bg-background border-border h-12"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-2 uppercase tracking-widest">Analysis Mode</label>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`p-4 rounded border text-left flex flex-col items-start transition-all ${
                    mode === m.id 
                      ? "border-primary bg-primary/5 text-primary" 
                      : "border-border bg-card text-muted-foreground hover:border-muted-foreground"
                  }`}
                >
                  {m.icon}
                  <span className="font-mono font-bold text-sm">{m.label}</span>
                  <span className="text-xs mt-1 opacity-70">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <Button 
            type="submit" 
            className="w-full h-12 font-mono font-bold tracking-widest"
            disabled={!title.trim() || createMutation.isPending}
          >
            {createMutation.isPending ? "INITIALIZING..." : "INITIALIZE SESSION"}
          </Button>
        </form>
      </div>
    </div>
  );
}
