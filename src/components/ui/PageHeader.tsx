import { memo, type ReactNode } from "react";
import { BackButton } from "./BackButton";

export const PageHeader = memo(function PageHeader({
  eyebrow,
  title,
  lede,
  action,
  back,
}: {
  eyebrow?: string;
  title: string;
  lede?: string;
  action?: ReactNode;
  back?: string;
}) {
  return (
    <header className="page-head bar">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        {back ? (
          <div className="page-title">
            <BackButton to={back} />
            <h1>{title}</h1>
          </div>
        ) : (
          <h1>{title}</h1>
        )}
        {lede ? <p>{lede}</p> : null}
      </div>
      {action}
    </header>
  );
});
