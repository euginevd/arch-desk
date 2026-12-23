import { Hono } from "hono";
import { expect, it } from "vitest";
import { todaysWords } from "./old-words.ts";

it("shows what older versions kept in today's words, and leaves files alone", async () => {
  const app = new Hono();
  app.use("*", todaysWords);
  app.get("/page", (c) =>
    c.json(
      { text: "# A\n\nThis design is made up for the demo.\n", ranOn: "Made up for the demo" },
      201,
    ),
  );
  app.get("/file", (c) => {
    c.header("Content-Type", "application/octet-stream");
    return c.body("Made up for the demo");
  });
  const page = await app.request("/page");
  expect(page.status).toBe(201);
  expect(await page.json()).toEqual({
    text: "# A\n\nSolution design for review.\n",
    ranOn: "No AI model",
  });
  expect(await (await app.request("/file")).text()).toBe("Made up for the demo");
});
