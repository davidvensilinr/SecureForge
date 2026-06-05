import { useState, useRef, useEffect, useMemo } from "react";
import { useLocation } from "wouter";
import { useCreateConversation } from "@workspace/api-client-react";
import { useFileSystem, type VirtualFile } from "@/hooks/useFileSystem";
import {
  TerminalSquare,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  ArrowRight,
  AlertTriangle,
  Info,
  AlertCircle,
  Code2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Search,
  FileCode,
  CheckSquare,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Markdown } from "@/components/Markdown";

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

interface ScanFinding {
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  vulnerability: string;
  owasp: string;
  cwe: string;
  location: string;
  description: string;
  fix: string;
}

interface LocalSecurityScoreDisplayProps {
  score: {
    overall: number;
    auth: number;
    inputValidation: number;
    configuration: number;
    dependencies: number;
    topFixes: string[];
  };
}

function LocalSecurityScoreDisplay({ score }: LocalSecurityScoreDisplayProps) {
  const getScoreColor = (value: number) => {
    if (value >= 80) return "text-green-500";
    if (value >= 60) return "text-yellow-500";
    return "text-destructive";
  };

  const getProgressColor = (value: number) => {
    if (value >= 80) return "bg-green-500";
    if (value >= 60) return "bg-yellow-500";
    return "bg-destructive";
  };

  return (
    <div className="bg-card border border-border rounded-lg p-6 mb-6">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h3 className="font-mono text-sm text-muted-foreground uppercase tracking-widest mb-1">Overall Security Score</h3>
          <div className="flex items-center gap-3">
            <span className={`text-4xl font-mono font-bold ${getScoreColor(score.overall)}`}>{score.overall}</span>
            <span className="text-xl text-muted-foreground font-mono">/ 100</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <ScoreBar label="Authentication" value={score.auth} color={getProgressColor(score.auth)} />
        <ScoreBar label="Input Validation" value={score.inputValidation} color={getProgressColor(score.inputValidation)} />
        <ScoreBar label="Configuration" value={score.configuration} color={getProgressColor(score.configuration)} />
        <ScoreBar label="Dependencies" value={score.dependencies} color={getProgressColor(score.dependencies)} />
      </div>
    </div>
  );
}

