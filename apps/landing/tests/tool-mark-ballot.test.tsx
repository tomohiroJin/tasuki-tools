import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToolMark } from "../src/ToolMark";

/**
 * 投票の札の意匠（#573・#765 で描き直し）。「印の付いた票と口」: 大きな票・太いレ点・口の線・低い箱。
 * 16px でも票と印が読めるように、レ点だけは他の線（2.5）より太い（3.5）。飾りなので読み上げからは外す。
 */
describe("投票の札の意匠（ballot）", () => {
  it("Given ballot / When 描く / Then 飾りの SVG（読み上げから外す）で、票・太いレ点・口の線・低い箱の 4 本を描く", () => {
    const { container } = render(<ToolMark kind="ballot" />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    const paths = [...container.querySelectorAll("path")];
    expect(paths).toHaveLength(4);
    // レ点だけ太い
    expect(paths.filter((p) => p.getAttribute("stroke-width") === "3.5")).toHaveLength(1);
    // 口の線（箱の上辺。幅いっぱいの水平線）
    expect(paths.some((p) => p.getAttribute("d") === "M6 30h36")).toBe(true);
  });

  it("Given 旧い意匠（横に広い箱の中へ消える小さな票） / When ballot を描く / Then 旧い線は残っていない", () => {
    const { container } = render(<ToolMark kind="ballot" />);
    const ds = [...container.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    expect(ds).not.toContain("M16 26H10a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h28a2 2 0 0 0 2-2V28a2 2 0 0 0-2-2h-6");
  });
});
