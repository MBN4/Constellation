import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./env.js";
import type { Conversation } from "./types.js";

const DB_FILE = path.join(config.dataDir, "search.db");

let db: DatabaseSync | null = null;
let dbFile = "";

function open(): DatabaseSync {
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (db && dbFile === DB_FILE) return db;
  if (db) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }
  const database = new DatabaseSync(DB_FILE);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS indexed (
      conversation_id TEXT PRIMARY KEY,
      updated_at INTEGER NOT NULL
    );
    CREATE VIRTUAL TABLE IF NOT EXISTS thread_fts USING fts5(
      conversation_id UNINDEXED, title, tokenize='unicode61 remove_diacritics 2'
    );
    CREATE VIRTUAL TABLE IF NOT EXISTS message_fts USING fts5(
      conversation_id UNINDEXED, message_id UNINDEXED, role UNINDEXED,
      content, tokenize='unicode61 remove_diacritics 2'
    );
  `);
  db = database;
  dbFile = DB_FILE;
  return database;
}

/** Keep the local FTS index in lock-step with the JSON store. Incremental by updatedAt. */
export function syncIndex(conversations: Conversation[]): DatabaseSync {
  const database = open();
  const current = new Map(conversations.map((conversation) => [conversation.id, conversation]));
  const existing = database.prepare("SELECT conversation_id, updated_at FROM indexed").all() as Array<{
    conversation_id: string;
    updated_at: number;
  }>;
  const indexed = new Map(existing.map((row) => [row.conversation_id, row.updated_at]));

  const removeThread = database.prepare("DELETE FROM thread_fts WHERE conversation_id = ?");
  const removeMessages = database.prepare("DELETE FROM message_fts WHERE conversation_id = ?");
  const removeMeta = database.prepare("DELETE FROM indexed WHERE conversation_id = ?");
  const insertMeta = database.prepare(
    "INSERT INTO indexed (conversation_id, updated_at) VALUES (?, ?) ON CONFLICT(conversation_id) DO UPDATE SET updated_at = excluded.updated_at",
  );
  const insertThread = database.prepare("INSERT INTO thread_fts (conversation_id, title) VALUES (?, ?)");
  const insertMessage = database.prepare(
    "INSERT INTO message_fts (conversation_id, message_id, role, content) VALUES (?, ?, ?, ?)",
  );

  const changed = conversations.filter((conversation) => indexed.get(conversation.id) !== conversation.updatedAt);
  const removed = existing.filter((row) => !current.has(row.conversation_id)).map((row) => row.conversation_id);
  if (!changed.length && !removed.length) return database;

  database.exec("BEGIN");
  try {
    for (const id of removed) {
      removeThread.run(id);
      removeMessages.run(id);
      removeMeta.run(id);
    }
    for (const conversation of changed) {
      removeThread.run(conversation.id);
      removeMessages.run(conversation.id);
      insertThread.run(conversation.id, conversation.title);
      for (const message of conversation.messages) {
        insertMessage.run(conversation.id, message.id, message.role, message.content ?? "");
      }
      insertMeta.run(conversation.id, conversation.updatedAt);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
  return database;
}

function matchExpression(query: string): string | null {
  const tokens = query.match(/[\p{L}\p{N}]+/gu);
  if (!tokens?.length) return null;
  return tokens
    .slice(0, 8)
    .map((token) => `"${token.replace(/"/g, "")}"*`)
    .join(" AND ");
}

/**
 * Return conversation ids that contain every query token as a prefix, using
 * SQLite FTS5. Returns null when the query has no indexable tokens.
 */
export function ftsCandidates(conversations: Conversation[], query: string): string[] | null {
  const match = matchExpression(query);
  if (!match) return null;
  const database = syncIndex(conversations);
  const ids = new Set<string>();
  const threadRows = database
    .prepare("SELECT conversation_id FROM thread_fts WHERE thread_fts MATCH ?")
    .all(match) as Array<{ conversation_id: string }>;
  const messageRows = database
    .prepare("SELECT DISTINCT conversation_id FROM message_fts WHERE message_fts MATCH ?")
    .all(match) as Array<{ conversation_id: string }>;
  for (const row of threadRows) ids.add(row.conversation_id);
  for (const row of messageRows) ids.add(row.conversation_id);
  return [...ids];
}
