import { db, conversationsTable, messagesTable } from "@workspace/db";
import OpenAI from "openai";
import { desc } from "drizzle-orm";

async function main() {
  console.log("Database URL is set:", !!process.env.DATABASE_URL);
  console.log("GROQ API Key is set:", !!process.env.GROQ_API_KEY);
  console.log("OPENAI API Key is set:", !!process.env.OPENAI_API_KEY);

  // 1. Fetch recent messages
  try {
    console.log("\nFetching recent messages from the database...");
    const messages = await db
      .select({
        id: messagesTable.id,
        conversationId: messagesTable.conversationId,
        role: messagesTable.role,
        content: messagesTable.content,
        createdAt: messagesTable.createdAt,
      })
      .from(messagesTable)
      .orderBy(desc(messagesTable.createdAt))
      .limit(10);

    if (messages.length === 0) {
      console.log("No messages found in the database.");
    } else {
      console.log(`Found ${messages.length} messages:`);
      for (const msg of messages.reverse()) {
        console.log(`[Msg ID ${msg.id}] [Conv ${msg.conversationId}] ${msg.role}: ${msg.content.slice(0, 300)}${msg.content.length > 300 ? "..." : ""}`);
      }
    }
  } catch (err: any) {
    console.error("Error fetching messages:", err);
  }

  // 2. Test Groq / OpenAI client
  try {
    const apiKey = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error("No API key available for AI.");
      process.exit(1);
    }

    console.log("\nInitializing OpenAI/Groq client...");
    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1"
    });

    console.log("Sending chat completion request to llama-3.3-70b-versatile...");
    const response = await client.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: "Hello! Just reply with a one-word confirmation 'OK' if you can hear me." }],
      max_tokens: 10,
    });

    console.log("Response successful!");
    console.log("Response content:", JSON.stringify(response.choices[0]?.message));
  } catch (err: any) {
    console.error("Error calling Groq API:", err);
  }

  process.exit(0);
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
