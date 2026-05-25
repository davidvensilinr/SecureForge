import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { useCreateConversation } from "@workspace/api-client-react";
import { TerminalSquare, Globe, ShieldAlert, ShieldCheck, Loader2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function UrlScanner() {
  const [url, setUrl] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [results, setResults] = useState<any[] | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const [, setLocation] = useLocation();
  const createMutation = useCreateConversation();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isScanning) return;
    
    setIsScanning(true);
    setLogs([]);
    setResults(null);

    const eventSource = new EventSource(`/api/scan?url=${encodeURIComponent(url)}`);

    eventSource.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === "log") {
          setLogs(prev => [...prev, data.content]);
        } else if (data.type === "done") {
          setResults(data.results);
          setIsScanning(false);
          eventSource.close();
        } else if (data.type === "error") {
          setLogs(prev => [...prev, `[SYSTEM ERROR] ${data.error}`]);
          setIsScanning(false);
          eventSource.close();
        }
      } catch (err) {
        console.error("Error parsing SSE data", err);
      }
    };

    eventSource.onerror = (err) => {
      console.error("SSE Error", err);
      setIsScanning(false);
      eventSource.close();
    };
  };

  const handleAnalyze = () => {
    if (!results) return;

    createMutation.mutate({
      data: { title: `Scan: ${new URL(url).hostname}`, mode: "url-scan" }
    }, {
      onSuccess: (data) => {
        const report = `I have run a transparent black-box scan against ${url}. Here are the findings:\n\n\`\`\`json\n${JSON.stringify(results, null, 2)}\n\`\`\`\n\nPlease analyze these findings, explain the risks, and provide actionable remediation steps.`;
        sessionStorage.setItem(`autoSend_${data.id}`, report);
        setLocation(`/conversations/${data.id}`);
      }
    });
  };

  return (
    <div className="flex flex-col h-full bg-card">
      <div className="px-6 py-4 border-b border-border flex items-center gap-3 bg-card z-10 relative shadow-sm">
        <Globe className="text-primary w-5 h-5" />
        <h2 className="font-mono font-bold text-lg tracking-tight uppercase">Transparent URL Scanner</h2>
      </div>

      <div className="flex-1 flex flex-col p-6 max-w-5xl mx-auto w-full gap-6">
        
        <form onSubmit={handleScan} className="flex gap-4">
          <Input 
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Enter target URL (e.g. http://localhost:5174/)"
            className="font-mono h-14 text-base"
            disabled={isScanning}
          />
          <Button type="submit" className="h-14 px-8 font-mono tracking-wider uppercase" disabled={!url.trim() || isScanning}>
            {isScanning ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <ShieldAlert className="w-5 h-5 mr-2" />}
            {isScanning ? "Attacking..." : "Launch Attack"}
          </Button>
        </form>

        <div className="flex-1 bg-black rounded-lg border border-border p-4 font-mono text-sm overflow-hidden flex flex-col relative shadow-inner">
          <div className="absolute top-0 left-0 w-full h-8 bg-gradient-to-b from-black to-transparent pointer-events-none" />
          <div className="flex-1 overflow-y-auto custom-scrollbar pr-2" ref={scrollRef}>
            {logs.length === 0 && !isScanning && !results ? (
              <div className="h-full flex flex-col items-center justify-center text-muted-foreground opacity-50">
                <TerminalSquare className="w-12 h-12 mb-4" />
                <p className="uppercase tracking-widest text-xs">Awaiting Target Selection</p>
              </div>
            ) : (
              <div className="space-y-1">
                {logs.map((log, i) => (
                  <div key={i} className={`
                    ${log.includes("[ERROR]") || log.includes("[FINDING]") ? "text-destructive font-bold" : ""}
                    ${log.includes("[SECURE]") ? "text-green-500" : ""}
                    ${log.includes("[NETWORK]") ? "text-blue-400" : ""}
                    ${log.includes("[SYSTEM]") ? "text-yellow-500" : ""}
                    ${log.includes("[SCRIPT]") ? "text-purple-400" : ""}
                    ${log.includes("[ATTACK]") ? "text-orange-500 font-bold" : ""}
                    ${log.includes("[RESULT]") ? "text-pink-500" : ""}
                    ${log.includes("[INFO]") ? "text-white" : ""}
                  `}>
                    {log}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="absolute bottom-0 left-0 w-full h-8 bg-gradient-to-t from-black to-transparent pointer-events-none" />
        </div>

        {results && (
          <div className="bg-sidebar border border-border rounded-lg p-6 flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="font-mono font-bold text-lg mb-1 flex items-center gap-2">
                {results.length > 0 ? (
                  <><ShieldAlert className="text-destructive w-5 h-5" /> Scan Completed: {results.length} Vulnerabilities Found</>
                ) : (
                  <><ShieldCheck className="text-green-500 w-5 h-5" /> Scan Completed: Target appears secure.</>
                )}
              </h3>
              <p className="text-muted-foreground font-mono text-xs">Ready for AI analysis and remediation planning.</p>
            </div>
            
            <Button size="lg" onClick={handleAnalyze} disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : "Analyze with AI"}
              {!createMutation.isPending && <ArrowRight className="w-4 h-4 ml-2" />}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
