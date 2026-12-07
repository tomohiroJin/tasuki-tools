import React from "react";
import { createRoot } from "react-dom/client";
import { SiteFooter } from "@tasuki/web-kit/room";
import App from "./App.js";
import { installAudioUnlock } from "./platform/sound.js";
import { currentSearch } from "./platform/location.js";
import { decideEntry, showsSiteFooter } from "./ui/entry.js";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("root element not found");

// 初回ユーザー操作で AudioContext を unlock（交代音が確実に鳴るように）。
installAudioUnlock();

createRoot(root).render(
  <>
    <App />
    {/* 映す画面（#736）にはサイトのフッターを置かない。押せる部品を置かない画面で、CSS で隠すだけだとリンクが DOM に残る */}
    {showsSiteFooter(decideEntry(currentSearch())) ? <SiteFooter newTab /> : null}
  </>,
);
