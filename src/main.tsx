import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth";
import { App } from "./App";
import { PullRefresh } from "./PullRefresh";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <PullRefresh>
          <App />
        </PullRefresh>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
