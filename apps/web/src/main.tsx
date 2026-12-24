import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { returnFromGitHub } from "./github-return";
import { returnToPlace } from "./work-login";
import "@arch-desk/ui/styles.css";
import "./styles.css";
import "./phone.css";

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root element");

returnToPlace();
returnFromGitHub();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
