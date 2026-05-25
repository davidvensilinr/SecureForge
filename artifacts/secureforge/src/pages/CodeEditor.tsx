import { useState, useRef, useCallback } from "react";
import Editor, { type Monaco } from "@monaco-editor/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateConversation, getListConversationsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Markdown } from "@/components/Markdown";
import { SecurityScoreDisplay } from "@/components/SecurityScoreDisplay";
import {
  Play,
  Square,
  Loader2,
  TerminalSquare,
  ShieldCheck,
  BarChart3,
  Copy,
  Check,
  ChevronRight,
  AlertTriangle,
  Code2,
  Terminal,
  Trash2,
  ShieldAlert,
  XCircle,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useLocation } from "wouter";

const EXT: Record<string, string> = {
  typescript: "ts", javascript: "js", python: "py", go: "go", rust: "rs",
  java: "java", php: "php", ruby: "rb", cpp: "cpp", csharp: "cs",
  sql: "sql", shell: "sh", yaml: "yml", json: "json", xml: "xml", html: "html", c: "c",
};

const LANGUAGES = [
  { value: "javascript", label: "JavaScript", runnable: true },
  { value: "typescript", label: "TypeScript", runnable: true },
  { value: "python", label: "Python", runnable: true },
  { value: "java", label: "Java", runnable: true },
  { value: "go", label: "Go", runnable: true },
  { value: "rust", label: "Rust", runnable: true },
  { value: "php", label: "PHP", runnable: true },
  { value: "ruby", label: "Ruby", runnable: true },
  { value: "c", label: "C", runnable: true },
  { value: "cpp", label: "C++", runnable: true },
  { value: "csharp", label: "C#", runnable: true },
  { value: "shell", label: "Shell / Bash", runnable: true },
  { value: "sql", label: "SQL", runnable: false },
  { value: "yaml", label: "YAML", runnable: false },
  { value: "json", label: "JSON", runnable: false },
  { value: "xml", label: "XML", runnable: false },
  { value: "html", label: "HTML", runnable: false },
  { value: "plaintext", label: "Plain Text", runnable: false },
];

const PISTON_MAP: Record<string, { language: string; version: string; fileName: string } | null> = {
  javascript: { language: "javascript", version: "*", fileName: "main.js" },
  typescript: { language: "typescript", version: "*", fileName: "main.ts" },
  python:     { language: "python",     version: "*", fileName: "main.py" },
  java:       { language: "java",       version: "*", fileName: "Main.java" },
  go:         { language: "go",         version: "*", fileName: "main.go" },
  rust:       { language: "rust",       version: "*", fileName: "main.rs" },
  php:        { language: "php",        version: "*", fileName: "main.php" },
  ruby:       { language: "ruby",       version: "*", fileName: "main.rb" },
  c:          { language: "c",          version: "*", fileName: "main.c" },
  cpp:        { language: "c++",        version: "*", fileName: "main.cpp" },
  csharp:     { language: "csharp",     version: "*", fileName: "Main.cs" },
  shell:      { language: "bash",       version: "*", fileName: "main.sh" },
};

