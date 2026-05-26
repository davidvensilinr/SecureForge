import { useState, useRef, useEffect } from "react";
import { ChevronRight, ChevronDown, File, Folder, FolderOpen, Plus, FilePlus, FolderPlus, Trash2, Pencil, X, Check } from "lucide-react";
import type { VirtualFile } from "@/hooks/useFileSystem";

interface FileExplorerProps {
  files: VirtualFile[];
  activeFileId: string;
  expandedFolders: Set<string>;
  onFileClick: (id: string) => void;
  onToggleFolder: (id: string) => void;
  onCreateItem: (parentId: string | null, name: string, type: "file" | "folder") => void;
  onDeleteItem: (id: string) => void;
  onRenameItem: (id: string, newName: string) => void;
}

// File extension → icon color
function getFileColor(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    ts: "text-blue-400", tsx: "text-blue-400", js: "text-yellow-400", jsx: "text-yellow-400",
    py: "text-green-400", go: "text-cyan-400", rs: "text-orange-400", java: "text-red-400",
    json: "text-yellow-300", yml: "text-purple-400", yaml: "text-purple-400",
    md: "text-gray-400", env: "text-yellow-500", html: "text-orange-300", css: "text-blue-300",
    sh: "text-green-300", sql: "text-blue-300", xml: "text-orange-300",
  };
  return map[ext] || "text-muted-foreground";
}

