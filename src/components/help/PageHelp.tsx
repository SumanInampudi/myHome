import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { helpForPath, type HelpTopic } from "../../help";
import { useDesktop } from "../desktop/dock";
import { BottomSheet } from "../ui/BottomSheet";
import { Icon } from "../ui/Icon";
import "../../help.css";

function PlainHelp({ topic, action }: { topic: HelpTopic; action?: ReactNode }) {
  return (
    <div className="help-body">
      <p>{topic.about}</p>
      <ol>
        {topic.steps.map((step) => <li key={step}>{step}</li>)}
      </ol>
      {action}
    </div>
  );
}

const HelpBody = lazy(() =>
  import("./HelpBody").then((module) => ({ default: module.HelpBody })).catch(() => ({ default: PlainHelp })),
);

/** A short explanation of the current page. */
export function PageHelp() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const desktop = useDesktop();
  const topic = helpForPath(pathname);
  if (!topic) return null;
  const action = (
    <Link className="btn primary small help-open" to={`/books/help?topic=${topic.id}`} onClick={close}>
      <Icon name="help" /> See full guide
    </Link>
  );
  return (
    <>
      <button type="button" className="page-help print-hide" aria-label={`Help for ${topic.page}`} title={`Help for ${topic.page}`} onClick={() => setOpen(true)}>
        <Icon name="help" />
      </button>
      <BottomSheet open={open} title={`About ${topic.page}`} onClose={close} autoFocus={false} dialog={desktop} wide={desktop} className="page-help-sheet">
        <Suspense fallback={<div className="help-body"><p>{topic.about}</p></div>}>
          <HelpBody key={topic.id} topic={topic} action={action} />
        </Suspense>
      </BottomSheet>
    </>
  );
}