const MODES = [
  { value: "static-analysis", label: "Static Analysis", icon: <TerminalSquare className="w-3.5 h-3.5" /> },
  { value: "security-score",  label: "Security Score",  icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { value: "attack-results",  label: "Attack Results",  icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  { value: "general",         label: "General Review",  icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];

const DEFAULT_CODE: Record<string, string> = {
  javascript: `// SecureForge — JavaScript example
// This code runs AND can be analyzed for vulnerabilities

const SECRET_KEY = "hardcoded-secret-abc123";
const DB_PASSWORD = "admin1234";

const users = [
  { id: 1, name: "alice", role: "admin" },
  { id: 2, name: "bob",   role: "user" },
];

function findUser(query) {
  // Simulated SQL injection risk
  const sql = "SELECT * FROM users WHERE name = '" + query + "'";
  console.log("Query:", sql);
  return users.filter(u => u.name === query);
}

function evalInput(input) {
  // Dangerous: arbitrary code execution
  return eval(input);
}

const result = findUser("alice");
console.log("Found:", JSON.stringify(result));
console.log("App version: 1.0.0");
console.log("Secret prefix:", SECRET_KEY.slice(0, 6) + "...");
`,
  python: `# SecureForge — Python example
import os
import hashlib

SECRET = "super-secret-token-2024"
DB_URL = "postgresql://admin:password123@localhost/prod"

users = {"alice": "admin", "bob": "user"}

def authenticate(username, password):
    # Weak: MD5 hashing
    hashed = hashlib.md5(password.encode()).hexdigest()
    print(f"Login attempt: {username} / {hashed}")
    if username in users:
        return True
    return False

def get_file(path):
    # Path traversal risk
    with open(path, "r") as f:
        return f.read()

auth = authenticate("alice", "password123")
print(f"Authenticated: {auth}")
print(f"User: {os.environ.get('USER', 'unknown')}")
print("Done.")
`,
  java: `// SecureForge — Java example
import java.util.HashMap;
import java.util.Map;

public class Main {
    private static final String SECRET = "jwt-secret-key-12345";
    private static Map<String, String> db = new HashMap<>();

    static {
        db.put("alice", "password123");
        db.put("bob",   "qwerty");
    }

    public static boolean login(String user, String pass) {
        // Insecure: plain-text password comparison
        String stored = db.get(user);
        return pass.equals(stored);
    }

    public static void main(String[] args) {
        System.out.println("App starting...");
        System.out.println("Login result: " + login("alice", "password123"));
        System.out.println("Secret length: " + SECRET.length());
        System.out.println("Done.");
    }
}
`,
  go: `// SecureForge — Go example
package main

import (
        "fmt"
        "os"
)

const secretKey = "go-secret-key-9876"

type User struct {
        Name     string
        Password string
        Role     string
}

var users = []User{
        {"alice", "pass123", "admin"},
        {"bob",   "qwerty",  "user"},
}

func findUser(name string) *User {
        for _, u := range users {
                if u.Name == name {
                        return &u
                }
        }
        return nil
}

func main() {
        fmt.Println("SecureForge Go demo")
        u := findUser("alice")
        if u != nil {
                fmt.Printf("Found user: %s (role: %s)\\n", u.Name, u.Role)
        }
        fmt.Println("Host:", os.Getenv("HOSTNAME"))
        fmt.Println("Done.")
}
`,
  rust: `// SecureForge — Rust example
fn main() {
    let secret = "rust-secret-abc";
    let users = vec![
        ("alice", "admin123"),
        ("bob",   "password"),
    ];

    for (name, pass) in &users {
        println!("User: {name}, Pass length: {}", pass.len());
    }

    println!("Config loaded, key: {}...", &secret[..4]);
    println!("Hello from SecureForge Rust!");
}
`,
  csharp: `// SecureForge — C# example
using System;
using System.Collections.Generic;

class Main {
    static string secretKey = "csharp-secret-xyz";
    static Dictionary<string, string> users = new Dictionary<string, string> {
        { "alice", "password123" },
        { "bob",   "qwerty" }
    };

    static bool Login(string username, string password) {
        return users.ContainsKey(username) && users[username] == password;
    }

    static void Main(string[] args) {
        Console.WriteLine("SecureForge C# demo");
        Console.WriteLine("Login: " + Login("alice", "password123"));
        Console.WriteLine("Key prefix: " + secretKey.Substring(0, 4));
        Console.WriteLine("Done.");
    }
}
`,
  shell: `#!/bin/bash
# SecureForge — Shell example
SECRET="shell-secret-token"
DB_PASS="admin123"

echo "Starting app..."
echo "User: $(whoami 2>/dev/null || echo 'unknown')"
echo "Date: $(date)"
echo "Secret: $SECRET"

for i in 1 2 3; do
  echo "Processing item $i"
done

echo "Done."
`,
  plaintext: `// Paste your code or scan output here...`,
};

interface RunOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
  signal: string | null;
  language: string;
  elapsed: number;
}

type RightTab = "analysis" | "output";

export default function CodeEditor() {
  const [language, setLanguage]         = useState("javascript");
  const [mode, setMode]                 = useState("static-analysis");
  const [code, setCode]                 = useState(DEFAULT_CODE["javascript"] || "");
  const [isAnalyzing, setIsAnalyzing]   = useState(false);
  const [isRunning, setIsRunning]       = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [finalContent, setFinalContent]         = useState("");
  const [activeConvId, setActiveConvId]         = useState<number | null>(null);
  const [copied, setCopied]             = useState(false);
  const [hasEdited, setHasEdited]       = useState(false);
  const [runOutput, setRunOutput]       = useState<RunOutput | null>(null);
  const [runError, setRunError]         = useState<string | null>(null);
  const [rightTab, setRightTab]         = useState<RightTab>("analysis");
  const resultsRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

  const createConversation = useCreateConversation();

  const currentLang = LANGUAGES.find(l => l.value === language);

  const handleLanguageChange = (lang: string) => {
    setLanguage(lang);
    if (!hasEdited) {
      setCode(DEFAULT_CODE[lang] || DEFAULT_CODE["plaintext"] || "");
      setRunOutput(null);
      setRunError(null);
    }
  };

  const handleEditorMount = (_editor: unknown, monaco: Monaco) => {
    monaco.editor.defineTheme("secureforge-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "comment",  foreground: "4a5568", fontStyle: "italic" },
        { token: "keyword",  foreground: "63b3ed" },
        { token: "string",   foreground: "68d391" },
        { token: "number",   foreground: "f6ad55" },
        { token: "type",     foreground: "76e4f7" },
        { token: "function", foreground: "b794f4" },
      ],
      colors: {
        "editor.background":                  "#0d1117",
        "editor.foreground":                  "#e2e8f0",
        "editorLineNumber.foreground":        "#2d3748",
        "editorLineNumber.activeForeground":  "#4a5568",
        "editor.lineHighlightBackground":     "#161b22",
        "editor.selectionBackground":         "#2d4a6e",
        "editor.inactiveSelectionBackground": "#1e3a5f",
        "editorCursor.foreground":            "#63b3ed",
        "editorWidget.background":            "#161b22",
        "editorWidget.border":                "#2d3748",
        "input.background":                   "#0d1117",
        "input.border":                       "#2d3748",
        "scrollbar.shadow":                   "#00000000",
        "scrollbarSlider.background":         "#2d374880",
        "scrollbarSlider.hoverBackground":    "#4a556880",
      },
    });
    monaco.editor.setTheme("secureforge-dark");
  };

  const handleRun = useCallback(async () => {
    if (!code.trim() || isRunning) return;
    const pistonLang = PISTON_MAP[language];
    if (!pistonLang) return;

    setIsRunning(true);
    setRunOutput(null);
    setRunError(null);
    setRightTab("output");
    const start = Date.now();

    try {
      const codapiUrl = import.meta.env.VITE_CODAPI_URL || "https://api.codapi.org/v1/exec";
      
      // Map common editor languages to Codapi sandbox names
      const codapiSandbox = {
        javascript: "node",
        typescript: "typescript",
        python: "python",
        java: "java",
        go: "go",
        rust: "rust",
        php: "php",
        ruby: "ruby",
        c: "c",
        cpp: "cpp",
        csharp: "csharp",
        shell: "sh"
      }[language] || language;

      const res = await fetch(codapiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sandbox: codapiSandbox,
          command: "run",
          files: {
            "": code,
          },
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => res.statusText);
        setRunError(`Execution service error (${res.status}): ${body}`);
        return;
      }

      const data = await res.json();
      const elapsed = Date.now() - start;

      setRunOutput({
        stdout:   data.stdout ?? "",
        stderr:   data.stderr ?? "",
        exitCode: data.ok ? 0 : 1,
        signal:   null,
        language: codapiSandbox,
        elapsed,
      });

      setTimeout(() => {
        if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
      }, 50);
    } catch (err) {
      setRunError("Could not reach the execution service. Check your internet connection.");
    } finally {
      setIsRunning(false);
    }
  }, [code, language, isRunning]);

  const handleAnalyze = useCallback(async () => {
    if (!code.trim() || isAnalyzing) return;
    setIsAnalyzing(true);
    setStreamingContent("");
    setFinalContent("");
    setRightTab("analysis");

    const selectedMode = mode as "static-analysis" | "attack-results" | "security-score" | "url-scan" | "general";
    const lang = LANGUAGES.find(l => l.value === language)?.label || language;

    const modePrompts: Record<string, string> = {
      "static-analysis": `Analyze the following ${lang} code for security vulnerabilities:\n\n\`\`\`${language}\n${code}\n\`\`\``,
      "security-score":  `Score the security of the following ${lang} code:\n\n\`\`\`${language}\n${code}\n\`\`\``,
      "attack-results":  `The following are results/code from security testing. Explain each finding:\n\n\`\`\`${language}\n${code}\n\`\`\``,
      "general":         `Please provide a security review of the following ${lang} code:\n\n\`\`\`${language}\n${code}\n\`\`\``,
    };

    const message = modePrompts[mode] ?? modePrompts["general"]!;
    const title = `${lang} — ${MODES.find(m => m.value === mode)?.label || mode}`;

    try {
      const conv = await new Promise<{ id: number }>((resolve, reject) => {
        createConversation.mutate(
          { data: { title, mode: selectedMode } },
          {
            onSuccess: (data) => {
              queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
              resolve(data as { id: number });
            },
            onError: reject,
          }
        );
      });

      setActiveConvId(conv.id);

      const response = await fetch(`/api/conversations/${conv.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: message }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: "Request failed" }));
        setFinalContent(`**Error:** ${(err as { error?: string }).error || "Failed to analyze. Check OPENAI_API_KEY."}`);
        return;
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
              const data = JSON.parse(line.slice(6)) as { content?: string; done?: boolean };
              if (data.content) {
                accumulated += data.content;
                setStreamingContent(accumulated);
                if (resultsRef.current) resultsRef.current.scrollTop = resultsRef.current.scrollHeight;
              }
              if (data.done) {
                setFinalContent(accumulated);
                setStreamingContent("");
                queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
              }
            } catch { /* ignore */ }
          }
        }
      }
    } catch {
      setFinalContent("**Error:** Failed to connect. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  }, [code, language, mode, isAnalyzing, createConversation, queryClient]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayContent = streamingContent || finalContent;
  const selectedMode   = MODES.find(m => m.value === mode);
  const isRunnable     = currentLang?.runnable && !!PISTON_MAP[language];
  const fileExt        = EXT[language] ?? language;
  const fileName       = `main.${fileExt}`;

  return (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden">

      {/* ── Toolbar ───────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border bg-card shrink-0 z-10 flex-wrap">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-primary" />
          <span className="font-mono text-xs font-bold tracking-widest uppercase text-primary">Code Editor</span>
        </div>

        <div className="h-4 w-px bg-border mx-1" />

        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] text-muted-foreground uppercase">Lang</span>
          <Select value={language} onValueChange={handleLanguageChange}>
            <SelectTrigger className="h-7 text-xs font-mono w-36 bg-background border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="font-mono text-xs">
              {LANGUAGES.map(l => (
                <SelectItem key={l.value} value={l.value}>
                  <span className="flex items-center gap-1.5">
                    {l.label}
                    {l.runnable && <span className="text-[9px] text-green-500 opacity-70">●</span>}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] text-muted-foreground uppercase">Mode</span>
          <Select value={mode} onValueChange={setMode}>
            <SelectTrigger className="h-7 text-xs font-mono w-40 bg-background border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="font-mono text-xs">
              {MODES.map(m => (
                <SelectItem key={m.value} value={m.value}>
                  <span className="flex items-center gap-2">{m.icon}{m.label}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost" size="sm"
            className="h-7 px-2 text-xs font-mono text-muted-foreground"
            onClick={handleCopy}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="ml-1.5">{copied ? "Copied" : "Copy"}</span>
          </Button>

          {isRunnable && (
            <Button
              variant="outline" size="sm"
              className="h-7 px-3 font-mono text-xs gap-1.5 border-green-700/50 text-green-400 hover:bg-green-950/30 hover:text-green-300"
              onClick={handleRun}
              disabled={isRunning || isAnalyzing}
            >
              {isRunning
                ? <><Square className="w-3 h-3 fill-current" /> RUNNING...</>
                : <><Play className="w-3.5 h-3.5 fill-current" /> RUN</>}
            </Button>
          )}

          <Button
            size="sm"
            className="h-7 px-3 font-mono text-xs gap-1.5 bg-primary hover:bg-primary/90"
            onClick={handleAnalyze}
            disabled={isAnalyzing || isRunning || !code.trim()}
          >
            {isAnalyzing
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> ANALYZING...</>
              : <><ShieldAlert className="w-3.5 h-3.5" /> ANALYZE</>}
          </Button>
        </div>
      </div>

      {/* ── Main split ────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left — Editor + Terminal */}
        <div className="flex flex-col w-[58%] border-r border-border overflow-hidden">

          {/* Tab bar / file name */}
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#0d1117] border-b border-border/50 shrink-0">
            <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
              <div className="flex gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
                <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/60" />
                <div className="w-2.5 h-2.5 rounded-full bg-green-500/60" />
              </div>
              <span className="ml-1.5 px-3 py-0.5 bg-[#161b22] rounded-t border-t border-x border-border/50 -mb-1.5 text-foreground/70">
                {fileName}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isRunnable
                ? <span className="text-[9px] font-mono text-green-500/70 uppercase tracking-widest">● Runnable</span>
                : <span className="text-[9px] font-mono text-muted-foreground/40 uppercase tracking-widest">Analysis only</span>
              }
            </div>
          </div>

          {/* Monaco */}
          <div className="flex-1 overflow-hidden">
            <Editor
              height="100%"
              language={language}
              value={code}
              onChange={(val) => { setCode(val || ""); setHasEdited(true); }}
              onMount={handleEditorMount}
              options={{
                fontSize: 13,
                fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Menlo, monospace",
                fontLigatures: true,
                lineNumbers: "on",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                wordWrap: "on",
                automaticLayout: true,
                tabSize: 2,
                renderWhitespace: "boundary",
                bracketPairColorization: { enabled: true },
                cursorBlinking: "phase",
                cursorSmoothCaretAnimation: "on",
                smoothScrolling: true,
                padding: { top: 16, bottom: 16 },
                scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
                overviewRulerLanes: 0,
                renderLineHighlight: "gutter",
                quickSuggestions: true,
                parameterHints: { enabled: true },
                suggest: { showIcons: false },
              }}
              theme="vs-dark"
            />
          </div>

          {/* ── Terminal panel ──────────────────────────────────── */}
          <div className="h-48 border-t border-border flex flex-col bg-[#0d1117] shrink-0">
            <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50 shrink-0">
              <Terminal className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Terminal</span>
              {runOutput && (
                <div className="flex items-center gap-2 ml-2">
                  {runOutput.exitCode === 0
                    ? <CheckCircle2 className="w-3 h-3 text-green-500" />
                    : <XCircle className="w-3 h-3 text-red-500" />}
                  <span className="font-mono text-[9px] text-muted-foreground">
                    exit {runOutput.exitCode}
                  </span>
                  <Clock className="w-3 h-3 text-muted-foreground/40 ml-1" />
                  <span className="font-mono text-[9px] text-muted-foreground/40">{runOutput.elapsed}ms</span>
                </div>
              )}
              {(runOutput || runError) && (
                <button
                  className="ml-auto text-muted-foreground/40 hover:text-muted-foreground"
                  onClick={() => { setRunOutput(null); setRunError(null); }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>

            <div
              ref={terminalRef}
              className="flex-1 overflow-y-auto p-3 font-mono text-xs leading-relaxed"
            >
              {!runOutput && !runError && !isRunning && (
                <div className="text-muted-foreground/30 select-none">
                  {isRunnable
                    ? <span>$ <span className="opacity-50">click RUN to execute · Ctrl+Enter</span></span>
                    : <span className="text-muted-foreground/20">This language cannot be executed — use ANALYZE instead.</span>}
                </div>
              )}

              {isRunning && (
                <div className="flex items-center gap-2 text-green-500/70">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Compiling and running...</span>
                </div>
              )}

              {runError && (
                <div className="text-red-400">
                  <span className="text-red-500/60">error: </span>{runError}
                </div>
              )}

              {runOutput && (
                <div className="space-y-1">
                  <div className="text-muted-foreground/40 text-[10px] mb-2 uppercase tracking-widest">
                    {runOutput.language} · {runOutput.elapsed}ms
                  </div>
                  {runOutput.stdout && (
                    <pre className="whitespace-pre-wrap text-green-300/90">{runOutput.stdout}</pre>
                  )}
                  {runOutput.stderr && (
                    <pre className="whitespace-pre-wrap text-red-400/80 mt-1">
                      <span className="text-red-500/50">stderr: </span>{runOutput.stderr}
                    </pre>
                  )}
                  {!runOutput.stdout && !runOutput.stderr && (
                    <span className="text-muted-foreground/40">(no output)</span>
                  )}
                  {runOutput.signal && (
                    <div className="text-yellow-500/70 mt-1">killed by signal: {runOutput.signal}</div>
                  )}
                  <div className="text-muted-foreground/30 mt-2 text-[10px]">
                    ── Process exited with code {runOutput.exitCode} ──
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right — Analysis / Output tabs */}
        <div className="flex flex-col w-[42%] overflow-hidden bg-card">
          <div className="flex items-center border-b border-border shrink-0 bg-card">
            <button
              onClick={() => setRightTab("analysis")}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-[10px] font-mono uppercase tracking-widest border-b-2 transition-colors ${
                rightTab === "analysis"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {selectedMode?.icon}
              Analysis
              {finalContent && <span className="w-1.5 h-1.5 rounded-full bg-primary/60 ml-1" />}
            </button>
            <button
              onClick={() => setRightTab("output")}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-[10px] font-mono uppercase tracking-widest border-b-2 transition-colors ${
                rightTab === "output"
                  ? "border-green-500 text-green-400"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Output
              {runOutput && <span className={`w-1.5 h-1.5 rounded-full ml-1 ${runOutput.exitCode === 0 ? "bg-green-500/60" : "bg-red-500/60"}`} />}
            </button>

            {activeConvId && (
              <button
                className="ml-auto mr-3 flex items-center gap-1 text-[10px] font-mono text-primary hover:underline"
                onClick={() => setLocation(`/conversations/${activeConvId}`)}
              >
                Open in chat <ChevronRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Analysis tab */}
          {rightTab === "analysis" && (
            <div className="flex-1 overflow-y-auto p-4" ref={resultsRef}>
              {!displayContent && !isAnalyzing && (
                <div className="h-full flex flex-col items-center justify-center text-center">
                  <div className="border border-dashed border-border rounded-lg p-8 max-w-sm">
                    <ShieldAlert className="w-10 h-10 mx-auto mb-4 text-muted-foreground opacity-20" />
                    <p className="font-mono text-xs text-muted-foreground uppercase tracking-widest mb-2">
                      Security Analyzer
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground/50 mb-6">
                      Select a mode and click ANALYZE to scan your code for vulnerabilities.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {MODES.map(m => (
                        <button
                          key={m.value}
                          onClick={() => setMode(m.value)}
                          className={`flex items-center gap-1.5 px-2 py-2 rounded border text-[10px] font-mono transition-colors ${
                            mode === m.value
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground"
                          }`}
                        >
                          {m.icon} {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {isAnalyzing && !displayContent && (
                <div className="flex flex-col items-center justify-center h-32 gap-3">
                  <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span className="uppercase tracking-widest">Scanning for vulnerabilities...</span>
                  </div>
                  <div className="flex gap-1">
                    {[0, 1, 2].map(i => (
                      <div key={i} className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"
                        style={{ animationDelay: `${i * 150}ms` }} />
                    ))}
                  </div>
                </div>
              )}

              {displayContent && (
                <div className="text-sm">
                  {mode === "security-score" && activeConvId && finalContent && (
                    <SecurityScoreDisplay conversationId={activeConvId} />
                  )}
                  <Markdown content={displayContent} />
                  {isAnalyzing && (
                    <span className="inline-block w-2 h-4 bg-primary animate-pulse align-middle ml-0.5" />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Output tab */}
          {rightTab === "output" && (
            <div className="flex-1 overflow-y-auto p-4 font-mono text-xs bg-[#0d1117]">
              {!runOutput && !runError && !isRunning && (
                <div className="h-full flex flex-col items-center justify-center text-center">
                  <Terminal className="w-8 h-8 mx-auto mb-3 text-muted-foreground opacity-20" />
                  <p className="font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
                    {isRunnable ? "Click RUN to execute your code" : "This language cannot be executed"}
                  </p>
                </div>
              )}

              {isRunning && (
                <div className="flex items-center gap-2 text-green-500/70">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Compiling and executing...
                </div>
              )}

              {runError && (
                <div className="text-red-400">
                  <div className="text-red-500/60 mb-1 uppercase text-[10px]">Execution Error</div>
                  {runError}
                </div>
              )}

              {runOutput && (
                <div>
                  <div className="flex items-center gap-3 mb-3 text-[10px] text-muted-foreground/50 uppercase tracking-widest border-b border-border/30 pb-2">
                    <span>{runOutput.language}</span>
                    <span>·</span>
                    <span>{runOutput.elapsed}ms</span>
                    <span>·</span>
                    <span className={runOutput.exitCode === 0 ? "text-green-500" : "text-red-500"}>
                      exit {runOutput.exitCode}
                    </span>
                  </div>

                  {runOutput.stdout ? (
                    <pre className="whitespace-pre-wrap text-green-300/90 leading-relaxed">{runOutput.stdout}</pre>
                  ) : (
                    <span className="text-muted-foreground/30">(no stdout)</span>
                  )}

                  {runOutput.stderr && (
                    <div className="mt-3 pt-3 border-t border-border/30">
                      <div className="text-[10px] text-red-500/50 uppercase tracking-widest mb-1">stderr</div>
                      <pre className="whitespace-pre-wrap text-red-400/80 leading-relaxed">{runOutput.stderr}</pre>
                    </div>
                  )}

                  <div className="mt-4 text-muted-foreground/20 text-[10px]">
                    ── process exited with code {runOutput.exitCode} ──
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
