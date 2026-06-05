import { useState, useCallback, useEffect } from "react";

export interface VirtualFile {
  id: string;
  name: string;
  type: "file" | "folder";
  language?: string;
  content?: string;
  children?: VirtualFile[];
  parentId?: string;
}

let _nextId = 1000;
const genId = () => `f${_nextId++}`;

// Detect language from file extension
function detectLanguage(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript",
    py: "python", java: "java", go: "go", rs: "rust", php: "php",
    rb: "ruby", c: "c", cpp: "cpp", cs: "csharp", sh: "shell",
    sql: "sql", yml: "yaml", yaml: "yaml", json: "json", xml: "xml",
    html: "html", css: "css", md: "markdown", txt: "plaintext",
  };
  return map[ext] || "plaintext";
}

// Default project structure
function createDefaultProject(): VirtualFile[] {
  return [
    {
      id: "root-src", name: "src", type: "folder", children: [
        {
          id: "src-components", name: "components", type: "folder", parentId: "root-src", children: [
            { id: "comp-header", name: "Header.tsx", type: "file", parentId: "src-components", language: "typescript", content: `import React from "react";\n\nexport function Header() {\n  return (\n    <header className="bg-gray-900 p-4">\n      <h1 className="text-white font-bold">My App</h1>\n    </header>\n  );\n}\n` },
            { id: "comp-auth", name: "AuthForm.tsx", type: "file", parentId: "src-components", language: "typescript", content: `import React, { useState } from "react";\n\nexport function AuthForm() {\n  const [password, setPassword] = useState("");\n\n  const handleSubmit = () => {\n    // WARNING: Sending password in URL query param\n    fetch(\`/api/login?password=\${password}\`);\n  };\n\n  return (\n    <form onSubmit={handleSubmit}>\n      <input\n        type="password"\n        value={password}\n        onChange={(e) => setPassword(e.target.value)}\n      />\n      <button type="submit">Login</button>\n    </form>\n  );\n}\n` },
          ]
        },
        {
          id: "src-utils", name: "utils", type: "folder", parentId: "root-src", children: [
            { id: "util-db", name: "database.ts", type: "file", parentId: "src-utils", language: "typescript", content: `// Database connection module\nconst DB_URL = "postgresql://admin:password123@localhost/production";\nconst SECRET_KEY = "sk-live-abc123xyz789";\n\nexport function query(sql: string) {\n  // WARNING: SQL string concatenation\n  const fullQuery = "SELECT * FROM users WHERE id = " + sql;\n  console.log("Executing:", fullQuery);\n  return fullQuery;\n}\n\nexport function hashPassword(password: string) {\n  // WARNING: Using MD5 for password hashing\n  return require("crypto").createHash("md5").update(password).digest("hex");\n}\n` },
            { id: "util-auth", name: "auth.ts", type: "file", parentId: "src-utils", language: "typescript", content: `import jwt from "jsonwebtoken";\n\nconst JWT_SECRET = "super-secret-key-123";\n\nexport function createToken(userId: string, role: string) {\n  // WARNING: Weak secret, sensitive data in payload\n  return jwt.sign(\n    { userId, role, password: "stored-for-convenience" },\n    JWT_SECRET,\n    { algorithm: "HS256" }\n  );\n}\n\nexport function verifyToken(token: string) {\n  try {\n    return jwt.verify(token, JWT_SECRET);\n  } catch {\n    return null;\n  }\n}\n` },
          ]
        },
        { id: "src-app", name: "App.tsx", type: "file", parentId: "root-src", language: "typescript", content: `import React from "react";\nimport { Header } from "./components/Header";\nimport { AuthForm } from "./components/AuthForm";\n\nfunction App() {\n  return (\n    <div>\n      <Header />\n      <main>\n        <AuthForm />\n      </main>\n    </div>\n  );\n}\n\nexport default App;\n` },
        { id: "src-index", name: "index.ts", type: "file", parentId: "root-src", language: "typescript", content: `import App from "./App";\n\n// Entry point\nconsole.log("Starting application...");\nconsole.log("Environment:", process.env.NODE_ENV);\n` },
      ]
    },
    {
      id: "root-config", name: "config", type: "folder", children: [
        { id: "cfg-env", name: ".env", type: "file", parentId: "root-config", language: "plaintext", content: `DATABASE_URL=postgresql://admin:password123@db.example.com:5432/production\nJWT_SECRET=super-secret-key-123\nAPI_KEY=sk-live-abc123xyz789\nAWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\nAWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY\n` },
        { id: "cfg-docker", name: "Dockerfile", type: "file", parentId: "root-config", language: "plaintext", content: `FROM node:18-alpine\nWORKDIR /app\n# WARNING: Running as root\nCOPY . .\nRUN npm install\nEXPOSE 3000\nCMD ["node", "src/index.ts"]\n` },
      ]
    },
    { id: "root-readme", name: "README.md", type: "file", language: "markdown", content: `# My Application\n\nThis is a sample project with intentional security vulnerabilities.\nUse SecureForge to scan and identify them!\n\n## Getting Started\n\n\`\`\`bash\nnpm install\nnpm start\n\`\`\`\n` },
    { id: "root-package", name: "package.json", type: "file", language: "json", content: `{\n  "name": "my-vulnerable-app",\n  "version": "1.0.0",\n  "dependencies": {\n    "express": "^4.17.0",\n    "jsonwebtoken": "^8.5.1",\n    "lodash": "4.17.20"\n  }\n}\n` },
  ];
}

