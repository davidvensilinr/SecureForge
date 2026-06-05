import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { useCreateConversation } from "@workspace/api-client-react";
import {
  TerminalSquare,
  Globe,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  ArrowRight,
  AlertTriangle,
  Info,
  AlertCircle,
  Download,
  Copy,
  ChevronDown,
  ChevronUp,
  Code,
  Check,
  Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { generateAttackScript } from "@/lib/exploitGenerator";
import { ScriptsPanel } from "@/components/ScriptsPanel";

const SEVERITY_COLORS: Record<string, string> = {
  Critical: "bg-red-500/20 text-red-400 border-red-500/30",
  High: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  Medium: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  Low: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Info: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

const SEVERITY_ICONS: Record<string, React.ReactNode> = {
  Critical: <AlertCircle className="w-4 h-4" />,
  High: <AlertTriangle className="w-4 h-4" />,
  Medium: <ShieldAlert className="w-4 h-4" />,
  Low: <Info className="w-4 h-4" />,
  Info: <Info className="w-4 h-4" />,
};

function getLogClass(log: string): string {
  if (log.includes("[FINDING]")) return "text-red-400 font-bold";
  if (log.includes("[ERROR]")) return "text-red-500 font-bold";
  if (log.includes("[SECURE]")) return "text-green-400";
  if (log.includes("[RESULT]")) return "text-pink-400";
  if (log.includes("[ATTACK]")) return "text-orange-400 font-bold";
  if (log.includes("[SCRIPT]")) return "text-purple-400";
  if (log.includes("[NETWORK]")) return "text-blue-400";
  if (log.includes("[SYSTEM]")) return "text-yellow-500";
  if (log.includes("[INFO]")) return "text-slate-300";
  return "text-slate-500";
}

export default function UrlScanner() {
  const [url, setUrl] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [results, setResults] = useState<any[] | null>(null);
  const [activeTab, setActiveTab] = useState<"terminal" | "findings" | "scripts">("terminal");

  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [, setLocation] = useLocation();
  const createMutation = useCreateConversation();

  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("python");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleDownload = (filename: string, code: string) => {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyCode = async (code: string, index: number) => {
    await navigator.clipboard.writeText(code);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isScanning) return;

    setIsScanning(true);
    setLogs([]);
    setResults(null);
    setActiveTab("terminal");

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
          // Auto-switch to Scripts tab if there are exploitable findings
          if (data.results && data.results.some((r: any) => r.payloadSent)) {
            setActiveTab("scripts");
          } else if (data.results && data.results.length > 0) {
            setActiveTab("findings");
          }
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

  const critCount = results?.filter(r => r.severity === "Critical").length || 0;
  const highCount = results?.filter(r => r.severity === "High").length || 0;
  const medCount = results?.filter(r => r.severity === "Medium").length || 0;
  const lowCount = results?.filter(r => r.severity === "Low").length || 0;

  return (
    <div className="flex flex-col h-full bg-card">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-card z-10 relative shadow-sm">
        <div className="flex items-center gap-3">
          <Globe className="text-primary w-5 h-5" />
          <h2 className="font-mono font-bold text-lg tracking-tight uppercase">Attack Engine v2.0</h2>
        </div>
        {isScanning && (
          <div className="flex items-center gap-2 text-orange-400 font-mono text-xs animate-pulse">
            <Loader2 className="w-4 h-4 animate-spin" />
            ATTACKING TARGET...
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-6 max-w-6xl mx-auto w-full gap-4 overflow-hidden">

        {/* URL Input */}
        <form onSubmit={handleScan} className="flex gap-4">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Enter target URL (e.g. https://example.com)"
            className="font-mono h-14 text-base"
            disabled={isScanning}
          />
          <Button type="submit" className="h-14 px-8 font-mono tracking-wider uppercase shrink-0" disabled={!url.trim() || isScanning}>
            {isScanning ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <ShieldAlert className="w-5 h-5 mr-2" />}
            {isScanning ? "Scanning..." : "Launch Attack"}
          </Button>
        </form>

        {/* Tabs */}
        {(logs.length > 0 || results) && (
          <div className="flex gap-1 border-b border-border">
            <button
              onClick={() => setActiveTab("terminal")}
              className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors ${activeTab === "terminal" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              Live Terminal
            </button>
            <button
              onClick={() => setActiveTab("findings")}
              className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors flex items-center gap-2 ${activeTab === "findings" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              Findings
              {results && results.length > 0 && (
                <span className="bg-destructive/20 text-destructive px-1.5 py-0.5 rounded text-[10px] font-bold">{results.length}</span>
              )}
            </button>
            {results && results.filter(r => r.payloadSent).length > 0 && (
              <button
                onClick={() => setActiveTab("scripts")}
                className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors flex items-center gap-2 ${
                  activeTab === "scripts" ? "border-orange-500 text-orange-400" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                Scripts
                <span className="bg-orange-500/20 text-orange-400 border border-orange-500/30 px-1.5 py-0.5 rounded text-[10px] font-bold">
                  {results.filter(r => r.payloadSent).length}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Terminal View */}
        {activeTab === "terminal" && (
          <div className="flex-1 min-h-0 bg-black rounded-lg border border-border p-4 font-mono text-xs flex flex-col relative shadow-inner">
            {/* Terminal Toolbar */}
            <div className="absolute top-2 right-4 z-20 flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground bg-[#0a0a0a]/80 backdrop-blur border border-border/40 hover:border-border px-2 py-1 rounded cursor-pointer hover:bg-black hover:text-foreground transition-all select-none">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="rounded border-border bg-transparent text-primary focus:ring-0 focus:ring-offset-0 w-3 h-3 cursor-pointer"
                />
                <span>Auto-scroll</span>
              </label>
            </div>
            <div className="absolute top-0 left-0 w-full h-8 bg-gradient-to-b from-black to-transparent pointer-events-none z-10" />
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2" ref={scrollRef}>
              {logs.length === 0 && !isScanning && !results ? (
                <div className="h-full flex flex-col items-center justify-center text-muted-foreground opacity-50">
                  <TerminalSquare className="w-12 h-12 mb-4" />
                  <p className="uppercase tracking-widest text-xs">Awaiting Target</p>
                  <p className="text-[10px] mt-2 opacity-60">12 attack phases • CORS • SSRF • JWT • GraphQL • SQLi • XSS</p>
                </div>
              ) : (
                <div className="space-y-0.5 leading-relaxed">
                  {logs.map((log, i) => (
                    <div key={i} className={getLogClass(log)}>
                      {log}
                    </div>
                  ))}
                  {isScanning && (
                    <span className="inline-block w-2 h-4 bg-primary animate-pulse" />
                  )}
                </div>
              )}
            </div>
            <div className="absolute bottom-0 left-0 w-full h-8 bg-gradient-to-t from-black to-transparent pointer-events-none z-10" />
          </div>
        )}

        {/* Scripts View */}
        {activeTab === "scripts" && results && (
          <div className="flex-1 min-h-0 overflow-hidden border border-border rounded-lg flex flex-col">
            <ScriptsPanel results={results} targetUrl={url} />
          </div>
        )}

        {/* Findings View */}
        {activeTab === "findings" && results && (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {results.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-green-500 font-mono">
                <ShieldCheck className="w-16 h-16 mb-4" />
                <p className="text-lg font-bold">No Vulnerabilities Detected</p>
                <p className="text-xs text-muted-foreground mt-2">All 12 attack phases completed without findings.</p>
              </div>
            ) : (
              results.map((r, i) => {
                const isExpanded = expandedIndex === i;
                const scriptInfo = r.payloadSent ? generateAttackScript(selectedLanguage, r.payloadSent, url) : null;

                return (
                  <div key={i} className={`rounded-lg border p-4 transition-all ${SEVERITY_COLORS[r.severity] || ""}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2 font-mono font-bold text-sm">
                        {SEVERITY_ICONS[r.severity]}
                        <span>{r.vulnerability}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {r.cwe && <span className="text-[10px] font-mono opacity-60">{r.cwe}</span>}
                        {r.owasp && <span className="text-[10px] font-mono opacity-60">{r.owasp}</span>}
                        <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${SEVERITY_COLORS[r.severity]}`}>{r.severity}</span>
                      </div>
                    </div>
                    <p className="text-xs mt-2 opacity-80 leading-relaxed">{r.description}</p>
                    {r.category && <p className="text-[10px] mt-2 opacity-50 font-mono">Category: {r.category}</p>}

                    {/* Exploit & Script Drawer Toggle */}
                    {r.payloadSent && (
                      <div className="mt-4 pt-3 border-t border-border/30 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <button
                            onClick={() => setExpandedIndex(isExpanded ? null : i)}
                            className="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground hover:text-foreground transition-colors uppercase tracking-wider"
                          >
                            <Code className="w-3.5 h-3.5" />
                            <span>{isExpanded ? "Hide Exploit Script" : "Show Exploit Script"}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>

                          {isExpanded && (
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[9px] text-muted-foreground uppercase">Lang:</span>
                              <select
                                value={selectedLanguage}
                                onChange={(e) => setSelectedLanguage(e.target.value)}
                                className="bg-[#0c0c0c] border border-border/60 hover:border-border rounded px-1.5 py-0.5 text-[10px] font-mono text-foreground outline-none cursor-pointer"
                              >
                                <option value="shell">Bash (curl)</option>
                                <option value="python">Python</option>
                                <option value="javascript">JavaScript</option>
                                <option value="typescript">TypeScript</option>
                                <option value="go">Go</option>
                                <option value="rust">Rust</option>
                                <option value="java">Java</option>
                                <option value="php">PHP</option>
                                <option value="ruby">Ruby</option>
                                <option value="c">C</option>
                                <option value="cpp">C++</option>
                                <option value="csharp">C#</option>
                              </select>
                            </div>
                          )}
                        </div>

                        {isExpanded && scriptInfo && (
                          <div className="mt-2 space-y-3 animate-in fade-in duration-200">
                            {/* Script Code Box */}
                            <div className="bg-[#070707] border border-border/40 rounded-lg overflow-hidden font-mono text-[11px]">
                              <div className="flex items-center justify-between px-3 py-1.5 bg-[#0e0e0e] border-b border-border/40">
                                <span className="text-[10px] text-muted-foreground/60">{scriptInfo.filename}</span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    onClick={() => handleCopyCode(scriptInfo.code, i)}
                                    className="p-1 text-muted-foreground/60 hover:text-foreground rounded hover:bg-sidebar-accent transition-colors"
                                    title="Copy Code"
                                  >
                                    {copiedIndex === i ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    onClick={() => handleDownload(scriptInfo.filename, scriptInfo.code)}
                                    className="p-1 text-muted-foreground/60 hover:text-foreground rounded hover:bg-sidebar-accent transition-colors"
                                    title="Download Script File"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <pre className="p-3 overflow-x-auto text-muted-foreground leading-relaxed custom-scrollbar whitespace-pre-wrap max-h-60">
                                {scriptInfo.code}
                              </pre>
                            </div>

                            {/* Fuzzing/Execution Result Box */}
                            {r.extractedData && (
                              <div className="bg-[#050505] border border-red-500/10 rounded-lg overflow-hidden font-mono text-[11px]">
                                <div className="px-3 py-1.5 bg-[#0a0a0a] border-b border-red-500/10 text-[10px] text-red-400/70 font-bold uppercase tracking-wider">
                                  Attack execution result / extracted response
                                </div>
                                <pre className="p-3 overflow-x-auto text-red-300/80 leading-relaxed custom-scrollbar whitespace-pre-wrap max-h-48">
                                  {r.extractedData}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Results Banner */}
        {results && (
          <div className="bg-sidebar border border-border rounded-lg p-5 flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="font-mono font-bold text-base mb-1 flex items-center gap-2">
                {results.length > 0 ? (
                  <><ShieldAlert className="text-destructive w-5 h-5" /> {results.length} Findings</>
                ) : (
                  <><ShieldCheck className="text-green-500 w-5 h-5" /> Target appears secure.</>
                )}
              </h3>
              {results.length > 0 && (
                <div className="flex gap-3 text-[10px] font-mono text-muted-foreground mt-1">
                  {critCount > 0 && <span className="text-red-400">🔴 {critCount} Critical</span>}
                  {highCount > 0 && <span className="text-orange-400">🟠 {highCount} High</span>}
                  {medCount > 0 && <span className="text-yellow-400">🟡 {medCount} Medium</span>}
                  {lowCount > 0 && <span className="text-blue-400">🔵 {lowCount} Low</span>}
                </div>
              )}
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
