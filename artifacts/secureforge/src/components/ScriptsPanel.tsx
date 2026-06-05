import { useState, useMemo } from "react";
import { generateAttackScript, parsePayloadSent } from "@/lib/exploitGenerator";
import {
  AlertCircle, AlertTriangle, ShieldAlert, Info,
  Copy, Check, Download, Terminal, ChevronRight,
  Zap, Shield, Eye, Database, Globe, Code2, Key,
  TerminalSquare, FileWarning, Shuffle, Sparkles,
  Play, Loader2, X, ArrowRight, RefreshCw,
  ChevronDown, ChevronUp, Lock, Server, Network,
  UserX, Cpu, AlertOctagon, Fingerprint
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface ScanResult {
  vulnerability: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  description: string;
  evidence: string;
  extractedData?: string;
  payloadSent?: string;
  category: string;
  cwe?: string;
  owasp?: string;
}

interface AttackResponse {
  status?: number;
  statusText?: string;
  headers?: Record<string, string>;
  body?: string;
  elapsed?: number;
  finalUrl?: string | null;
  truncated?: boolean;
  error?: string;
}

interface ExposedField {
  label: string;
  value: string;
  type: "credential" | "token" | "pii" | "config" | "endpoint" | "schema" | "server_info" | "session" | "other";
  severity: "critical" | "high" | "medium" | "low";
  explanation: string;
}

interface ExposureReport {
  exposedFields: ExposedField[];
  summary: string;
  attackerTakeaway: string;
  dataFound: boolean;
  responseAssessment: "success" | "partial" | "blocked" | "error";
}

interface Props {
  results: ScanResult[];
  targetUrl: string;
}

const SEVERITY_ORDER = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };

const SEVERITY_STYLES: Record<string, { badge: string; border: string; icon: React.ReactNode; dot: string }> = {
  Critical: { badge: "bg-red-500/20 text-red-400 border border-red-500/40", border: "border-red-500/30 bg-red-950/10", icon: <AlertCircle className="w-4 h-4 text-red-400" />, dot: "bg-red-500" },
  High:     { badge: "bg-orange-500/20 text-orange-400 border border-orange-500/40", border: "border-orange-500/30 bg-orange-950/10", icon: <AlertTriangle className="w-4 h-4 text-orange-400" />, dot: "bg-orange-500" },
  Medium:   { badge: "bg-yellow-500/20 text-yellow-400 border border-yellow-500/40", border: "border-yellow-500/30", icon: <ShieldAlert className="w-4 h-4 text-yellow-400" />, dot: "bg-yellow-500" },
  Low:      { badge: "bg-blue-500/20 text-blue-400 border border-blue-500/40", border: "border-blue-500/30", icon: <Info className="w-4 h-4 text-blue-400" />, dot: "bg-blue-400" },
  Info:     { badge: "bg-slate-500/20 text-slate-400 border border-slate-500/40", border: "border-slate-500/20", icon: <Info className="w-4 h-4 text-slate-400" />, dot: "bg-slate-500" },
};

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "CORS": <Shuffle className="w-3.5 h-3.5" />, "SQL Injection": <Database className="w-3.5 h-3.5" />,
  "NoSQL Injection": <Database className="w-3.5 h-3.5" />, "Cross-Site Scripting": <Code2 className="w-3.5 h-3.5" />,
  "Security Headers": <Shield className="w-3.5 h-3.5" />, "JWT Vulnerability": <Key className="w-3.5 h-3.5" />,
  "GraphQL": <Globe className="w-3.5 h-3.5" />, "Server-Side Request Forgery": <Globe className="w-3.5 h-3.5" />,
  "Path Traversal": <FileWarning className="w-3.5 h-3.5" />, "Information Disclosure": <Eye className="w-3.5 h-3.5" />,
  "Open Redirect": <ChevronRight className="w-3.5 h-3.5" />,
};

