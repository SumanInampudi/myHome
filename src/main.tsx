import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth";
import { App } from "./App";
import { ConfirmHost } from "./confirm";
import { LoadLockProvider } from "./loadLock";
import { ThemeProvider } from "./theme";
import { UpdateNotice } from "./UpdateNotice";
import { PushPrompt } from "./components/PushPrompt";
import { UnsavedGuard } from "./components/UnsavedGuard";
import "./styles.css";
import "./polish.css";
import "./settings.css";
import "./desktop.css";
import "./port.css";
import "./quickAdd.css";
import "./swipeRow.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <LoadLockProvider>
          <AuthProvider>
            <App />
            <UpdateNotice />
            <PushPrompt />
            <UnsavedGuard />
            <ConfirmHost />
          </AuthProvider>
        </LoadLockProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
