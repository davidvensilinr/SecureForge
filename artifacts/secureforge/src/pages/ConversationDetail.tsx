import { useState, useRef, useEffect } from "react";
import { useParams } from "wouter";
import { useGetConversation, getGetConversationQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Loader2, User, TerminalSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Markdown } from "@/components/Markdown";
import { SecurityScoreDisplay } from "@/components/SecurityScoreDisplay";

export default function ConversationDetail() {
  const { id } = useParams<{ id: string }>();
  const convId = parseInt(id || "0", 10);
  const queryClient = useQueryClient();
  
  const { data: conversation, isLoading } = useGetConversation(convId, {
    query: { enabled: !!convId, queryKey: getGetConversationQueryKey(convId) }
  });

  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamingContent]);

  useEffect(() => {
    if (conversation && !isLoading) {
      const autoSendPayload = sessionStorage.getItem(`autoSend_${convId}`);
      if (autoSendPayload && !isStreaming && conversation.messages.length === 0) {
        sessionStorage.removeItem(`autoSend_${convId}`);
        setInput(autoSendPayload);
        // We use a small timeout to ensure state has updated before submission
        setTimeout(() => {
          document.getElementById('send-form-btn')?.click();
        }, 100);
      }
    }
  }, [conversation, isLoading, convId, isStreaming]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    const messageContent = input;
    setInput("");
    setIsStreaming(true);
    setStreamingContent("");

    try {
      const response = await fetch(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: messageContent }),
      });
      
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) {
                setStreamingContent(prev => prev + data.content);
              }
              if (data.done) {
                queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(convId) });
              }
            } catch (e) {
              console.error("Failed to parse SSE data", e);
            }
          }
        }
      }
    } catch (error) {
      console.error("Failed to send message:", error);
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
    }
  };

  if (isLoading || !conversation) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-card">
      <div className="px-6 py-4 border-b border-border flex items-center justify-between shadow-sm z-10 relative bg-card">
        <div className="flex items-center gap-3">
          <TerminalSquare className="text-primary w-5 h-5" />
          <h2 className="font-mono font-bold text-lg">{conversation.title}</h2>
          <Badge variant="outline" className="font-mono text-[10px] uppercase tracking-wider">{conversation.mode}</Badge>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6" ref={scrollRef}>
        <div className="max-w-4xl mx-auto space-y-6">
          
          {conversation.mode === "security-score" && (
            <SecurityScoreDisplay conversationId={convId} />
          )}

          {conversation.messages.length === 0 && !isStreaming && conversation.mode !== "security-score" ? (
            <div className="text-center text-muted-foreground font-mono text-sm py-12 border border-dashed border-border rounded-lg bg-sidebar/50">
              <TerminalSquare className="w-8 h-8 mx-auto mb-4 opacity-50" />
              <p>SESSION READY. WAITING FOR INPUT.</p>
              <p className="text-xs mt-2 opacity-50">All communications are encrypted and isolated.</p>
            </div>
          ) : (
            conversation.messages.map((msg) => (
              <MessageBubble key={msg.id} role={msg.role} content={msg.content} />
            ))
          )}
          
          {isStreaming && (
            <MessageBubble role="assistant" content={streamingContent} isStreaming />
          )}
        </div>
      </div>

      <div className="p-4 border-t border-border bg-card">
        <div className="max-w-4xl mx-auto">
          <form onSubmit={handleSend} className="flex gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Enter command or paste code snippet..."
              className="font-mono bg-background border-border h-12"
              disabled={isStreaming}
            />
            <Button id="send-form-btn" type="submit" disabled={!input.trim() || isStreaming} className="w-12 h-12 px-0 shrink-0">
              {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </form>
          <div className="text-center mt-2">
            <span className="text-[10px] font-mono text-muted-foreground tracking-widest uppercase">SECUREFORGE AI MAY MAKE MISTAKES. VERIFY SECURITY FINDINGS.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ role, content, isStreaming }: { role: 'user' | 'assistant', content: string, isStreaming?: boolean }) {
  const isUser = role === 'user';
  
  return (
    <div className={`flex gap-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-8 h-8 rounded-sm shrink-0 bg-primary flex items-center justify-center text-primary-foreground">
          <TerminalSquare className="w-4 h-4" />
        </div>
      )}
      <div className={`max-w-[85%] rounded-md p-4 font-mono text-sm overflow-hidden ${
        isUser 
          ? 'bg-secondary text-secondary-foreground border border-secondary-border' 
          : 'bg-sidebar/30 border border-border text-foreground'
      }`}>
        {isUser ? (
          <div className="whitespace-pre-wrap">{content}</div>
        ) : (
          <div>
            <Markdown content={content} />
            {isStreaming && <span className="inline-block w-2 h-4 mt-1 bg-primary animate-pulse align-middle" />}
          </div>
        )}
      </div>
      {isUser && (
        <div className="w-8 h-8 rounded-sm shrink-0 bg-secondary flex items-center justify-center border border-secondary-border">
          <User className="w-4 h-4 text-secondary-foreground" />
        </div>
      )}
    </div>
  );
}
