import { Router, type IRouter } from "express";
import { eq, sql, desc } from "drizzle-orm";
import { db, conversationsTable, messagesTable } from "@workspace/db";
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

const router: IRouter = Router();

router.get("/conversations", async (req, res): Promise<void> => {
  const conversations = await db
    .select({
      id: conversationsTable.id,
      title: conversationsTable.title,
      mode: conversationsTable.mode,
      createdAt: conversationsTable.createdAt,
      updatedAt: conversationsTable.updatedAt,
      messageCount: sql<number>`cast(count(${messagesTable.id}) as int)`,
    })
    .from(conversationsTable)
    .leftJoin(messagesTable, eq(messagesTable.conversationId, conversationsTable.id))
    .groupBy(conversationsTable.id)
    .orderBy(desc(conversationsTable.updatedAt));

  res.json(conversations.map(c => ({
    ...c,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  })));
});

router.post("/conversations", async (req, res): Promise<void> => {
  const parsed = CreateConversationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [conversation] = await db
    .insert(conversationsTable)
    .values({ title: parsed.data.title, mode: parsed.data.mode })
    .returning();

  res.status(201).json({
    ...conversation,
    messageCount: 0,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
  });
});

router.get("/conversations/stats", async (req, res): Promise<void> => {
  const [totalConvRow] = await db
    .select({ count: sql<number>`cast(count(*) as int)` })
    .from(conversationsTable);

  const [totalMsgRow] = await db
    .select({ count: sql<number>`cast(count(*) as int)` })
    .from(messagesTable);

  const byMode = await db
    .select({
      mode: conversationsTable.mode,
      count: sql<number>`cast(count(*) as int)`,
    })
    .from(conversationsTable)
    .groupBy(conversationsTable.mode);

  res.json({
    totalConversations: totalConvRow?.count ?? 0,
    totalMessages: totalMsgRow?.count ?? 0,
    byMode: byMode.map(r => ({ mode: r.mode, count: r.count })),
  });
});

router.get("/conversations/:id", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetConversationParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [conversation] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conversation) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const messages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, params.data.id))
    .orderBy(messagesTable.createdAt);

  res.json({
    ...conversation,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    messages: messages.map(m => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
    })),
  });
});

router.delete("/conversations/:id", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteConversationParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  await db.delete(messagesTable).where(eq(messagesTable.conversationId, params.data.id));
  const [deleted] = await db
    .delete(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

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

  const [conversation] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conversation) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  // Save user message
  await db.insert(messagesTable).values({
    conversationId: params.data.id,
    role: "user",
    content: body.data.content,
  });

  // Load conversation history
  const history = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, params.data.id))
    .orderBy(messagesTable.createdAt);

  const chatMessages = history.map(m => ({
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
        { role: "system", content: getModeSystemPrompt(conversation.mode) },
        ...chatMessages,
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
  await db.insert(messagesTable).values({
    conversationId: params.data.id,
    role: "assistant",
    content: fullResponse,
  });

  // Update conversation updatedAt
  await db
    .update(conversationsTable)
    .set({ updatedAt: new Date() })
    .where(eq(conversationsTable.id, params.data.id));

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

router.get("/conversations/:id/score", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetSecurityScoreParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [conversation] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, params.data.id));

  if (!conversation) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const messages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, params.data.id))
    .orderBy(messagesTable.createdAt);

  // Extract score from last assistant message containing a JSON code block
  const lastAssistant = [...messages].reverse().find(m => m.role === "assistant");

  if (!lastAssistant) {
    res.json({ overall: 0, auth: 0, inputValidation: 0, configuration: 0, dependencies: 0, topFixes: [] });
    return;
  }

  // Try to extract JSON score block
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
      // fall through to computed score
    }
  }

  // Fallback: compute approximate score from conversation
  res.json({ overall: 0, auth: 0, inputValidation: 0, configuration: 0, dependencies: 0, topFixes: ["Run a security score analysis first"] });
});

export default router;
