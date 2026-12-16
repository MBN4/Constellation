import { describe, expect, it } from "vitest";
import { searchConversations } from "./search.js";
import type { ChatMessage, Conversation } from "./types.js";

function message(id: string, content: string, at: number, role: ChatMessage["role"] = "user"): ChatMessage {
  return { id, role, content, createdAt: at, modelKey: "test:model" };
}

function thread(
  id: string,
  title: string,
  messages: ChatMessage[],
  updatedAt = 1,
): Conversation {
  return {
    id,
    title,
    createdAt: 1,
    updatedAt,
    messages,
    modelKey: "test:model",
    autoRoute: false,
  };
}

describe("searchConversations", () => {
  const threads = [
    thread("a", "Deployment notes", [message("a1", "The scheduler restarts at midnight.", 10)]),
    thread("b", "Random", [
      message("b1", "An older mention of DEPLOYMENT here.", 2),
      message("b2", "A newer deployment question.", 9),
    ]),
    thread("c", "Unrelated", [message("c1", "Nothing to see.", 5)]),
  ];

  it("ignores queries shorter than two characters", () => {
    expect(searchConversations(threads, "d")).toEqual([]);
    expect(searchConversations(threads, "  ")).toEqual([]);
  });

  it("matches titles and message bodies case-insensitively", () => {
    const results = searchConversations(threads, "deployment");
    expect(results.map((r) => r.id)).toEqual(["a", "b"]);
    expect(results[0].titleMatch).toBe(true);
    expect(results[1].hits).toHaveLength(2);
  });

  it("returns the newest matching message first inside a thread", () => {
    const [result] = searchConversations([threads[1]], "deployment");
    expect(result.hits.map((hit) => hit.messageId)).toEqual(["b2", "b1"]);
  });

  it("adds ellipses only on the sides that were cut", () => {
    const long = `${"x".repeat(200)} needle ${"y".repeat(200)}`;
    const [result] = searchConversations([thread("d", "Long", [message("d1", long, 1)])], "needle");
    expect(result.hits[0].excerpt.startsWith("…")).toBe(true);
    expect(result.hits[0].excerpt.endsWith("…")).toBe(true);
    expect(result.hits[0].excerpt).toContain("needle");

    const short = searchConversations([thread("e", "Short", [message("e1", "a needle b", 1)])], "needle");
    expect(short[0].hits[0].excerpt).toBe("a needle b");
  });

  it("respects the result limit", () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      thread(`t${index}`, `Thread ${index}`, [message(`m${index}`, "common word", index)]),
    );
    expect(searchConversations(many, "common", 5)).toHaveLength(5);
  });
});