function ScoreBar({ label, value, color }: { label: string, value: number, color: string }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-mono mb-2">
        <span className="text-foreground">{label}</span>
        <span className={color.replace('bg-', 'text-')}>{value}%</span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

interface FlatFile {
  id: string;
  path: string;
  name: string;
  content?: string;
}

// Helper to flatten nested VirtualFile structure into file list
function flattenFiles(tree: VirtualFile[], currentPath = ""): FlatFile[] {
  let list: FlatFile[] = [];
  for (const node of tree) {
    const nodePath = currentPath ? `${currentPath}/${node.name}` : node.name;
    if (node.type === "file") {
      list.push({ id: node.id, path: nodePath, name: node.name, content: node.content });
    } else if (node.children) {
      list.push(...flattenFiles(node.children, nodePath));
    }
  }
  return list;
}

export default function RepoScanner() {
  const [repoUrl, setRepoUrl] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [clonedFiles, setClonedFiles] = useState<VirtualFile[] | null>(null);
  
  // File selection states
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");

  const [aiReport, setAiReport] = useState<string>("");
  const [findings, setFindings] = useState<ScanFinding[]>([]);
  const [scoreData, setScoreData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"terminal" | "select-files" | "report" | "findings">("terminal");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [, setLocation] = useLocation();
  const createMutation = useCreateConversation();
  const { loadProjectFiles } = useFileSystem();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const addLog = (msg: string) => {
    setLogs(prev => [...prev, msg]);
  };

  // Memoize flat files from cloned tree
  const flatFiles = useMemo(() => {
    if (!clonedFiles) return [];
    return flattenFiles(clonedFiles);
  }, [clonedFiles]);

  // Filter flat files by search query
  const filteredFiles = useMemo(() => {
    if (!searchQuery.trim()) return flatFiles;
    const q = searchQuery.toLowerCase();
    return flatFiles.filter(f => f.path.toLowerCase().includes(q));
  }, [flatFiles, searchQuery]);

  const handleToggleFile = (id: string) => {
    setSelectedFileIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedFileIds(new Set(flatFiles.map(f => f.id)));
  };

  const handleDeselectAll = () => {
    setSelectedFileIds(new Set());
  };

  // Step 1: Clone repository
  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim() || isScanning) return;

    setIsScanning(true);
    setLogs([]);
    setClonedFiles(null);
    setAiReport("");
    setFindings([]);
    setScoreData(null);
    setSelectedFileIds(new Set());
    setActiveTab("terminal");

    addLog("[SYSTEM] Initializing SecureForge Repository Vulnerability Scanner...");
    addLog(`[SYSTEM] Target: ${repoUrl}`);

    try {
      addLog("[NETWORK] POST /api/repo/clone - Initiating git clone (depth=1)...");
      const res = await fetch("/api/repo/clone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: "Cloning aborted or server timeout." }));
        throw new Error(body.error || "Git cloning failed.");
      }

      const data = await res.json();
      setClonedFiles(data.files);
      addLog(`[SUCCESS] Git clone completed! Repository: ${data.repoName}`);
      addLog("[INFO] Completed recursive directory traversal.");
      
      const parsedFlat = flattenFiles(data.files);
      addLog(`[INFO] Found ${parsedFlat.length} source code files.`);
      
      // Auto select all file IDs on start
      setSelectedFileIds(new Set(parsedFlat.map(f => f.id)));
      
      // Move user to file selection screen
      setActiveTab("select-files");

    } catch (error: any) {
      addLog(`[ERROR] Scan terminated: ${error.message}`);
    } finally {
      setIsScanning(false);
    }
  };

  // Step 2: Trigger AI Audit on Selected Files
  const handleRunAudit = async () => {
    if (selectedFileIds.size === 0 || isAuditing) return;

    setIsAuditing(true);
    setAiReport("");
    setFindings([]);
    setScoreData(null);
    setActiveTab("report");

    addLog("[SYSTEM] Launching Static Analysis AI Security Engine on selected files...");

    // Build targeted codebase combined text
    const selectedFiles = flatFiles.filter(f => selectedFileIds.has(f.id));
    const combinedParts = selectedFiles.map(f => `// ── ${f.path} ──\n${f.content || ""}`);
    const combinedCode = combinedParts.join("\n\n");

    addLog(`[INFO] Auditing ${selectedFiles.length} files. Combined size: ${(combinedCode.length / 1024).toFixed(1)} KB.`);

    try {
      const convTitle = `Repo Scan (${selectedFiles.length} files)`;
      const conv = await new Promise<{ id: number }>((resolve, reject) => {
        createMutation.mutate(
          { data: { title: convTitle, mode: "static-analysis" } },
          {
            onSuccess: (d) => resolve(d as { id: number }),
            onError: reject,
          }
        );
      });

      addLog(`[SYSTEM] Created security analysis session #${conv.id}`);
      addLog("[AI] Scanning source files for injection, authorization bypasses, hardcoded secrets, and dependency flaws...");

      const messageContent = `Analyze the following git repository source code for security vulnerabilities. Be extremely thorough. Provide findings mapping to CWE and OWASP IDs:\n\n${combinedCode}`;
      
      const response = await fetch(`/api/conversations/${conv.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: messageContent }),
      });

      if (!response.ok) {
        throw new Error("AI analysis stream failed to start.");
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const parsed = JSON.parse(line.slice(6));
              if (parsed.content) {
                accumulated += parsed.content;
                setAiReport(accumulated);
              }
            } catch {
              // ignore
            }
          }
        }
      }

      addLog("[SUCCESS] AI Static Analysis audit finished.");
      setActiveTab("findings");

      // Parse structured findings from the AI report
      parseFindingsAndScore(accumulated);

    } catch (error: any) {
      addLog(`[ERROR] Audit terminated: ${error.message}`);
      setActiveTab("terminal");
    } finally {
      setIsAuditing(false);
    }
  };

  const parseFindingsAndScore = (reportText: string) => {
    const parsedFindings: ScanFinding[] = [];
    const sections = reportText.split(/###\s+/);
    sections.shift(); // skip preface

    sections.forEach(sec => {
      const lines = sec.split("\n");
      const titleLine = lines[0];
      
      let severity: ScanFinding["severity"] = "Info";
      if (titleLine.toLowerCase().includes("critical")) severity = "Critical";
      else if (titleLine.toLowerCase().includes("high")) severity = "High";
      else if (titleLine.toLowerCase().includes("medium")) severity = "Medium";
      else if (titleLine.toLowerCase().includes("low")) severity = "Low";

      const name = titleLine.replace(/(critical|high|medium|low|info)/gi, "").replace(/[^\w\s\-\(\)\:]/g, "").trim();

      let cwe = "CWE-Unknown";
      let owasp = "OWASP-Unknown";
      let location = "Unknown";
      let description = "";
      let fix = "";

      sec.split("\n").forEach(line => {
        if (line.toLowerCase().includes("cwe")) {
          const match = line.match(/cwe-\d+/i);
          if (match) cwe = match[0].toUpperCase();
        }
        if (line.toLowerCase().includes("owasp")) {
          const match = line.match(/a\d+:\d+\s*\w*/i);
          if (match) owasp = match[0].toUpperCase();
        }
        if (line.toLowerCase().includes("location")) {
          location = line.replace(/location:/i, "").replace(/[**`]/g, "").trim();
        }
        if (line.toLowerCase().includes("what it is") || line.toLowerCase().includes("description")) {
          description = line.replace(/(what it is:|description:)/i, "").trim();
        }
      });

      const fixMatch = sec.match(/```(?:typescript|javascript|python|go|rust|java|php|c|cpp|csharp|shell|sql)?\n([\s\S]*?)```/);
      if (fixMatch) {
        fix = fixMatch[1].trim();
      }

      if (name && description) {
        parsedFindings.push({
          severity,
          vulnerability: name,
          owasp,
          cwe,
          location: location || "Multiple files",
          description,
          fix
        });
      }
    });

    setFindings(parsedFindings);

    let overall = 100;
    let auth = 25;
    let inputValidation = 25;
    let configuration = 25;
    let dependencies = 25;

    parsedFindings.forEach(f => {
      let penalty = 2;
      if (f.severity === "Critical") penalty = 15;
      else if (f.severity === "High") penalty = 10;
      else if (f.severity === "Medium") penalty = 5;

      overall = Math.max(12, overall - penalty);
      if (f.cwe.includes("89") || f.cwe.includes("79") || f.cwe.includes("20")) inputValidation = Math.max(3, inputValidation - penalty);
      if (f.cwe.includes("287") || f.cwe.includes("306")) auth = Math.max(3, auth - penalty);
      if (f.cwe.includes("16") || f.cwe.includes("200")) configuration = Math.max(3, configuration - penalty);
      if (f.cwe.includes("1104") || f.cwe.includes("937")) dependencies = Math.max(3, dependencies - penalty);
    });

    setScoreData({
      overall,
      auth,
      inputValidation,
      configuration,
      dependencies,
      topFixes: parsedFindings.slice(0, 3).map(f => f.vulnerability)
    });
  };

  const handleExploreInIDE = () => {
    if (!clonedFiles) return;
    loadProjectFiles(clonedFiles);
    setLocation("/editor");
  };

  const critCount = findings.filter(r => r.severity === "Critical").length;
  const highCount = findings.filter(r => r.severity === "High").length;
  const medCount = findings.filter(r => r.severity === "Medium").length;
  const lowCount = findings.filter(r => r.severity === "Low").length;

  return (
    <div className="flex flex-col h-full bg-card">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-card z-10 relative shadow-sm">
        <div className="flex items-center gap-3">
          <GitBranch className="text-primary w-5 h-5" />
          <h2 className="font-mono font-bold text-lg tracking-tight uppercase">Git Repo Vulnerability Scanner</h2>
        </div>
        {(isScanning || isAuditing) && (
          <div className="flex items-center gap-2 text-primary font-mono text-xs animate-pulse">
            <Loader2 className="w-4 h-4 animate-spin" />
            {isScanning ? "CLONING REPOSITORY..." : "AUDITING TARGET FILES..."}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-6 max-w-6xl mx-auto w-full gap-4 overflow-hidden">
        {/* Repo Input */}
        <form onSubmit={handleScan} className="flex gap-4">
          <Input
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            placeholder="Enter public Git repository URL (e.g. https://github.com/expressjs/express)"
            className="font-mono h-14 text-base"
            disabled={isScanning || isAuditing}
          />
          <Button type="submit" className="h-14 px-8 font-mono tracking-wider uppercase shrink-0" disabled={!repoUrl.trim() || isScanning || isAuditing}>
            {isScanning ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <GitBranch className="w-5 h-5 mr-2" />}
            {isScanning ? "Scanning..." : "Scan Repository"}
          </Button>
        </form>

        {/* Tabs */}
        {(logs.length > 0 || clonedFiles) && (
          <div className="flex gap-1 border-b border-border">
            <button
              onClick={() => setActiveTab("terminal")}
              className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors ${activeTab === "terminal" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              Scanner Terminal
            </button>
            {clonedFiles && (
              <button
                onClick={() => setActiveTab("select-files")}
                className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors ${activeTab === "select-files" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                Select Files ({selectedFileIds.size})
              </button>
            )}
            {aiReport && (
              <button
                onClick={() => setActiveTab("report")}
                className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors ${activeTab === "report" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                AI Security Report
              </button>
            )}
            {findings.length > 0 && (
              <button
                onClick={() => setActiveTab("findings")}
                className={`px-4 py-2 font-mono text-xs uppercase tracking-wider border-b-2 transition-colors flex items-center gap-2 ${activeTab === "findings" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                Vulnerabilities
                <span className="bg-destructive/20 text-destructive px-1.5 py-0.5 rounded text-[10px] font-bold">{findings.length}</span>
              </button>
            )}
          </div>
        )}

        {/* Terminal View */}
        {activeTab === "terminal" && (
          <div className="flex-1 min-h-0 bg-black rounded-lg border border-border p-4 font-mono text-xs flex flex-col relative shadow-inner">
            <div className="absolute top-0 left-0 w-full h-8 bg-gradient-to-b from-black to-transparent pointer-events-none z-10" />
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2" ref={scrollRef}>
              {logs.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-muted-foreground opacity-50">
                  <TerminalSquare className="w-12 h-12 mb-4" />
                  <p className="uppercase tracking-widest text-xs">Awaiting Repository Link</p>
                  <p className="text-[10px] mt-2 opacity-60">Input any public Git URL to pull the codebase and run a full security audit.</p>
                </div>
              ) : (
                <div className="space-y-0.5 leading-relaxed">
                  {logs.map((log, i) => {
                    let color = "text-slate-400";
                    if (log.startsWith("[SUCCESS]")) color = "text-green-400 font-bold";
                    if (log.startsWith("[ERROR]")) color = "text-red-500 font-bold";
                    if (log.startsWith("[SYSTEM]")) color = "text-yellow-500";
                    if (log.startsWith("[AI]")) color = "text-purple-400";
                    if (log.startsWith("[INFO]")) color = "text-slate-300";
                    return (
                      <div key={i} className={color}>
                        {log}
                      </div>
                    );
                  })}
                  {(isScanning || isAuditing) && (
                    <span className="inline-block w-2 h-4 bg-primary animate-pulse" />
                  )}
                </div>
              )}
            </div>
            <div className="absolute bottom-0 left-0 w-full h-8 bg-gradient-to-t from-black to-transparent pointer-events-none z-10" />
          </div>
        )}

        {/* Select Files View */}
        {activeTab === "select-files" && flatFiles.length > 0 && (
          <div className="flex-1 min-h-0 flex flex-col gap-4">
            <div className="flex items-center gap-4 shrink-0">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter repository files by path..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 font-mono text-xs h-9"
                  disabled={isAuditing}
                />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleSelectAll} disabled={isAuditing} className="font-mono text-[10px] h-9">
                  Check All
                </Button>
                <Button variant="outline" size="sm" onClick={handleDeselectAll} disabled={isAuditing} className="font-mono text-[10px] h-9">
                  Clear All
                </Button>
              </div>
            </div>

            {/* Scrollable File Selector Box */}
            <div className="flex-1 min-h-0 border border-border rounded-lg overflow-y-auto bg-black/40 p-2 space-y-0.5 custom-scrollbar">
              {filteredFiles.length === 0 ? (
                <div className="p-8 text-center text-xs font-mono text-muted-foreground">
                  No files match your query.
                </div>
              ) : (
                filteredFiles.map(file => {
                  const isChecked = selectedFileIds.has(file.id);
                  return (
                    <label
                      key={file.id}
                      className={`flex items-center gap-3 px-3 py-2 rounded-sm cursor-pointer select-none transition-colors ${
                        isChecked ? "bg-sidebar/30 hover:bg-sidebar/45" : "hover:bg-sidebar/20"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleFile(file.id)}
                        disabled={isAuditing}
                        className="rounded border-border bg-transparent text-primary focus:ring-0 focus:ring-offset-0 w-3.5 h-3.5 cursor-pointer disabled:opacity-50"
                      />
                      <FileCode className="w-3.5 h-3.5 text-primary shrink-0 opacity-80" />
                      <span className="font-mono text-xs text-slate-300 truncate">{file.path}</span>
                    </label>
                  );
                })
              )}
            </div>

            <Button
              onClick={handleRunAudit}
              disabled={selectedFileIds.size === 0 || isAuditing}
              className="w-full font-mono uppercase tracking-wider h-12 text-sm"
            >
              {isAuditing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ShieldAlert className="w-4 h-4 mr-2" />}
              {isAuditing ? "Auditing Selected Files..." : `Audit ${selectedFileIds.size} Selected Files`}
            </Button>
          </div>
        )}

        {/* AI Report View */}
        {activeTab === "report" && aiReport && (
          <div className="flex-1 min-h-0 overflow-y-auto bg-[#07070a] border border-border rounded-lg p-6">
            <div className="prose prose-invert max-w-none">
              <Markdown content={aiReport} />
            </div>
          </div>
        )}

        {/* Vulnerabilities View */}
        {activeTab === "findings" && (
          <div className="flex-1 min-h-0 flex gap-4 overflow-hidden">
            {/* Left side: Findings List */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {findings.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-green-500 font-mono">
                  <ShieldCheck className="w-16 h-16 mb-4" />
                  <p className="text-lg font-bold">No Vulnerabilities Detected</p>
                  <p className="text-xs text-muted-foreground mt-2">Static analysis finished without detecting any issues in the chosen files.</p>
                </div>
              ) : (
                findings.map((f, i) => {
                  const isExpanded = expandedIndex === i;
                  return (
                    <div key={i} className={`rounded-lg border p-4 transition-all ${SEVERITY_COLORS[f.severity] || ""}`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-2 font-mono font-bold text-sm">
                          {SEVERITY_ICONS[f.severity]}
                          <span>{f.vulnerability}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {f.cwe && <span className="text-[10px] font-mono opacity-65">{f.cwe}</span>}
                          {f.owasp && <span className="text-[10px] font-mono opacity-65">{f.owasp}</span>}
                          <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded ${SEVERITY_COLORS[f.severity]}`}>{f.severity}</span>
                        </div>
                      </div>
                      
                      <div className="text-xs mt-2 opacity-80 leading-relaxed font-mono">
                        <span className="text-[10px] text-muted-foreground mr-1.5 uppercase font-bold">Location:</span> {f.location}
                      </div>

                      <p className="text-xs mt-2 opacity-80 leading-relaxed">{f.description}</p>

                      {f.fix && (
                        <div className="mt-4 pt-3 border-t border-border/30">
                          <button
                            onClick={() => setExpandedIndex(isExpanded ? null : i)}
                            className="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground hover:text-foreground transition-colors uppercase tracking-wider"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>{isExpanded ? "Hide Remediation Code" : "Show Remediation Code"}</span>
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                          </button>

                          {isExpanded && (
                            <pre className="mt-2 p-3 bg-black border border-border/40 rounded-lg overflow-x-auto text-[11px] font-mono text-muted-foreground custom-scrollbar max-h-48 whitespace-pre-wrap">
                              {f.fix}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Right side: Summary Dashboard Score */}
            {scoreData && (
              <div className="w-80 shrink-0 border border-border rounded-lg p-4 bg-sidebar/40 flex flex-col justify-between max-h-[480px]">
                <div>
                  <h3 className="font-mono font-bold text-sm mb-4 tracking-wider uppercase text-muted-foreground">Security Overview</h3>
                  <LocalSecurityScoreDisplay score={scoreData} />
                </div>
                <div className="mt-4 border-t border-border pt-4 text-xs font-mono space-y-2 text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Critical:</span>
                    <span className="text-red-400 font-bold">{critCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>High:</span>
                    <span className="text-orange-400 font-bold">{highCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Medium:</span>
                    <span className="text-yellow-400 font-bold">{medCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Low:</span>
                    <span className="text-blue-400 font-bold">{lowCount}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Results / Explore in IDE Footer Banner */}
        {clonedFiles && (
          <div className="bg-sidebar border border-border rounded-lg p-5 flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="font-mono font-bold text-base mb-1 flex items-center gap-2">
                {findings.length > 0 ? (
                  <><ShieldAlert className="text-destructive w-5 h-5" /> {findings.length} Vulnerabilities Detected</>
                ) : (
                  <><ShieldCheck className="text-green-500 w-5 h-5" /> Codebase audit complete</>
                )}
              </h3>
              <p className="text-xs text-muted-foreground font-mono">
                Explore files, write regression tests, and fix issues inside our interactive code sandbox IDE.
              </p>
            </div>

            <Button size="lg" onClick={handleExploreInIDE} className="font-mono tracking-wider uppercase">
              Explore in IDE
              <ExternalLink className="w-4 h-4 ml-2" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
