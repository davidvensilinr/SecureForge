import { Router, type IRouter } from "express";
import {
  CreateConversationBody,
  GetConversationParams,
  DeleteConversationParams,
  SendMessageParams,
  SendMessageBody,
  GetSecurityScoreParams,
} from "@workspace/api-zod";
import { getOpenAI, getModeSystemPrompt } from "../lib/openai";
import { logger } from "../lib/logger";

// ─── In-memory store (no DB required) ────────────────────────────────────────

interface Message {
  id: number;
  conversationId: number;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

interface Conversation {
  id: number;
  title: string;
  mode: string;
  createdAt: Date;
  updatedAt: Date;
}

let _convId = 1;
let _msgId = 1;
const conversations = new Map<number, Conversation>();
const messagesByConv = new Map<number, Message[]>();

function newConv(title: string, mode: string): Conversation {
  const conv: Conversation = {
    id: _convId++,
    title,
    mode,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  conversations.set(conv.id, conv);
  messagesByConv.set(conv.id, []);
  return conv;
}

function addMessage(conversationId: number, role: "user" | "assistant", content: string): Message {
  const msg: Message = { id: _msgId++, conversationId, role, content, createdAt: new Date() };
  messagesByConv.get(conversationId)!.push(msg);
  return msg;
}

function serializeConv(c: Conversation, msgCount = 0) {
  return {
    ...c,
    messageCount: msgCount,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

// ─── Router ───────────────────────────────────────────────────────────────────

const router: IRouter = Router();

router.get("/conversations", (_req, res): void => {
  const list = [...conversations.values()]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(c => serializeConv(c, messagesByConv.get(c.id)?.length ?? 0));
  res.json(list);
});

router.post("/conversations", (req, res): void => {
  const parsed = CreateConversationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const conv = newConv(parsed.data.title, parsed.data.mode);
  res.status(201).json(serializeConv(conv, 0));
});

router.get("/conversations/stats", (_req, res): void => {
  const byMode: Record<string, number> = {};
  for (const c of conversations.values()) {
    byMode[c.mode] = (byMode[c.mode] ?? 0) + 1;
  }
  const totalMessages = [...messagesByConv.values()].reduce((s, m) => s + m.length, 0);
  res.json({
    totalConversations: conversations.size,
    totalMessages,
    byMode: Object.entries(byMode).map(([mode, count]) => ({ mode, count })),
  });
});

router.get("/conversations/:id", (req, res): void => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetConversationParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const conv = conversations.get(params.data.id);
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const msgs = (messagesByConv.get(params.data.id) ?? []).map(m => ({
    ...m,
    createdAt: m.createdAt.toISOString(),
  }));

  res.json({ ...serializeConv(conv, msgs.length), messages: msgs });
});

router.delete("/conversations/:id", (req, res): void => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteConversationParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  if (!conversations.has(params.data.id)) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  conversations.delete(params.data.id);
  messagesByConv.delete(params.data.id);
  res.sendStatus(204);
});

router.post("/conversations/:id/messages", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = SendMessageParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const body = SendMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const conv = conversations.get(params.data.id);
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  // Save user message
  addMessage(params.data.id, "user", body.data.content);

  // Build chat history for context
  const history = (messagesByConv.get(params.data.id) ?? []).map(m => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  // Set up SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";

  try {
    const stream = await getOpenAI().chat.completions.create({
      model: "llama-3.3-70b-versatile",
      max_tokens: 8192,
      messages: [
        { role: "system", content: getModeSystemPrompt(conv.mode) },
        ...history,
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullResponse += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
  } catch (error: any) {
    logger.error(error, "AI generation failed");
    res.write(`data: ${JSON.stringify({ content: `\n\n**Error:** ${error.message || "Failed to generate AI response."}` })}\n\n`);
  }

  // Save assistant message
  addMessage(params.data.id, "assistant", fullResponse);

  // Update conversation timestamp
  conv.updatedAt = new Date();

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

router.get("/conversations/:id/score", (req, res): void => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetSecurityScoreParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const conv = conversations.get(params.data.id);
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const msgs = messagesByConv.get(params.data.id) ?? [];
  const lastAssistant = [...msgs].reverse().find(m => m.role === "assistant");

  if (!lastAssistant) {
    res.json({ overall: 0, auth: 0, inputValidation: 0, configuration: 0, dependencies: 0, topFixes: [] });
    return;
  }

  // Extract JSON score block from last assistant message
  const jsonMatch = lastAssistant.content.match(/```json\n([\s\S]*?)\n```/);
  if (jsonMatch) {
    try {
      const score = JSON.parse(jsonMatch[1]);
      res.json({
        overall: score.overall ?? 0,
        auth: score.auth ?? 0,
        inputValidation: score.inputValidation ?? 0,
        configuration: score.configuration ?? 0,
        dependencies: score.dependencies ?? 0,
        topFixes: score.topFixes ?? [],
      });
      return;
    } catch {
      // fall through
    }
  }

  res.json({ overall: 0, auth: 0, inputValidation: 0, configuration: 0, dependencies: 0, topFixes: ["Run a security score analysis first"] });
});

export default router;
