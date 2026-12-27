import { useNavigate } from "react-router-dom";
import { Icon } from "./Icon";

/** Goes to the previous My Pocket page, or to `to` when the page was opened directly. */
export function BackButton({ to }: { to: string }) {
  const navigate = useNavigate();
  function back() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(to, { replace: true });
  }
  return (
    <button type="button" className="icon-btn page-back" aria-label="Back" title="Back" onClick={back}>
      <Icon name="prev" />
    </button>
  );
}
