import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth";
import { App } from "./App";
import { ConfirmHost } from "./confirm";
import { LoadLockProvider } from "./loadLock";
import { PullRefresh } from "./PullRefresh";
import { ThemeProvider } from "./theme";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <LoadLockProvider>
          <AuthProvider>
            <PullRefresh>
              <App />
            </PullRefresh>
            <ConfirmHost />
          </AuthProvider>
        </LoadLockProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
