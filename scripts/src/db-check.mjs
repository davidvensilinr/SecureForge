import pg from '../../node_modules/.pnpm/pg@8.20.0/node_modules/pg/lib/index.js';

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

try {
  const client = await pool.connect();
  console.log('Connected to DB!');
  
  // Check if tables exist
  const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
  console.log('Tables:', tables.rows.map(r => r.table_name).join(', '));
  
  // Try querying conversations
  try {
    const r = await client.query('SELECT id, title, mode, created_at FROM conversations ORDER BY created_at DESC LIMIT 5');
    if (r.rows.length === 0) {
      console.log('No conversations in DB (table is empty)');
    } else {
      console.log('Conversations in DB:');
      for (const row of r.rows) {
        console.log(` [${row.id}] ${row.title} (${row.mode}) - ${row.created_at}`);
      }
    }
  } catch(e) {
    console.error('Error querying conversations:', e.message);
  }
  
  // Try querying messages
  try {
    const r = await client.query('SELECT id, conversation_id, role, content FROM messages ORDER BY created_at DESC LIMIT 5');
    if (r.rows.length === 0) {
      console.log('No messages in DB (table is empty)');
    } else {
      console.log('Messages in DB:');
      for (const row of r.rows) {
        console.log(` [${row.id}] conv:${row.conversation_id} ${row.role}: ${row.content.substring(0, 100)}`);
      }
    }
  } catch(e) {
    console.error('Error querying messages:', e.message);
  }
  
  client.release();
} catch(e) {
  console.error('DB connection error:', e.message);
}

await pool.end();
