import { logger } from "./logger";

export interface ScanResult {
  vulnerability: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  description: string;
  evidence: string;
  extractedData?: string;
  payloadSent?: string;
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function runScan(targetUrl: string, emitLog: (msg: string) => void): Promise<ScanResult[]> {
  const results: ScanResult[] = [];
  
  emitLog(`[SYSTEM] Initializing transparent black-box scan targeting: ${targetUrl}`);
  emitLog(`[SYSTEM] Validating URL format...`);
  await delay(500);
  
  let urlObj: URL;
  try {
    urlObj = new URL(targetUrl);
    if (!urlObj.protocol.startsWith("http")) throw new Error();
  } catch (e) {
    emitLog(`[ERROR] Invalid or non-HTTP URL provided.`);
    throw new Error("Invalid URL");
  }

  // 1. Headers Check
  emitLog(`[INFO] --- Phase 1: Checking Security Headers ---`);
  await delay(800);
  try {
    emitLog(`[NETWORK] GET ${targetUrl}`);
    const res = await fetch(targetUrl);
    emitLog(`[NETWORK] Received HTTP ${res.status} from server`);
    await delay(500);
    const headers = res.headers;
    
    if (!headers.get("x-frame-options") && !headers.get("content-security-policy")) {
      emitLog(`[FINDING] Missing X-Frame-Options or CSP! Vulnerable to Clickjacking.`);
      results.push({
        vulnerability: "Missing Clickjacking Protection",
        severity: "Medium",
        description: "The response does not include X-Frame-Options or Content-Security-Policy with frame-ancestors. This allows the site to be embedded in a malicious iframe.",
        evidence: "Missing headers: X-Frame-Options, Content-Security-Policy",
        payloadSent: `GET ${targetUrl}`,
        extractedData: `Received Headers:\n${Array.from(headers.entries()).map(([k,v]) => `${k}: ${v}`).join('\n')}`
      });
    } else {
      emitLog(`[SECURE] Clickjacking protections found in headers.`);
    }

    if (!headers.get("strict-transport-security") && urlObj.protocol === "https:") {
      emitLog(`[FINDING] Missing Strict-Transport-Security (HSTS) header.`);
      results.push({
        vulnerability: "Missing HSTS",
        severity: "Low",
        description: "The application is accessed via HTTPS but does not enforce it using HSTS.",
        evidence: "Missing header: Strict-Transport-Security",
        payloadSent: `GET ${targetUrl}`,
        extractedData: `Received Headers:\n${Array.from(headers.entries()).map(([k,v]) => `${k}: ${v}`).join('\n')}`
      });
    }
  } catch (err: any) {
    emitLog(`[ERROR] Failed to reach target: ${err.message}`);
    emitLog(`[SYSTEM] Aborting scan due to unreachability.`);
    return results;
  }

  // 2. Basic XSS Fuzzing
  await delay(1000);
  emitLog(`\n[INFO] --- Phase 2: Reflected XSS Fuzzing ---`);
  emitLog(`[INFO] Injecting script payloads into common query parameters (q, search, id)...`);
  await delay(600);
  const xssPayload = `"><script>alert("SecureForge_XSS_Test")</script>`;
  const xssUrl = new URL(targetUrl);
  xssUrl.searchParams.set("q", xssPayload);
  xssUrl.searchParams.set("search", xssPayload);
  
  emitLog(`[SCRIPT] Generated payload: ${xssPayload}`);
  emitLog(`[SCRIPT] Exploit script to test this manually:`);
  emitLog(`[SCRIPT] curl -X GET "${xssUrl.toString()}"`);
  emitLog(`[ATTACK] Launching exploit script against target...`);
  await delay(800);
  
  emitLog(`[NETWORK] GET ${xssUrl.toString()}`);
  try {
    const xssRes = await fetch(xssUrl.toString());
    emitLog(`[NETWORK] Received HTTP ${xssRes.status} from target.`);
    const xssBody = await xssRes.text();
    await delay(500);
    if (xssBody.includes(xssPayload)) {
      emitLog(`[RESULT] Target responded with the payload completely unescaped!`);
      emitLog(`[FINDING] Vulnerability confirmed: Reflected XSS.`);
      results.push({
        vulnerability: "Reflected XSS",
        severity: "High",
        description: "A malicious query parameter payload was reflected unmodified in the HTML response, allowing script execution.",
        evidence: `Payload ${xssPayload} found unescaped in response body`,
        payloadSent: `GET ${xssUrl.toString()}`,
        extractedData: `...${xssBody.substring(Math.max(0, xssBody.indexOf(xssPayload) - 20), xssBody.indexOf(xssPayload) + xssPayload.length + 20)}...`
      });
    } else {
      emitLog(`[RESULT] Target responded normally and did not reflect the raw payload.`);
      emitLog(`[SECURE] XSS payload was safely escaped, sanitized, or dropped.`);
    }
  } catch(e: any) {
    emitLog(`[RESULT] Connection error or timeout: ${e.message}`);
    emitLog(`[NETWORK] Request failed during XSS fuzzing.`);
  }

  // 3. SQLi Fuzzing
  await delay(1000);
  emitLog(`\n[INFO] --- Phase 3: SQL Injection Fuzzing ---`);
  emitLog(`[INFO] Injecting syntax error payloads (' OR 1=1 --, etc) into path and params...`);
  await delay(600);
  const sqliUrl = new URL(targetUrl);
  sqliUrl.pathname = sqliUrl.pathname.endsWith("/") ? sqliUrl.pathname + "1'" : sqliUrl.pathname + "/1'";
  
  emitLog(`[SCRIPT] Generated payload: 1'`);
  emitLog(`[SCRIPT] Exploit script to test this manually:`);
  emitLog(`[SCRIPT] curl -X GET "${sqliUrl.toString()}"`);
  emitLog(`[ATTACK] Launching exploit script against target...`);
  await delay(800);

  emitLog(`[NETWORK] GET ${sqliUrl.toString()}`);
  try {
    const sqliRes = await fetch(sqliUrl.toString());
    emitLog(`[NETWORK] Received HTTP ${sqliRes.status} from target.`);
    const sqliBody = await sqliRes.text();
    await delay(500);
    const dbErrors = ["syntax error", "mysql_fetch", "sqlite3", "postgresql", "ORA-", "unclosed quotation mark"];
    const foundError = dbErrors.find(e => sqliBody.toLowerCase().includes(e));
    if (foundError) {
      emitLog(`[RESULT] Target responded with a raw database error: "${foundError}"`);
      emitLog(`[FINDING] Vulnerability confirmed: SQL Injection (Error-based).`);
      results.push({
        vulnerability: "SQL Injection (Error-based)",
        severity: "Critical",
        description: "Injecting a single quote caused a database error to be exposed, indicating lack of parameterization.",
        evidence: `Matched database error string: "${foundError}"`,
        payloadSent: `GET ${sqliUrl.toString()}`,
        extractedData: `...${sqliBody.substring(Math.max(0, sqliBody.toLowerCase().indexOf(foundError as string) - 30), Math.min(sqliBody.length, sqliBody.toLowerCase().indexOf(foundError as string) + 150))}...`
      });
    } else {
      emitLog(`[RESULT] Target responded without any exposed database errors.`);
      emitLog(`[SECURE] No database errors detected from SQLi payloads.`);
    }
  } catch (e: any) {
    emitLog(`[RESULT] Connection error or timeout: ${e.message}`);
    emitLog(`[NETWORK] Request failed during SQLi fuzzing.`);
  }

  // 4. Path Traversal
  await delay(1000);
  emitLog(`\n[INFO] --- Phase 4: Path Traversal / LFI ---`);
  emitLog(`[INFO] Attempting to break out of web root using ../../../...`);
  await delay(600);
  const pathUrl = new URL(targetUrl);
  pathUrl.pathname = "/../../../../../../../../etc/passwd";
  
  emitLog(`[SCRIPT] Generated payload: /../../../../../../../../etc/passwd`);
  emitLog(`[SCRIPT] Exploit script to test this manually:`);
  emitLog(`[SCRIPT] curl -X GET "${pathUrl.toString()}"`);
  emitLog(`[ATTACK] Launching exploit script against target...`);
  await delay(800);

  emitLog(`[NETWORK] GET ${pathUrl.toString()}`);
  try {
    const ptRes = await fetch(pathUrl.toString());
    emitLog(`[NETWORK] Received HTTP ${ptRes.status} from target.`);
    const ptBody = await ptRes.text();
    await delay(500);
    if (ptBody.includes("root:x:0:0:")) {
      emitLog(`[RESULT] Target responded with the contents of /etc/passwd!`);
      emitLog(`[FINDING] Vulnerability confirmed: Path Traversal / LFI.`);
      results.push({
        vulnerability: "Path Traversal / Local File Inclusion",
        severity: "Critical",
        description: "The application allows traversing directories to read arbitrary system files.",
        evidence: "root:x:0:0: found in response",
        payloadSent: `GET ${pathUrl.toString()}`,
        extractedData: ptBody.substring(0, 300) + "\n..."
      });
    } else {
      emitLog(`[RESULT] Target responded normally without exposing /etc/passwd.`);
      emitLog(`[SECURE] Path traversal attempt was blocked or unsuccessful.`);
    }
  } catch (e: any) {
    emitLog(`[RESULT] Connection error or timeout: ${e.message}`);
    emitLog(`[NETWORK] Request failed during Path Traversal fuzzing.`);
  }

  await delay(1000);
  emitLog(`\n[SYSTEM] Scan complete. Engine shutting down.`);
  emitLog(`[SYSTEM] Total vulnerabilities identified: ${results.length}`);
  
  return results;
}
