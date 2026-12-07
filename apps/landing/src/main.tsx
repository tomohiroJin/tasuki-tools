import { createRoot } from "react-dom/client";
import { Root } from "./site/Root.js";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root が見つかりません");

createRoot(root).render(<Root />);