const IMPACT_MAP: Record<string, { what: string; risk: string; color: string }> = {
  "SQL Injection": { what: "Full database dump — all users, passwords, private data", risk: "Complete data breach & admin takeover", color: "text-red-400" },
  "NoSQL Injection": { what: "Authentication bypass — login as any user without a password", risk: "Complete account takeover", color: "text-red-400" },
  "Cross-Site Scripting": { what: "Session cookie theft, keylogging, page defacement", risk: "Victim account hijack via malicious link", color: "text-orange-400" },
  "CORS": { what: "Read authenticated API responses from victim's browser", risk: "Cross-origin data theft for logged-in users", color: "text-orange-400" },
  "JWT Vulnerability": { what: "Forge admin tokens without knowing the secret key", risk: "Full privilege escalation to administrator", color: "text-red-400" },
  "Server-Side Request Forgery": { what: "IAM credentials, cloud metadata, internal service access", risk: "Cloud infrastructure takeover", color: "text-red-400" },
  "Path Traversal": { what: "/etc/passwd, /etc/shadow, SSH keys, config files", risk: "Read arbitrary server files & credential theft", color: "text-red-400" },
  "GraphQL": { what: "Full API schema — all hidden queries, mutations, admin endpoints", risk: "Attack surface mapping for targeted exploitation", color: "text-yellow-400" },
  "Security Headers": { what: "Enables clickjacking, XSS amplification, MITM downgrade attacks", risk: "Depends on subsequent attack vector", color: "text-blue-400" },
  "Information Disclosure": { what: "Environment variables, DB URLs, API keys, framework versions", risk: "Credential extraction & further exploitation", color: "text-orange-400" },
  "Open Redirect": { what: "Phishing via trusted domain, OAuth token theft", risk: "User credential & session hijack via social engineering", color: "text-yellow-400" },
};

const LANGUAGES = [
  { value: "python", label: "Python" }, { value: "shell", label: "Bash" },
  { value: "javascript", label: "JavaScript" }, { value: "typescript", label: "TypeScript" },
  { value: "go", label: "Go" }, { value: "rust", label: "Rust" },
  { value: "java", label: "Java" }, { value: "php", label: "PHP" },
  { value: "ruby", label: "Ruby" }, { value: "csharp", label: "C#" },
  { value: "c", label: "C" }, { value: "cpp", label: "C++" },
];

const FIELD_TYPE_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  credential:  { label: "Credential",   icon: <Lock className="w-3 h-3" />,        color: "text-red-400 bg-red-500/10 border-red-500/30" },
  token:       { label: "Token/Key",    icon: <Key className="w-3 h-3" />,         color: "text-orange-400 bg-orange-500/10 border-orange-500/30" },
  pii:         { label: "PII",          icon: <UserX className="w-3 h-3" />,       color: "text-pink-400 bg-pink-500/10 border-pink-500/30" },
  config:      { label: "Config",       icon: <Cpu className="w-3 h-3" />,         color: "text-yellow-400 bg-yellow-500/10 border-yellow-500/30" },
  endpoint:    { label: "Endpoint",     icon: <Network className="w-3 h-3" />,     color: "text-blue-400 bg-blue-500/10 border-blue-500/30" },
  schema:      { label: "Schema",       icon: <Database className="w-3 h-3" />,    color: "text-purple-400 bg-purple-500/10 border-purple-500/30" },
  server_info: { label: "Server Info",  icon: <Server className="w-3 h-3" />,      color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/30" },
  session:     { label: "Session",      icon: <Fingerprint className="w-3 h-3" />, color: "text-rose-400 bg-rose-500/10 border-rose-500/30" },
  other:       { label: "Other",        icon: <Eye className="w-3 h-3" />,         color: "text-slate-400 bg-slate-500/10 border-slate-500/30" },
};

const FIELD_SEVERITY_DOT: Record<string, string> = {
  critical: "bg-red-500", high: "bg-orange-500", medium: "bg-yellow-500", low: "bg-blue-400"
};

const ASSESSMENT_STYLES: Record<string, { label: string; color: string }> = {
  success: { label: "Exploit Succeeded", color: "text-red-400 bg-red-500/10 border-red-500/30" },
  partial:  { label: "Partial Success",  color: "text-orange-400 bg-orange-500/10 border-orange-500/30" },
  blocked:  { label: "Blocked / Patched", color: "text-green-400 bg-green-500/10 border-green-500/30" },
  error:    { label: "Error / Timeout",  color: "text-slate-400 bg-slate-500/10 border-slate-500/30" },
};

