import { describe, expect, it } from "vitest";
import { buildTurns, estimateMessage, estimateMessages, estimateTokens } from "./context.js";
import type { ChatMessage, Conversation, ModelDef } from "./types.js";

const model: ModelDef = {
  key: "test:small",
  provider: "ollama",
  id: "small",
  name: "Small",
  family: "qwen",
  contextWindow: 4_096,
  maxOutput: 1_024,
  input: ["text"],
  tools: false,
  reasoning: false,
  free: true,
  quality: 50,
  speed: 50,
  source: "curated",
};

function message(id: string, role: ChatMessage["role"], content: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, role, content, createdAt: 1, ...extra };
}

function conversation(messages: ChatMessage[], extra: Partial<Conversation> = {}): Conversation {
  return {
    id: "c1",
    title: "Test",
    createdAt: 1,
    updatedAt: 1,
    messages,
    modelKey: model.key,
    autoRoute: false,
    ...extra,
  };
}

describe("token estimation", () => {
  it("counts prose pessimistically at ~3.6 chars per token", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcdefghij")).toBe(3);
    expect(estimateTokens("a".repeat(360))).toBe(100);
  });

  it("adds per-message overhead and charges attachments", () => {
    expect(estimateMessage(message("m1", "user", "hello"))).toBe(estimateTokens("hello") + 6);
    const withImage = message("m2", "user", "look", {
      attachments: [{ type: "image", name: "x.png", url: "data:x" }],
    });
    expect(estimateMessage(withImage)).toBe(estimateTokens("look") + 6 + 850);
    expect(estimateMessages([message("a", "user", "x"), message("b", "assistant", "y")])).toBe(
      estimateMessage(message("a", "user", "x")) + estimateMessage(message("b", "assistant", "y")),
    );
  });
});

describe("buildTurns", () => {
  it("keeps the newest turns and reports what was dropped", () => {
    const messages = Array.from({ length: 24 }, (_, index) =>
      message(`m${index}`, index % 2 === 0 ? "user" : "assistant", `Turn ${index} ${"detail ".repeat(90)}`),
    );
    const built = buildTurns(conversation(messages), model);
    expect(built.trimmed).toBeGreaterThan(0);
    expect(built.turns[0].role).toBe("system");
    expect(built.turns.at(-1)?.content).toContain("Turn 23");
    expect(built.tokens).toBeLessThan(model.contextWindow);
    expect(built.turns.some((turn) => turn.content.includes("were omitted"))).toBe(true);
  });

  it("always keeps at least the last turn even when it exceeds the budget", () => {
    const huge = message("m", "user", "word ".repeat(4_000));
    const built = buildTurns(conversation([huge]), model);
    expect(built.turns.at(-1)?.content).toContain("word");
  });

  it("includes the continuity brief and appends the pending user turn", () => {
    const built = buildTurns(
      conversation([message("m1", "user", "hello")], { brief: "User is building a scheduler.", compactedUpTo: 1 }),
      model,
      { appendUser: "next", systemExtra: "Extra rules" },
    );
    const system = built.turns[0].content as string;
    expect(system).toContain("User is building a scheduler.");
    expect(system).toContain("Extra rules");
    expect(built.turns.at(-1)).toMatchObject({ role: "user", content: "next" });
  });

  it("keeps pinned messages from before the compaction point", () => {
    const messages = [
      message("pinned", "user", "The API key lives in .env", { pinned: true }),
      message("old", "assistant", "noted"),
      message("recent", "user", "continue"),
    ];
    const built = buildTurns(conversation(messages, { compactedUpTo: 2 }), model);
    const contents = built.turns.map((turn) => turn.content);
    expect(contents).toContain("The API key lives in .env");
    expect(contents).not.toContain("noted");
  });
});
