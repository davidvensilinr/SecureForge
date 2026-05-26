import { useState, useRef, useCallback } from "react";
import Editor, { type Monaco } from "@monaco-editor/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateConversation, getListConversationsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Markdown } from "@/components/Markdown";
import { SecurityScoreDisplay } from "@/components/SecurityScoreDisplay";
import FileExplorer from "@/components/FileExplorer";
import { useFileSystem } from "@/hooks/useFileSystem";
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
  X,
  PanelLeftClose,
  PanelLeft,
} from "lucide-react";
import { useLocation } from "wouter";

const CODAPI_MAP: Record<string, string> = {
  javascript: "node", typescript: "typescript", python: "python", java: "java",
  go: "go", rust: "rust", php: "php", ruby: "ruby", c: "c", cpp: "cpp",
  csharp: "csharp", shell: "sh",
};

const RUNNABLE = new Set(Object.keys(CODAPI_MAP));

const MODES = [
  { value: "static-analysis", label: "Static Analysis", icon: <TerminalSquare className="w-3.5 h-3.5" /> },
  { value: "security-score",  label: "Security Score",  icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { value: "attack-results",  label: "Attack Results",  icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  { value: "general",         label: "General Review",  icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];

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
  const fs = useFileSystem();
  const [mode, setMode]                 = useState("static-analysis");
  const [isAnalyzing, setIsAnalyzing]   = useState(false);
  const [isRunning, setIsRunning]       = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [finalContent, setFinalContent]         = useState("");
  const [activeConvId, setActiveConvId]         = useState<number | null>(null);
  const [copied, setCopied]             = useState(false);
  const [runOutput, setRunOutput]       = useState<RunOutput | null>(null);
  const [runError, setRunError]         = useState<string | null>(null);
  const [rightTab, setRightTab]         = useState<RightTab>("analysis");
  const [showExplorer, setShowExplorer] = useState(true);
  const resultsRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

  const createConversation = useCreateConversation();

  // ─── Interactive Terminal States ────────────────────────────────
  const [currentPath, setCurrentPath] = useState<string[]>([]);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    "SecureForge Virtual Bash v2.0 - Client Sandbox Running",
    "Interact with the virtual filesystem. Type 'help' to see list of commands.",
    ""
  ]);
  const [termInput, setTermInput] = useState("");
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);

  // Resolves a path array to a list of nodes in that folder. If path is empty, returns root level nodes.
  const resolveDir = useCallback((pathStr: string[], tree: any[]): any[] | null => {
    let currentTree = tree;
    for (const folderName of pathStr) {
      const folder = currentTree.find((n: any) => n.name === folderName && n.type === "folder");
      if (!folder || !folder.children) return null;
      currentTree = folder.children;
    }
    return currentTree;
  }, []);

  const activeFile = fs.activeFile;
  const code = activeFile?.content || "";
  const language = activeFile?.language || "plaintext";
  const isRunnable = RUNNABLE.has(language);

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
    const sandbox = CODAPI_MAP[language];
    if (!sandbox) return;

    setIsRunning(true);
    setRightTab("output");
    const start = Date.now();
    const promptPath = currentPath.length > 0 ? `/${currentPath.join("/")}` : "";
    setTerminalLogs(prev => [...prev, `secureforge@sandbox:${promptPath || "/"}$ run ${activeFile?.name || ""}`]);

    try {
      const codapiUrl = import.meta.env.VITE_CODAPI_URL || "https://api.codapi.org/v1/exec";
      const res = await fetch(codapiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sandbox, command: "run", files: { "": code } }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => res.statusText);
        setTerminalLogs(prev => [...prev, `Execution service error (${res.status}): ${body}`]);
        return;
      }

      const data = await res.json();
      if (data.stdout) setTerminalLogs(prev => [...prev, data.stdout]);
      if (data.stderr) setTerminalLogs(prev => [...prev, `stderr: ${data.stderr}`]);
      if (!data.stdout && !data.stderr) {
        setTerminalLogs(prev => [...prev, "(process exited with no output)"]);
      }
    } catch {
      setTerminalLogs(prev => [...prev, "Could not reach the execution service. Check your internet connection."]);
    } finally {
      setIsRunning(false);
      setTimeout(() => {
        if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
      }, 50);
    }
  }, [code, language, isRunning, activeFile, currentPath]);

  const executeCommand = useCallback(async (cmdStr: string) => {
    const trimmed = cmdStr.trim();
    if (!trimmed) return;

    const promptPath = currentPath.length > 0 ? `/${currentPath.join("/")}` : "";
    setTerminalLogs(prev => [...prev, `secureforge@sandbox:${promptPath || "/"}$ ${cmdStr}`]);
    setCommandHistory(prev => [...prev, cmdStr]);
    setHistoryIndex(null);

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    const getContentsInCurrentDir = () => {
      return resolveDir(currentPath, fs.files) || [];
    };

    switch (cmd) {
      case "help":
        setTerminalLogs(prev => [
          ...prev,
          "Available Commands:",
          "  help                     Show this help menu",
          "  clear                    Clear the terminal output",
          "  ls                       List files and folders in current directory",
          "  pwd                      Print current working directory path",
          "  cd <dir>                 Change directory (e.g. cd src, cd .., cd /)",
          "  cat <file>               Display file contents (e.g. cat App.tsx)",
          "  mkdir <name>             Create a new directory",
          "  touch <name>             Create a new empty file",
          "  rm <name>                Delete a file or directory",
          "  python <file>            Run a Python script file",
          "  node <file>              Run a JavaScript file",
          "  run <file>               Run any supported file"
        ]);
        break;
      case "clear":
        setTerminalLogs([]);
        break;
      case "pwd":
        setTerminalLogs(prev => [...prev, promptPath || "/"]);
        break;
      case "ls": {
        const currentFiles = getContentsInCurrentDir();
        if (currentFiles.length === 0) break;
        const list = currentFiles.map(f => {
          if (f.type === "folder") return `${f.name}/`;
          return f.name;
        });
        setTerminalLogs(prev => [...prev, list.join("    ")]);
        break;
      }
      case "cd": {
        const target = args[0];
        if (!target || target === "~" || target === "/") {
          setCurrentPath([]);
          break;
        }
        if (target === "..") {
          if (currentPath.length > 0) {
            setCurrentPath(prev => prev.slice(0, -1));
          }
          break;
        }

        const subdirs = target.split("/").filter(Boolean);
        let tempPath = [...currentPath];
        let error = false;

        for (const dir of subdirs) {
          if (dir === "..") {
            if (tempPath.length > 0) tempPath.pop();
          } else {
            const contents = resolveDir(tempPath, fs.files);
            const found = contents?.find(n => n.name === dir && n.type === "folder");
            if (found) {
              tempPath.push(dir);
            } else {
              error = true;
              break;
            }
          }
        }

        if (error) {
          setTerminalLogs(prev => [...prev, `cd: no such file or directory: ${target}`]);
        } else {
          setCurrentPath(tempPath);
        }
        break;
      }
      case "cat": {
        const filename = args[0];
        if (!filename) {
          setTerminalLogs(prev => [...prev, "usage: cat <filename>"]);
          break;
        }
        const currentFiles = getContentsInCurrentDir();
        const file = currentFiles.find(n => n.name === filename && n.type === "file");
        if (file) {
          setTerminalLogs(prev => [...prev, file.content || "(empty file)"]);
        } else {
          setTerminalLogs(prev => [...prev, `cat: ${filename}: No such file`]);
        }
        break;
      }
      case "mkdir": {
        const name = args[0];
        if (!name) {
          setTerminalLogs(prev => [...prev, "usage: mkdir <dirname>"]);
          break;
        }
        const currentFiles = getContentsInCurrentDir();
        if (currentFiles.some(n => n.name === name)) {
          setTerminalLogs(prev => [...prev, `mkdir: cannot create directory '${name}': File exists`]);
          break;
        }
        let parentId: string | null = null;
        if (currentPath.length > 0) {
          let curTree = fs.files;
          for (const dirName of currentPath) {
            const folder = curTree.find(n => n.name === dirName && n.type === "folder");
            if (folder) {
              parentId = folder.id;
              curTree = folder.children || [];
            }
          }
        }
        fs.createItem(parentId, name, "folder");
        break;
      }
      case "touch": {
        const name = args[0];
        if (!name) {
          setTerminalLogs(prev => [...prev, "usage: touch <filename>"]);
          break;
        }
        const currentFiles = getContentsInCurrentDir();
        if (currentFiles.some(n => n.name === name)) {
          break;
        }
        let parentId: string | null = null;
        if (currentPath.length > 0) {
          let curTree = fs.files;
          for (const dirName of currentPath) {
            const folder = curTree.find(n => n.name === dirName && n.type === "folder");
            if (folder) {
              parentId = folder.id;
              curTree = folder.children || [];
            }
          }
        }
        fs.createItem(parentId, name, "file");
        break;
      }
      case "rm": {
        const name = args[0];
        if (!name) {
          setTerminalLogs(prev => [...prev, "usage: rm <name>"]);
          break;
        }
        const currentFiles = getContentsInCurrentDir();
        const targetNode = currentFiles.find(n => n.name === name);
        if (targetNode) {
          fs.deleteItem(targetNode.id);
        } else {
          setTerminalLogs(prev => [...prev, `rm: ${name}: No such file or directory`]);
        }
        break;
      }
      case "python":
      case "node":
      case "run": {
        const filename = args[0];
        if (!filename) {
          setTerminalLogs(prev => [...prev, `usage: ${cmd} <filename>`]);
          break;
        }
        const currentFiles = getContentsInCurrentDir();
        const file = currentFiles.find(n => n.name === filename && n.type === "file");
        if (!file) {
          setTerminalLogs(prev => [...prev, `run: ${filename}: No such file`]);
          break;
        }
        const codeText = file.content || "";
        const lang = file.language || "plaintext";
        const sandbox = CODAPI_MAP[lang];
        if (!sandbox) {
          setTerminalLogs(prev => [...prev, `run: execution not supported for language '${lang}'`]);
          break;
        }

        setTerminalLogs(prev => [...prev, `Compiling and executing ${filename}...`]);
        try {
          const codapiUrl = import.meta.env.VITE_CODAPI_URL || "https://api.codapi.org/v1/exec";
          const res = await fetch(codapiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sandbox, command: "run", files: { "": codeText } }),
          });

          if (!res.ok) {
            const body = await res.text().catch(() => res.statusText);
            setTerminalLogs(prev => [...prev, `Execution error (${res.status}): ${body}`]);
            break;
          }

          const data = await res.json();
          if (data.stdout) setTerminalLogs(prev => [...prev, data.stdout]);
          if (data.stderr) setTerminalLogs(prev => [...prev, `stderr: ${data.stderr}`]);
          if (!data.stdout && !data.stderr) {
            setTerminalLogs(prev => [...prev, "(process exited with no output)"]);
          }
        } catch {
          setTerminalLogs(prev => [...prev, "Execution error: Could not reach the execution service."]);
        }
        break;
      }
      default:
        setTerminalLogs(prev => [...prev, `sh: command not found: ${cmd}`]);
    }

    setTimeout(() => {
      if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }, 50);
  }, [currentPath, fs, resolveDir]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      executeCommand(termInput);
      setTermInput("");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (commandHistory.length === 0) return;
      const nextIdx = historyIndex === null ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIdx);
      setTermInput(commandHistory[nextIdx]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (commandHistory.length === 0 || historyIndex === null) return;
      const nextIdx = historyIndex + 1;
      if (nextIdx >= commandHistory.length) {
        setHistoryIndex(null);
        setTermInput("");
      } else {
        setHistoryIndex(nextIdx);
        setTermInput(commandHistory[nextIdx]);
      }
    }
  }, [termInput, commandHistory, historyIndex, executeCommand]);

  const handleAnalyze = useCallback(async () => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setStreamingContent("");
    setFinalContent("");
    setRightTab("analysis");

    // Collect all project code for analysis
    const allCode = fs.getAllCode();
    const selectedMode = mode as "static-analysis" | "attack-results" | "security-score" | "url-scan" | "general";

    const modePrompts: Record<string, string> = {
      "static-analysis": `Analyze the following project for security vulnerabilities:\n\n\`\`\`\n${allCode}\n\`\`\``,
      "security-score":  `Score the security of the following project:\n\n\`\`\`\n${allCode}\n\`\`\``,
      "attack-results":  `The following are results/code from security testing. Explain each finding:\n\n\`\`\`\n${allCode}\n\`\`\``,
      "general":         `Please provide a security review of the following project:\n\n\`\`\`\n${allCode}\n\`\`\``,
    };

    const message = modePrompts[mode] ?? modePrompts["general"]!;
    const title = `Project Scan — ${MODES.find(m => m.value === mode)?.label || mode}`;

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
        setFinalContent(`**Error:** ${(err as { error?: string }).error || "Failed to analyze."}`);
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
  }, [code, language, mode, isAnalyzing, createConversation, queryClient, fs]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayContent = streamingContent || finalContent;
  const selectedMode   = MODES.find(m => m.value === mode);

  return (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden">

      {/* ── Toolbar ───────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border bg-card shrink-0 z-10 flex-wrap">
        <div className="flex items-center gap-2">
          <button onClick={() => setShowExplorer(!showExplorer)} className="text-muted-foreground hover:text-foreground" title={showExplorer ? "Hide Explorer" : "Show Explorer"}>
            {showExplorer ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeft className="w-4 h-4" />}
          </button>
          <Code2 className="w-4 h-4 text-primary" />
          <span className="font-mono text-xs font-bold tracking-widest uppercase text-primary">IDE</span>
        </div>

        <div className="h-4 w-px bg-border mx-1" />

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
            disabled={isAnalyzing || isRunning}
          >
            {isAnalyzing
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> ANALYZING...</>
              : <><ShieldAlert className="w-3.5 h-3.5" /> ANALYZE ALL</>}
          </Button>
        </div>
      </div>

      {/* ── Main split ────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* File Explorer Sidebar */}
        {showExplorer && (
          <div className="w-56 border-r border-border shrink-0 overflow-hidden">
            <FileExplorer
              files={fs.files}
              activeFileId={fs.activeFileId}
              expandedFolders={fs.expandedFolders}
              onFileClick={fs.openFile}
              onToggleFolder={fs.toggleFolder}
              onCreateItem={fs.createItem}
              onDeleteItem={fs.deleteItem}
              onRenameItem={fs.renameItem}
            />
          </div>
        )}

        {/* Left — Editor + Terminal */}
        <div className="flex flex-col flex-1 border-r border-border overflow-hidden">

          {/* Tab bar */}
          <div className="flex items-center bg-[#0d1117] border-b border-border/50 shrink-0 overflow-x-auto">
            {fs.openFileIds.map(fid => {
              const file = fs.findFile(fid);
              if (!file) return null;
              const isActive = fid === fs.activeFileId;
              return (
                <div
                  key={fid}
                  className={`group flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono cursor-pointer border-r border-border/30 shrink-0 transition-colors ${
                    isActive
                      ? "bg-[#161b22] text-foreground border-b-2 border-b-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-[#161b22]/50"
                  }`}
                  onClick={() => fs.openFile(fid)}
                >
                  <span>{file.name}</span>
                  <button
                    className="opacity-0 group-hover:opacity-100 hover:text-destructive p-0.5 rounded"
                    onClick={(e) => { e.stopPropagation(); fs.closeFile(fid); }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            {fs.openFileIds.length === 0 && (
              <div className="px-3 py-1.5 text-[10px] font-mono text-muted-foreground/40">No files open</div>
            )}
          </div>

          {/* Monaco */}
          <div className="flex-1 overflow-hidden">
            {activeFile ? (
              <Editor
                height="100%"
                language={language}
                value={code}
                onChange={(val) => fs.updateFileContent(fs.activeFileId, val || "")}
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
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-muted-foreground/30">
                <Code2 className="w-12 h-12 mb-4" />
                <p className="font-mono text-xs uppercase tracking-widest">Select a file to begin editing</p>
              </div>
            )}
          </div>

          {/* ── Terminal panel ──────────────────────────────────── */}
          <div className="h-44 border-t border-border flex flex-col bg-[#0d1117] shrink-0">
            <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50 shrink-0">
              <Terminal className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Terminal</span>
              {isRunning && (
                <div className="flex items-center gap-2 ml-2">
                  <Loader2 className="w-3 h-3 animate-spin text-green-500" />
                  <span className="font-mono text-[9px] text-muted-foreground">running...</span>
                </div>
              )}
              {terminalLogs.length > 0 && (
                <button
                  className="ml-auto text-muted-foreground/40 hover:text-muted-foreground"
                  onClick={() => setTerminalLogs([])}
                  title="Clear Terminal"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              ref={terminalRef}
              className="flex-1 overflow-y-auto p-3 font-mono text-xs leading-relaxed select-text cursor-text custom-scrollbar"
              onClick={() => {
                const inputEl = document.getElementById("terminal-cmd-input");
                if (inputEl) inputEl.focus();
              }}
            >
              {terminalLogs.map((log, index) => (
                <div key={index} className="whitespace-pre-wrap">
                  {log}
                </div>
              ))}

              <div className="flex items-center gap-1.5 mt-1 font-mono text-xs">
                <span className="shrink-0 text-blue-400 font-bold select-none">
                  secureforge@sandbox:{currentPath.length > 0 ? `/${currentPath.join("/")}` : ""}$
                </span>
                <input
                  id="terminal-cmd-input"
                  type="text"
                  value={termInput}
                  onChange={(e) => setTermInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="flex-1 bg-transparent border-none outline-none text-foreground font-mono text-xs p-0 focus:ring-0 focus:border-none focus:outline-none"
                  placeholder="type 'help' for commands..."
                  autoComplete="off"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right — Analysis / Output tabs */}
        <div className="flex flex-col w-[36%] overflow-hidden bg-card">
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
                      Project Analyzer
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground/50 mb-6">
                      Click ANALYZE ALL to scan your entire project for vulnerabilities across all files.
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
                    <span className="uppercase tracking-widest">Scanning project for vulnerabilities...</span>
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
            <div className="flex-1 overflow-y-auto p-4 font-mono text-xs bg-[#0d1117] custom-scrollbar">
              {terminalLogs.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center">
                  <Terminal className="w-8 h-8 mx-auto mb-3 text-muted-foreground opacity-20" />
                  <p className="font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
                    Terminal output is empty. Use the interactive shell below.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {terminalLogs.map((log, index) => (
                    <div key={index} className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                      {log}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