function StatusBadge({ status }: { status: number }) {
  const isOk = status >= 200 && status < 300;
  const isRedirect = status >= 300 && status < 400;
  const cls = isOk ? "text-green-400 bg-green-500/10 border-green-500/30"
    : isRedirect ? "text-yellow-400 bg-yellow-500/10 border-yellow-500/30"
    : "text-red-400 bg-red-500/10 border-red-500/30";
  return <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border ${cls}`}>{status}</span>;
}

export function ScriptsPanel({ results, targetUrl }: Props) {
  const [selectedLang, setSelectedLang] = useState("python");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  // AI script generation state
  const [aiScript, setAiScript] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [useAiScript, setUseAiScript] = useState(false);

  // Attack execution state
  const [isAttacking, setIsAttacking] = useState(false);
  const [attackResponse, setAttackResponse] = useState<AttackResponse | null>(null);

  // AI response analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [exposureReport, setExposureReport] = useState<ExposureReport | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [showRawResponse, setShowRawResponse] = useState(false);
  const [copiedRaw, setCopiedRaw] = useState(false);

  const exploitable = useMemo(() =>
    [...results].filter(r => r.payloadSent).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]),
    [results]
  );
  const nonExploitable = results.filter(r => !r.payloadSent);

  const selected = exploitable[selectedIndex];
  const impact = selected ? (IMPACT_MAP[selected.category] ?? null) : null;
  const styles = selected ? (SEVERITY_STYLES[selected.severity] ?? SEVERITY_STYLES.Info) : null;

  const templateScript = selected ? generateAttackScript(selectedLang, selected.payloadSent!, targetUrl) : null;
  const activeScript = useAiScript && aiScript ? { code: aiScript, filename: templateScript?.filename ?? "exploit.txt" } : templateScript;

  // ── Generate with AI ─────────────────────────────────────────────────────
  const handleGenerateAI = async () => {
    if (!selected || isGenerating) return;
    setIsGenerating(true);
    setAiScript(null);
    setUseAiScript(true);

    let accumulated = "";
    try {
      const res = await fetch("/api/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ finding: selected, targetUrl, language: selectedLang }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setAiScript(`# Error: ${(err as any).error || "Generation failed"}`);
        return;
      }

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) { accumulated += data.content; setAiScript(accumulated); }
              if (data.error) { setAiScript(`# Error: ${data.error}`); }
            } catch { /* ignore */ }
          }
        }
      }
    } catch (err: any) {
      setAiScript(`# Connection error: ${err.message}`);
    } finally {
      setIsGenerating(false);
    }
  };

  // ── Analyze response with AI ─────────────────────────────────────────────
  const analyzeResponse = async (response: AttackResponse) => {
    if (!selected) return;
    setIsAnalyzing(true);
    setExposureReport(null);
    setAnalysisError(null);

    let accumulated = "";
    try {
      const res = await fetch("/api/analyze-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ finding: selected, targetUrl, response }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setAnalysisError((err as any).error || "Analysis failed");
        return;
      }

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) accumulated += data.content;
              if (data.error) { setAnalysisError(data.error); return; }
            } catch { /* ignore */ }
          }
        }
      }

      // Parse the accumulated JSON
      const trimmed = accumulated.trim();
      // Strip potential markdown fences if model adds them
      const jsonStr = trimmed.startsWith("```") ? trimmed.replace(/^```[a-z]*\n?/, "").replace(/```$/, "").trim() : trimmed;
      const parsed: ExposureReport = JSON.parse(jsonStr);
      setExposureReport(parsed);
    } catch (err: any) {
      setAnalysisError(`Failed to parse analysis: ${err.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ── Attack / Test ────────────────────────────────────────────────────────
  const handleAttack = async () => {
    if (!selected || isAttacking) return;
    setIsAttacking(true);
    setAttackResponse(null);
    setExposureReport(null);
    setAnalysisError(null);
    setShowRawResponse(false);

    const parsed = parsePayloadSent(selected.payloadSent!, targetUrl);

    try {
      const res = await fetch("/api/exploit-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: parsed.url,
          method: parsed.method,
          headers: parsed.headers,
          body: parsed.body || undefined,
        }),
      });
      const data: AttackResponse = await res.json();
      setAttackResponse(data);
      setIsAttacking(false);
      // Automatically trigger AI analysis
      if (!data.error) {
        analyzeResponse(data);
      }
    } catch (err: any) {
      setAttackResponse({ error: err.message });
      setIsAttacking(false);
    }
  };

  // ── Helpers ──────────────────────────────────────────────────────────────
  const handleCopyScript = async () => {
    if (!activeScript) return;
    await navigator.clipboard.writeText(activeScript.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!activeScript) return;
    const blob = new Blob([activeScript.code], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = activeScript.filename;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
  };

  const handleCopyRaw = async () => {
    if (!attackResponse) return;
    const text = attackResponse.error
      ? `Error: ${attackResponse.error}`
      : `HTTP ${attackResponse.status} ${attackResponse.statusText}\n\nHeaders:\n${Object.entries(attackResponse.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nBody:\n${attackResponse.body}`;
    await navigator.clipboard.writeText(text);
    setCopiedRaw(true);
    setTimeout(() => setCopiedRaw(false), 2000);
  };

  const switchFinding = (i: number) => {
    setSelectedIndex(i);
    setCopied(false);
    setAiScript(null);
    setUseAiScript(false);
    setAttackResponse(null);
    setExposureReport(null);
    setAnalysisError(null);
    setShowRawResponse(false);
  };

  if (exploitable.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-12">
        <Shield className="w-16 h-16 text-green-500/30 mb-4" />
        <p className="font-mono font-bold text-green-500 mb-2">No Exploitable Findings</p>
        <p className="font-mono text-xs text-muted-foreground">All phases completed without confirmed exploits.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden">

      {/* ── Left: Vulnerability list ──────────────────────────────── */}
      <div className="w-64 shrink-0 border-r border-border flex flex-col overflow-hidden bg-[#080808]">
        <div className="px-3 py-2 border-b border-border flex items-center gap-2 shrink-0">
          <Zap className="w-3.5 h-3.5 text-orange-400" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {exploitable.length} exploitable
          </span>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {exploitable.map((r, i) => {
            const s = SEVERITY_STYLES[r.severity] ?? SEVERITY_STYLES.Info;
            const isActive = i === selectedIndex;
            return (
              <button key={i} onClick={() => switchFinding(i)}
                className={`w-full text-left px-3 py-3 border-b border-border/30 flex flex-col gap-1 transition-all ${
                  isActive ? "bg-orange-500/8 border-l-2 border-l-orange-400" : "hover:bg-sidebar-accent/20 border-l-2 border-l-transparent"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot}`} />
                  <span className="font-mono text-[11px] font-semibold leading-tight line-clamp-2 text-foreground">{r.vulnerability}</span>
                </div>
                <div className="flex items-center gap-1.5 pl-3.5">
                  <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${s.badge}`}>{r.severity}</span>
                  <span className="text-[9px] font-mono text-muted-foreground/50 truncate">{r.category}</span>
                </div>
              </button>
            );
          })}
          {nonExploitable.length > 0 && (
            <div className="px-3 py-2 mt-1 border-t border-border/30">
              <p className="font-mono text-[9px] text-muted-foreground/30 uppercase tracking-widest">{nonExploitable.length} informational</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Right panel ──────────────────────────────────────────── */}
      {selected && styles && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">

          {/* Header + action buttons */}
          <div className={`px-5 py-3 border-b border-border shrink-0 ${styles.border}`}>
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  {styles.icon}
                  <h3 className="font-mono font-bold text-sm text-foreground truncate">{selected.vulnerability}</h3>
                  <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${styles.badge}`}>{selected.severity}</span>
                </div>
                <div className="flex items-center gap-3 text-[10px] font-mono text-muted-foreground">
                  <span className="flex items-center gap-1">{CATEGORY_ICONS[selected.category] ?? <TerminalSquare className="w-3 h-3" />}{selected.category}</span>
                  {selected.cwe && <span className="opacity-50">{selected.cwe}</span>}
                  {selected.owasp && <span className="opacity-50">{selected.owasp}</span>}
                </div>
              </div>

              {/* Primary action buttons */}
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 font-mono text-xs gap-1.5 border-violet-500/50 text-violet-400 hover:bg-violet-950/30 hover:text-violet-300 hover:border-violet-400"
                  onClick={handleGenerateAI}
                  disabled={isGenerating || isAttacking}
                >
                  {isGenerating
                    ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating...</>
                    : <><Sparkles className="w-3.5 h-3.5" /> Generate Script</>}
                </Button>
                <Button
                  size="sm"
                  className="h-8 px-3 font-mono text-xs gap-1.5 bg-orange-600 hover:bg-orange-500 text-white"
                  onClick={handleAttack}
                  disabled={isAttacking || isGenerating}
                >
                  {isAttacking
                    ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Attacking...</>
                    : <><Play className="w-3.5 h-3.5 fill-current" /> Attack / Test</>}
                </Button>
              </div>
            </div>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3" style={{ scrollbarWidth: 'thin', scrollbarColor: 'hsl(var(--border)) transparent' }}>

            {/* Impact card */}
            {impact && (
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Eye className="w-3.5 h-3.5 text-orange-400" />
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">What an attacker can extract</span>
                </div>
                <p className={`font-mono text-xs font-bold ${impact.color} mb-1`}>{impact.what}</p>
                <p className="font-mono text-xs text-muted-foreground">{impact.risk}</p>
              </div>
            )}

            {/* Evidence from scan */}
            {selected.extractedData && (
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="px-4 py-2 border-b border-border bg-sidebar flex items-center gap-2">
                  <Terminal className="w-3 h-3 text-muted-foreground" />
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Collected evidence (from scan)</span>
                </div>
                <pre className="p-4 font-mono text-[11px] text-red-300/80 leading-relaxed overflow-x-auto whitespace-pre-wrap max-h-28 custom-scrollbar">{selected.extractedData}</pre>
              </div>
            )}

            {/* ── Script panel ─────────────────────────────────────────── */}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="px-4 py-2 border-b border-border bg-sidebar flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="w-3.5 h-3.5 text-primary" />
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    {useAiScript && aiScript ? "AI-generated exploit script" : "Template exploit script"}
                  </span>
                  {useAiScript && aiScript && (
                    <span className="flex items-center gap-1 text-[9px] font-mono text-violet-400 bg-violet-500/10 border border-violet-500/30 px-1.5 py-0.5 rounded">
                      <Sparkles className="w-2.5 h-2.5" /> AI
                    </span>
                  )}
                  {isGenerating && (
                    <span className="flex items-center gap-1 text-[9px] font-mono text-violet-400 animate-pulse">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" /> generating…
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {useAiScript && aiScript && (
                    <button
                      onClick={() => { setUseAiScript(false); setAiScript(null); }}
                      className="text-[9px] font-mono text-muted-foreground/50 hover:text-muted-foreground flex items-center gap-1 px-1.5 py-1 rounded hover:bg-sidebar-accent transition-colors"
                      title="Use template script"
                    >
                      <RefreshCw className="w-2.5 h-2.5" /> template
                    </button>
                  )}
                  <select
                    value={selectedLang}
                    onChange={e => { setSelectedLang(e.target.value); if (useAiScript) { setAiScript(null); setUseAiScript(false); } }}
                    className="bg-[#0c0c0c] border border-border/60 hover:border-border rounded px-2 py-1 text-[10px] font-mono text-foreground outline-none cursor-pointer"
                  >
                    {LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </select>
                  <button onClick={handleCopyScript} className="p-1.5 text-muted-foreground hover:text-foreground rounded hover:bg-sidebar-accent transition-colors" title="Copy">
                    {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button onClick={handleDownload} className="p-1.5 text-muted-foreground hover:text-foreground rounded hover:bg-sidebar-accent transition-colors" title="Download">
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <pre className="p-4 font-mono text-[11px] text-muted-foreground leading-relaxed overflow-x-auto whitespace-pre-wrap max-h-64 custom-scrollbar bg-[#060606]">
                {isGenerating && !aiScript
                  ? <span className="text-violet-400/60 animate-pulse">⚡ AI is generating your exploit script…</span>
                  : (activeScript?.code ?? "")}
              </pre>
            </div>

            {/* ── Data Exposure Report ─────────────────────────────────── */}
            {(isAttacking || attackResponse) && (
              <div className="rounded-lg border overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300"
                style={{ borderColor: attackResponse?.error ? "rgb(239 68 68 / 0.3)" : "rgb(249 115 22 / 0.25)" }}>

                {/* Panel header */}
                <div className="px-4 py-2.5 border-b border-border bg-[#0a0502] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertOctagon className="w-3.5 h-3.5 text-orange-400" />
                    <span className="font-mono text-[10px] uppercase tracking-widest text-orange-300/80 font-bold">Data Exposure Report</span>
                    {isAttacking && <Loader2 className="w-3 h-3 text-orange-400 animate-spin" />}
                    {attackResponse?.status && <StatusBadge status={attackResponse.status} />}
                    {attackResponse?.elapsed && (
                      <span className="font-mono text-[9px] text-muted-foreground/50">{attackResponse.elapsed}ms</span>
                    )}
                    {exposureReport?.responseAssessment && (() => {
                      const a = ASSESSMENT_STYLES[exposureReport.responseAssessment] ?? ASSESSMENT_STYLES.error;
                      return (
                        <span className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border ${a.color}`}>
                          {a.label}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-1">
                    {attackResponse && !attackResponse.error && (
                      <button
                        onClick={() => setShowRawResponse(v => !v)}
                        className="flex items-center gap-1 text-[9px] font-mono text-muted-foreground/50 hover:text-muted-foreground px-1.5 py-1 rounded hover:bg-sidebar-accent transition-colors"
                      >
                        {showRawResponse ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        Raw HTTP
                      </button>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div className="bg-[#060402]">

                  {/* Attacking spinner */}
                  {isAttacking && (
                    <div className="p-8 flex flex-col items-center gap-3">
                      <div className="relative">
                        <div className="w-10 h-10 rounded-full border-2 border-orange-500/20 border-t-orange-500 animate-spin" />
                        <Play className="w-4 h-4 text-orange-400 absolute inset-0 m-auto" />
                      </div>
                      <p className="font-mono text-xs text-orange-300/60 animate-pulse">Firing exploit at target…</p>
                    </div>
                  )}

                  {/* Error */}
                  {!isAttacking && attackResponse?.error && (
                    <div className="p-5 flex items-start gap-3">
                      <X className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-mono text-xs text-red-400 font-bold mb-1">Request failed</p>
                        <p className="font-mono text-[11px] text-red-300/60">{attackResponse.error}</p>
                      </div>
                    </div>
                  )}

                  {/* AI analyzing spinner */}
                  {!isAttacking && attackResponse && !attackResponse.error && isAnalyzing && (
                    <div className="p-5 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 text-violet-400 animate-spin" />
                        <span className="font-mono text-[10px] text-violet-300/60 animate-pulse uppercase tracking-wider">
                          AI extracting exposed data…
                        </span>
                      </div>
                      {/* Skeleton rows */}
                      <div className="space-y-2">
                        {[...Array(3)].map((_, i) => (
                          <div key={i} className="rounded-lg border border-border/20 p-3 animate-pulse">
                            <div className="flex items-center gap-2 mb-2">
                              <div className="w-16 h-3 bg-border/40 rounded" />
                              <div className="w-12 h-3 bg-border/20 rounded" />
                            </div>
                            <div className="w-3/4 h-2.5 bg-border/30 rounded" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Analysis error */}
                  {!isAttacking && !isAnalyzing && analysisError && (
                    <div className="p-4 flex items-start gap-2 border-b border-border/20">
                      <AlertTriangle className="w-3.5 h-3.5 text-yellow-400 shrink-0 mt-0.5" />
                      <p className="font-mono text-[11px] text-yellow-300/60">Analysis error: {analysisError}</p>
                    </div>
                  )}

                  {/* ── Exposure report ────────────────────────────────── */}
                  {exposureReport && !isAnalyzing && (
                    <div className="p-4 space-y-4">

                      {/* No data found state */}
                      {!exposureReport.dataFound && (
                        <div className="rounded-lg border border-green-500/20 bg-green-950/10 p-4 flex items-start gap-3">
                          <Shield className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-mono text-xs text-green-400 font-bold mb-1">No sensitive data exposed</p>
                            <p className="font-mono text-[11px] text-green-300/50">{exposureReport.summary}</p>
                          </div>
                        </div>
                      )}

                      {/* Exposed fields grid */}
                      {exposureReport.dataFound && exposureReport.exposedFields.length > 0 && (
                        <div>
                          <div className="flex items-center gap-2 mb-2.5">
                            <AlertOctagon className="w-3.5 h-3.5 text-red-400" />
                            <span className="font-mono text-[10px] uppercase tracking-widest text-red-300/70 font-bold">
                              {exposureReport.exposedFields.length} Exposed Data Field{exposureReport.exposedFields.length > 1 ? "s" : ""}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {exposureReport.exposedFields.map((field, idx) => {
                              const typeMeta = FIELD_TYPE_META[field.type] ?? FIELD_TYPE_META.other;
                              const severityDot = FIELD_SEVERITY_DOT[field.severity] ?? FIELD_SEVERITY_DOT.low;
                              return (
                                <div key={idx} className="rounded-lg border border-red-500/15 bg-red-950/8 p-3 group hover:border-red-500/30 hover:bg-red-950/15 transition-all">
                                  <div className="flex items-start justify-between gap-3 mb-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${severityDot}`} />
                                      <span className="font-mono text-[11px] font-bold text-foreground/90">{field.label}</span>
                                      <span className={`flex items-center gap-1 font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border ${typeMeta.color}`}>
                                        {typeMeta.icon}
                                        {typeMeta.label}
                                      </span>
                                    </div>
                                    <button
                                      onClick={() => navigator.clipboard.writeText(field.value)}
                                      className="shrink-0 p-1 text-muted-foreground/30 hover:text-muted-foreground rounded hover:bg-sidebar-accent transition-colors opacity-0 group-hover:opacity-100"
                                      title="Copy value"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                  </div>
                                  {/* Value highlight */}
                                  <div className="font-mono text-[11px] text-red-300 bg-red-950/30 border border-red-500/10 rounded px-2.5 py-1.5 mb-2 break-all leading-relaxed">
                                    {field.value}
                                  </div>
                                  <p className="font-mono text-[10px] text-muted-foreground/50 leading-snug">{field.explanation}</p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Summary & takeaway */}
                      <div className="space-y-2.5">
                        <div className="rounded-lg border border-border/40 bg-card/40 p-4">
                          <div className="flex items-center gap-2 mb-2">
                            <Eye className="w-3 h-3 text-orange-400" />
                            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Risk Summary</span>
                          </div>
                          <p className="font-mono text-[11px] text-foreground/70 leading-relaxed">{exposureReport.summary}</p>
                        </div>

                        {exposureReport.dataFound && (
                          <div className="rounded-lg border border-orange-500/20 bg-orange-950/8 p-4">
                            <div className="flex items-center gap-2 mb-2">
                              <Zap className="w-3 h-3 text-orange-400" />
                              <span className="font-mono text-[10px] uppercase tracking-widest text-orange-300/60 font-bold">Attacker Takeaway</span>
                            </div>
                            <p className="font-mono text-[11px] text-orange-200/60 leading-relaxed">{exposureReport.attackerTakeaway}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ── Collapsible raw HTTP response ─────────────────── */}
                  {showRawResponse && attackResponse && !attackResponse.error && (
                    <div className="border-t border-border/20 animate-in fade-in duration-200">
                      <div className="px-4 py-2 border-b border-border/20 flex items-center justify-between">
                        <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground/40">Raw HTTP Response</span>
                        <button onClick={handleCopyRaw} className="p-1 text-muted-foreground/40 hover:text-muted-foreground rounded hover:bg-sidebar-accent transition-colors" title="Copy raw">
                          {copiedRaw ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      {attackResponse.headers && Object.keys(attackResponse.headers).length > 0 && (
                        <div className="px-4 pt-3 pb-2">
                          <p className="font-mono text-[9px] text-muted-foreground/30 uppercase tracking-wider mb-1.5">Response headers</p>
                          <div className="space-y-0.5 max-h-28 overflow-y-auto custom-scrollbar">
                            {Object.entries(attackResponse.headers).map(([k, v]) => (
                              <div key={k} className="flex gap-2 font-mono text-[10px]">
                                <span className="text-blue-400/50 shrink-0">{k}:</span>
                                <span className="text-muted-foreground/50 break-all">{v}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="px-4 pb-4 pt-2">
                        <p className="font-mono text-[9px] text-muted-foreground/30 uppercase tracking-wider mb-1.5">Response body</p>
                        <pre className="font-mono text-[10px] text-muted-foreground/40 leading-relaxed whitespace-pre-wrap overflow-x-auto max-h-48 custom-scrollbar">
                          {attackResponse.body || "(empty body)"}
                        </pre>
                        {attackResponse.truncated && (
                          <p className="font-mono text-[9px] text-muted-foreground/30 mt-2">Response truncated at 8 KB</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Vulnerability details */}
            <div className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 mb-2">
                <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Vulnerability details</span>
              </div>
              <p className="font-mono text-xs text-muted-foreground leading-relaxed">{selected.description}</p>
              {selected.evidence && (
                <div className="mt-3 pt-3 border-t border-border/50">
                  <p className="font-mono text-[10px] text-muted-foreground/40 uppercase tracking-wider mb-1">Evidence</p>
                  <p className="font-mono text-[11px] text-foreground/60">{selected.evidence}</p>
                </div>
              )}
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
