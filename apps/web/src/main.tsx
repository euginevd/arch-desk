import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { leaveOldAddress } from "./route";
import "@arch-desk/ui/styles.css";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root element");

leaveOldAddress();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