export default function FileExplorer({
  files,
  activeFileId,
  expandedFolders,
  onFileClick,
  onToggleFolder,
  onCreateItem,
  onDeleteItem,
  onRenameItem,
}: FileExplorerProps) {
  const [creatingIn, setCreatingIn] = useState<{ parentId: string | null; type: "file" | "folder" } | null>(null);
  const [newItemName, setNewItemName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string; nodeType: "file" | "folder" } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (creatingIn && inputRef.current) inputRef.current.focus();
  }, [creatingIn]);

  useEffect(() => {
    if (renamingId && renameRef.current) renameRef.current.focus();
  }, [renamingId]);

  // Helper to find node recursively
  const findNodeById = (id: string, list: VirtualFile[]): VirtualFile | null => {
    for (const node of list) {
      if (node.id === id) return node;
      if (node.children) {
        const found = findNodeById(id, node.children);
        if (found) return found;
      }
    }
    return null;
  };

  // Close context menu on outside click
  useEffect(() => {
    const close = () => setContextMenu(null);
    if (contextMenu) document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [contextMenu]);

  const handleCreate = () => {
    if (!creatingIn || !newItemName.trim()) { setCreatingIn(null); return; }
    onCreateItem(creatingIn.parentId, newItemName.trim(), creatingIn.type);
    setCreatingIn(null);
    setNewItemName("");
  };

  const handleRename = () => {
    if (!renamingId || !renameValue.trim()) { setRenamingId(null); return; }
    onRenameItem(renamingId, renameValue.trim());
    setRenamingId(null);
    setRenameValue("");
  };

  const handleContextMenu = (e: React.MouseEvent, nodeId: string, nodeType: "file" | "folder") => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, nodeId, nodeType });
  };

  const renderTree = (nodes: VirtualFile[], depth = 0) => {
    const sorted = [...nodes].sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return sorted.map(node => {
      const isExpanded = expandedFolders.has(node.id);
      const isActive = node.id === activeFileId;
      const isRenaming = renamingId === node.id;

      return (
        <div key={node.id}>
          <div
            className={`group flex items-center gap-1 px-2 py-[3px] cursor-pointer text-xs font-mono select-none transition-colors rounded-sm mx-1 ${
              isActive && node.type === "file"
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
            }`}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
            onClick={() => {
              if (node.type === "folder") onToggleFolder(node.id);
              else onFileClick(node.id);
            }}
            onContextMenu={(e) => handleContextMenu(e, node.id, node.type)}
          >
            {node.type === "folder" ? (
              <>
                {isExpanded ? <ChevronDown className="w-3 h-3 shrink-0 opacity-50" /> : <ChevronRight className="w-3 h-3 shrink-0 opacity-50" />}
                {isExpanded ? <FolderOpen className="w-3.5 h-3.5 shrink-0 text-yellow-500/70" /> : <Folder className="w-3.5 h-3.5 shrink-0 text-yellow-500/50" />}
              </>
            ) : (
              <>
                <span className="w-3 shrink-0" />
                <File className={`w-3.5 h-3.5 shrink-0 ${getFileColor(node.name)}`} />
              </>
            )}

            {isRenaming ? (
              <input
                ref={renameRef}
                className="flex-1 bg-transparent border border-primary/50 rounded px-1 py-0 text-xs outline-none text-foreground"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleRename();
                  if (e.key === "Escape") setRenamingId(null);
                }}
                onBlur={handleRename}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span className="truncate flex-1">{node.name}</span>
            )}

            {/* Inline action buttons on hover */}
            {!isRenaming && (
              <div className="hidden group-hover:flex items-center gap-0.5 ml-auto shrink-0">
                {node.type === "folder" && (
                  <>
                    <button
                      className="p-0.5 rounded hover:bg-sidebar-accent"
                      title="New File"
                      onClick={(e) => { e.stopPropagation(); setCreatingIn({ parentId: node.id, type: "file" }); if (!isExpanded) onToggleFolder(node.id); }}
                    >
                      <FilePlus className="w-3 h-3" />
                    </button>
                    <button
                      className="p-0.5 rounded hover:bg-sidebar-accent"
                      title="New Folder"
                      onClick={(e) => { e.stopPropagation(); setCreatingIn({ parentId: node.id, type: "folder" }); if (!isExpanded) onToggleFolder(node.id); }}
                    >
                      <FolderPlus className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  className="p-0.5 rounded hover:bg-destructive/20 hover:text-destructive"
                  title="Delete"
                  onClick={(e) => { e.stopPropagation(); onDeleteItem(node.id); }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Render children if folder is expanded */}
          {node.type === "folder" && isExpanded && node.children && (
            <div>
              {renderTree(node.children, depth + 1)}
              {/* Inline create input */}
              {creatingIn?.parentId === node.id && (
                <div className="flex items-center gap-1 px-2 py-[3px] mx-1" style={{ paddingLeft: `${(depth + 1) * 14 + 8}px` }}>
                  {creatingIn.type === "folder" ? <Folder className="w-3.5 h-3.5 text-yellow-500/50 shrink-0" /> : <File className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                  <input
                    ref={inputRef}
                    className="flex-1 bg-transparent border border-primary/50 rounded px-1 py-0 text-xs font-mono outline-none text-foreground"
                    placeholder={creatingIn.type === "folder" ? "folder name" : "filename.ext"}
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreate();
                      if (e.key === "Escape") { setCreatingIn(null); setNewItemName(""); }
                    }}
                    onBlur={handleCreate}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <div className="h-full flex flex-col bg-sidebar text-sidebar-foreground select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/50 shrink-0">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Explorer</span>
        <div className="flex items-center gap-1">
          <button
            className="p-1 rounded hover:bg-sidebar-accent text-muted-foreground hover:text-foreground"
            title="New File"
            onClick={() => setCreatingIn({ parentId: null, type: "file" })}
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            className="p-1 rounded hover:bg-sidebar-accent text-muted-foreground hover:text-foreground"
            title="New Folder"
            onClick={() => setCreatingIn({ parentId: null, type: "folder" })}
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto py-1">
        {renderTree(files)}

        {/* Root-level create input */}
        {creatingIn?.parentId === null && (
          <div className="flex items-center gap-1 px-2 py-[3px] mx-1" style={{ paddingLeft: "8px" }}>
            {creatingIn.type === "folder" ? <Folder className="w-3.5 h-3.5 text-yellow-500/50 shrink-0" /> : <File className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
            <input
              ref={inputRef}
              className="flex-1 bg-transparent border border-primary/50 rounded px-1 py-0 text-xs font-mono outline-none text-foreground"
              placeholder={creatingIn.type === "folder" ? "folder name" : "filename.ext"}
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
                if (e.key === "Escape") { setCreatingIn(null); setNewItemName(""); }
              }}
              onBlur={handleCreate}
            />
          </div>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-popover border border-border rounded-md shadow-lg py-1 min-w-[160px] font-mono text-xs"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {contextMenu.nodeType === "folder" && (
            <>
              <button
                className="w-full text-left px-3 py-1.5 hover:bg-accent flex items-center gap-2"
                onClick={() => { setCreatingIn({ parentId: contextMenu.nodeId, type: "file" }); setContextMenu(null); }}
              >
                <FilePlus className="w-3.5 h-3.5" /> New File
              </button>
              <button
                className="w-full text-left px-3 py-1.5 hover:bg-accent flex items-center gap-2"
                onClick={() => { setCreatingIn({ parentId: contextMenu.nodeId, type: "folder" }); setContextMenu(null); }}
              >
                <FolderPlus className="w-3.5 h-3.5" /> New Folder
              </button>
              <div className="h-px bg-border my-1" />
            </>
          )}
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-accent flex items-center gap-2"
            onClick={() => {
              const node = findNodeById(contextMenu.nodeId, files);
              if (node) {
                setRenamingId(contextMenu.nodeId);
                setRenameValue(node.name);
              }
              setContextMenu(null);
            }}
          >
            <Pencil className="w-3.5 h-3.5" /> Rename
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-destructive/10 text-destructive flex items-center gap-2"
            onClick={() => { onDeleteItem(contextMenu.nodeId); setContextMenu(null); }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
