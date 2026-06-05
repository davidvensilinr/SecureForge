import { Router, type IRouter } from "express";
import { exec } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { logger } from "../lib/logger";

const router: IRouter = Router();

interface VirtualFile {
  id: string;
  name: string;
  type: "file" | "folder";
  language?: string;
  content?: string;
  children?: VirtualFile[];
  parentId?: string;
}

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

// Check if a file extension is likely text/code
const TEXT_EXTENSIONS = new Set([
  "js", "jsx", "ts", "tsx", "py", "java", "go", "rs", "php", "rb", "c",
  "cpp", "cs", "sh", "sql", "yml", "yaml", "json", "xml", "html", "css",
  "md", "txt", "env", "dockerfile", "ini", "conf", "config"
]);

function isTextFile(filename: string): boolean {
  if (filename.toLowerCase() === "dockerfile" || filename.toLowerCase() === "makefile" || filename.startsWith(".")) {
    return true;
  }
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  return TEXT_EXTENSIONS.has(ext);
}

// Folders to ignore entirely
const IGNORE_DIRECTORIES = new Set([
  ".git", "node_modules", "dist", "build", "bin", "obj",
  "vendor", "target", ".idea", ".vscode", "venv", ".next"
]);

router.post("/repo/clone", async (req, res): Promise<void> => {
  const { repoUrl } = req.body;
  if (!repoUrl) {
    res.status(400).json({ error: "Repository URL is required" });
    return;
  }

  // Validate Git URL format (http/https only)
  try {
    const parsedUrl = new URL(repoUrl);
    if (!parsedUrl.protocol.startsWith("http")) {
      throw new Error();
    }
  } catch (err) {
    res.status(400).json({ error: "Invalid repository URL. Only HTTP/HTTPS Git links are supported." });
    return;
  }

  let tempDir = "";
  let idCounter = 200;
  const genId = () => `g${idCounter++}`;

  try {
    // Generate secure unique path in temp or local work dir
    const rand = crypto.randomBytes(8).toString("hex");
    const workspaceRoot = path.resolve(process.cwd());
    // Create an ephemeral temporary directory in workspace path for cloning
    const tempParent = path.join(workspaceRoot, "temp_clones");
    if (!fs.existsSync(tempParent)) {
      fs.mkdirSync(tempParent, { recursive: true });
    }
    tempDir = path.join(tempParent, `repo_${rand}`);

    logger.info(`Cloning repo ${repoUrl} to ${tempDir}`);

    // Clone the repo using git CLI with depth=1
    await new Promise<void>((resolve, reject) => {
      exec(
        `git clone --depth 1 "${repoUrl}" "${tempDir}"`,
        { timeout: 15000 },
        (error, stdout, stderr) => {
          if (error) {
            logger.error(`Git clone error: ${stderr || error.message}`);
            reject(new Error("Failed to clone repository. Ensure it is public and accessible."));
          } else {
            resolve();
          }
        }
      );
    });

    let totalCodeSize = 0;
    const maxCodeSize = 150 * 1024; // 150KB limit for LLM context
    const maxFileSize = 50 * 1024;  // 50KB limit per file

    const combinedCodeParts: string[] = [];

    // Traverse directory recursively to build VirtualFile tree
    function traverse(currentPath: string, parentId?: string): VirtualFile[] {
      const items: VirtualFile[] = [];
      let dirents: fs.Dirent[] = [];
      
      try {
        dirents = fs.readdirSync(currentPath, { withFileTypes: true });
      } catch (err) {
        logger.error(`Error reading directory: ${currentPath}`);
        return [];
      }

      for (const dirent of dirents) {
        const fullPath = path.join(currentPath, dirent.name);
        const relativePath = path.relative(tempDir, fullPath).replace(/\\/g, "/");

        if (dirent.isDirectory()) {
          if (IGNORE_DIRECTORIES.has(dirent.name)) continue;

          const folderId = genId();
          const children = traverse(fullPath, folderId);
          // Only add folder if it has kids or was created
          items.push({
            id: folderId,
            name: dirent.name,
            type: "folder",
            parentId,
            children
          });
        } else if (dirent.isFile()) {
          if (!isTextFile(dirent.name)) continue;

          let stats: fs.Stats;
          try {
            stats = fs.statSync(fullPath);
          } catch {
            continue;
          }

          if (stats.size > maxFileSize) {
            // Skip overly large files
            continue;
          }

          try {
            const content = fs.readFileSync(fullPath, "utf-8");
            const fileId = genId();
            const lang = detectLanguage(dirent.name);

            items.push({
              id: fileId,
              name: dirent.name,
              type: "file",
              language: lang,
              parentId,
              content
            });

            // Accumulate code for static analysis up to the limits
            if (totalCodeSize + content.length <= maxCodeSize) {
              combinedCodeParts.push(`// ── ${relativePath} ──\n${content}`);
              totalCodeSize += content.length;
            }
          } catch (readErr) {
            // Ignore read errors
          }
        }
      }

      // Sort folders first, then files alphabetically
      return items.sort((a, b) => {
        if (a.type !== b.type) {
          return a.type === "folder" ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
    }

    const files = traverse(tempDir);
    const repoName = path.basename(repoUrl).replace(/\.git$/, "");

    res.json({
      repoName,
      files,
      combinedCode: combinedCodeParts.join("\n\n")
    });

  } catch (error: any) {
    logger.error(error, "Repo scanning failed");
    res.status(500).json({ error: error.message || "Failed to parse repository" });
  } finally {
    // Ensure cleanup of cloned files
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        logger.error(cleanupErr, `Cleanup failed for ${tempDir}`);
      }
    }
  }
});

export default router;
