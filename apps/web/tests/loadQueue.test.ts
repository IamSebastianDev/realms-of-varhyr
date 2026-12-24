import { describe, expect, it } from "vitest";
import { createLoadQueue } from "../src/lib/loadQueue";

const settle = () => new Promise((resolve) => setTimeout(resolve));
/** Tasks that end when told to, and the order in which they began. */
function tasks() {
  const began: string[] = [],
    ends = new Map<string, () => void>();
  return {
    began,
    end: async (name: string) => {
      ends.get(name)!();
      await settle();
    },
    task: (name: string) => () => {
      began.push(name);
      return new Promise<void>((resolve) => ends.set(name, resolve));
    },
  };
}

describe("load queue", () => {
  it("loads in order, never more at once than allowed", async () => {
    const { began, end, task } = tasks(),
      queue = createLoadQueue<"a" | "b">(2);
    queue.add("a", [task("a1"), task("a2"), task("a3")]);
    queue.add("b", [task("b1")]);
    queue.start();
    await settle();
    expect(began).toEqual(["a1", "a2"]);
    await end("a1");
    await end("a2");
    expect(began).toEqual(["a1", "a2", "a3", "b1"]);
    expect(queue.isReady("a")).toBe(false);
    expect(queue.progress("a")).toBeCloseTo(2 / 3);
  });
  it("brings a group forward and says when it has arrived", async () => {
    const { began, end, task } = tasks(),
      queue = createLoadQueue<"a" | "b">(1);
    queue.add("a", [task("a1"), task("a2")]);
    queue.add("b", [task("b1")]);
    queue.start();
    await settle();
    let arrived = false;
    void queue.bring("b").then(() => (arrived = true));
    await end("a1");
    expect(began).toEqual(["a1", "b1"]);
    expect(arrived).toBe(false);
    await end("b1");
    expect(arrived).toBe(true);
    expect(began).toEqual(["a1", "b1", "a2"]);
  });
  it("goes on after a failure and knows empty or unknown groups as ready", async () => {
    const queue = createLoadQueue<"a" | "b" | "c">(1);
    queue.add("a", [
      () => Promise.reject(new Error("gone")),
      () => {
        throw new Error("broken");
      },
    ]);
    queue.add("b", []);
    await queue.bring("a");
    expect(queue.isReady("a") && queue.isReady("b") && queue.isReady("c")).toBe(true);
    await queue.bring("c");
  });
});
