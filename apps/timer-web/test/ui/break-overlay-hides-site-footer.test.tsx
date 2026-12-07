/**
 * 休憩の覆い（全面を覆う）の裏にサイトのフッターを残さない（#738）。覆いの根に `data-hides-site-footer` を付け、
 * `break.css` が `:root:has(...)` でフッターごと隠す。jsdom は @media も寸法も扱えないので、属性と書いてある宣言を見る。
 * 見え方（休憩中に Tab がフッターに届かない）は E2E（`e2e/specs/site-pages.spec.ts`）が見る。
 * @requirements #738 S7（全面を覆う画面でフッターを隠す）
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { outsideMedia, rules } from "@tasuki/test-css";
import { BreakOverlay } from "../../src/ui/components/BreakOverlay.js";

describe("休憩の覆いとサイトのフッター", () => {
  it("Given 休憩の覆い / When 描く / Then 覆いが data-hides-site-footer を持つ", () => {
    render(
      <BreakOverlay
        elapsedMs={65_000}
        nextDriverName="Bob"
        isLastOne={false}
        isShared={true}
        onEnd={vi.fn()}
        onComplete={vi.fn()}
        backHref="/?room=R1"
      />,
    );

    expect(screen.getByRole("dialog")).toHaveAttribute("data-hides-site-footer");
  });

  it("Given break.css / When 覆いが出ているときの規則を読む / Then data-hides-site-footer を持つ根の下のフッター（#root > footer）は display: none（@media の外）", () => {
    const css = readFileSync(path.resolve(__dirname, "../../src/styles/break.css"), "utf8");

    const bodies = rules(outsideMedia(css))
      .filter((r) => r.selector === ":root:has([data-hides-site-footer]) #root > footer")
      .map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/display:\s*none;/);
  });
});