// ─── Hook ─────────────────────────────────────────────────────────
export function useFileSystem() {
  const [files, setFiles] = useState<VirtualFile[]>(() => {
    const saved = sessionStorage.getItem("sf_workspace_files");
    return saved ? JSON.parse(saved) : createDefaultProject();
  });

  const [activeFileId, setActiveFileId] = useState<string>(() => {
    return sessionStorage.getItem("sf_workspace_active_id") || "util-db";
  });

  const [openFileIds, setOpenFileIds] = useState<string[]>(() => {
    const saved = sessionStorage.getItem("sf_workspace_open_ids");
    return saved ? JSON.parse(saved) : ["util-db"];
  });

  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => {
    const saved = sessionStorage.getItem("sf_workspace_expanded");
    return saved ? new Set(JSON.parse(saved)) : new Set(["root-src", "src-utils", "src-components", "root-config"]);
  });

  // Keep sessionStorage updated
  useEffect(() => {
    sessionStorage.setItem("sf_workspace_files", JSON.stringify(files));
  }, [files]);

  useEffect(() => {
    sessionStorage.setItem("sf_workspace_active_id", activeFileId);
  }, [activeFileId]);

  useEffect(() => {
    sessionStorage.setItem("sf_workspace_open_ids", JSON.stringify(openFileIds));
  }, [openFileIds]);

  useEffect(() => {
    sessionStorage.setItem("sf_workspace_expanded", JSON.stringify(Array.from(expandedFolders)));
  }, [expandedFolders]);

  // Find a file anywhere in the tree
  const findFile = useCallback((id: string, tree: VirtualFile[] = files): VirtualFile | null => {
    for (const node of tree) {
      if (node.id === id) return node;
      if (node.children) {
        const found = findFile(id, node.children);
        if (found) return found;
      }
    }
    return null;
  }, [files]);

  // Get the active file
  const activeFile = activeFileId ? findFile(activeFileId) : null;

  // Update file content
  const updateFileContent = useCallback((id: string, content: string) => {
    setFiles(prev => {
      const update = (tree: VirtualFile[]): VirtualFile[] =>
        tree.map(node => {
          if (node.id === id) return { ...node, content };
          if (node.children) return { ...node, children: update(node.children) };
          return node;
        });
      return update(prev);
    });
  }, []);

  // Toggle folder expanded/collapsed
  const toggleFolder = useCallback((id: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  // Open a file (add to tab bar and make active)
  const openFile = useCallback((id: string) => {
    const file = findFile(id);
    if (!file || file.type !== "file") return;
    setActiveFileId(id);
    setOpenFileIds(prev => prev.includes(id) ? prev : [...prev, id]);
  }, [findFile]);

  // Close a tab
  const closeFile = useCallback((id: string) => {
    setOpenFileIds(prev => {
      const next = prev.filter(fid => fid !== id);
      if (activeFileId === id) {
        setActiveFileId(next.length > 0 ? next[next.length - 1] : "");
      }
      return next;
    });
  }, [activeFileId]);

  // Create a new file or folder
  const createItem = useCallback((parentId: string | null, name: string, type: "file" | "folder") => {
    const id = genId();
    const newItem: VirtualFile = {
      id,
      name,
      type,
      parentId: parentId || undefined,
      ...(type === "file" ? { language: detectLanguage(name), content: "" } : { children: [] }),
    };

    setFiles(prev => {
      if (!parentId) return [...prev, newItem];
      const insert = (tree: VirtualFile[]): VirtualFile[] =>
        tree.map(node => {
          if (node.id === parentId && node.type === "folder") {
            return { ...node, children: [...(node.children || []), newItem] };
          }
          if (node.children) return { ...node, children: insert(node.children) };
          return node;
        });
      return insert(prev);
    });

    if (parentId) {
      setExpandedFolders(prev => new Set([...prev, parentId]));
    }
    if (type === "file") {
      openFile(id);
    }
    return id;
  }, [openFile]);

  // Delete a file or folder
  const deleteItem = useCallback((id: string) => {
    setFiles(prev => {
      const remove = (tree: VirtualFile[]): VirtualFile[] =>
        tree.filter(node => node.id !== id).map(node => {
          if (node.children) return { ...node, children: remove(node.children) };
          return node;
        });
      return remove(prev);
    });
    closeFile(id);
  }, [closeFile]);

  // Rename a file or folder
  const renameItem = useCallback((id: string, newName: string) => {
    setFiles(prev => {
      const rename = (tree: VirtualFile[]): VirtualFile[] =>
        tree.map(node => {
          if (node.id === id) {
            return {
              ...node,
              name: newName,
              ...(node.type === "file" ? { language: detectLanguage(newName) } : {}),
            };
          }
          if (node.children) return { ...node, children: rename(node.children) };
          return node;
        });
      return rename(prev);
    });
  }, []);

  // Collect all file contents for analysis
  const getAllCode = useCallback((): string => {
    const collect = (tree: VirtualFile[], path = ""): string[] => {
      const parts: string[] = [];
      for (const node of tree) {
        const fullPath = path ? `${path}/${node.name}` : node.name;
        if (node.type === "file" && node.content) {
          parts.push(`// ── ${fullPath} ──\n${node.content}`);
        }
        if (node.children) {
          parts.push(...collect(node.children, fullPath));
        }
      }
      return parts;
    };
    return collect(files).join("\n\n");
  }, [files]);

  // Load a complete external set of project files (e.g. from git repo scanner)
  const loadProjectFiles = useCallback((newFiles: VirtualFile[]) => {
    setFiles(newFiles);

    // Find the first file to open (preferably README.md, package.json, or any text file)
    let firstFileId = "";
    const findFirst = (tree: VirtualFile[]): boolean => {
      for (const node of tree) {
        if (node.type === "file") {
          firstFileId = node.id;
          if (node.name.toLowerCase() === "readme.md") return true; // priority
        }
      }
      for (const node of tree) {
        if (node.children && findFirst(node.children)) return true;
      }
      return firstFileId !== "";
    };
    findFirst(newFiles);

    if (firstFileId) {
      setActiveFileId(firstFileId);
      setOpenFileIds([firstFileId]);
    } else {
      setActiveFileId("");
      setOpenFileIds([]);
    }

    // Auto expand top-level folders
    const topFolders = newFiles.filter(n => n.type === "folder").map(n => n.id);
    setExpandedFolders(new Set(topFolders));
  }, []);

  return {
    files,
    activeFile,
    activeFileId,
    openFileIds,
    expandedFolders,
    findFile,
    openFile,
    closeFile,
    toggleFolder,
    updateFileContent,
    createItem,
    deleteItem,
    renameItem,
    getAllCode,
    loadProjectFiles,
  };
}
