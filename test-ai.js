import OpenAI from "openai";
import pg from "pg";

const { Pool } = pg;

async function testDatabase() {
  console.log("--- TESTING DATABASE ---");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.log("No DATABASE_URL found.");
    return;
  }
  const pool = new Pool({ connectionString });
  try {
    const client = await pool.connect();
    console.log("Connected to database successfully!");
    
    // Fetch last 10 messages
    const res = await client.query(`
      SELECT m.id, m.conversation_id, m.role, m.content, m.created_at, c.mode 
      FROM messages m
      LEFT JOIN conversations c ON m.conversation_id = c.id
      ORDER BY m.created_at DESC 
      LIMIT 10
    `);
    
    console.log(`Retrieved ${res.rows.length} messages:`);
    for (const row of res.rows.reverse()) {
      console.log(`[Msg ID ${row.id}] [Conv ${row.conversation_id} - Mode: ${row.mode}] ${row.role}: ${row.content.substring(0, 300)}`);
    }
    client.release();
  } catch (err) {
    console.error("Database test error:", err);
  } finally {
    await pool.end();
  }
}

async function testGroq() {
  console.log("\n--- TESTING GROQ API ---");
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.log("No GROQ_API_KEY found.");
    return;
  }
  console.log("GROQ_API_KEY exists (starts with:", apiKey.substring(0, 8), "...)");
  
  try {
    const client = new OpenAI({
      apiKey: apiKey,
      baseURL: "https://api.groq.com/openai/v1"
    });
    
    console.log("Sending completion request for llama-3.3-70b-versatile...");
    const completion = await client.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: "Say hello!" }],
      max_tokens: 20
    });
    
    console.log("SUCCESS!");
    console.log("Response:", completion.choices[0]?.message?.content);
  } catch (err) {
    console.error("GROQ API failed!");
    console.error(err);
  }
}

async function main() {
  await testDatabase();
  await testGroq();
}

main();
