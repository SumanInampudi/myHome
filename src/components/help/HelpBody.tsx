import { viewOnlyHides } from "../../viewOnly";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { HelpTopic } from "../../help";
import { HELP_VISUALS, type HelpDiagram, type HelpNode, type HelpTip } from "../../helpVisuals";
import { Icon } from "../ui/Icon";

const SHOWN_TIPS = 2;

function sequencer() {
  let at = 0;
  return (gap = 90): CSSProperties => {
    const style = { "--help-at": `${at}ms` } as CSSProperties;
    at += gap;
    return style;
  };
}
type Next = ReturnType<typeof sequencer>;

function Node({ node, next, wide }: { node: HelpNode; next: Next; wide?: boolean }) {
  return (
    <div className={`hv-node hv-${node.tone ?? "plain"}${wide ? " hv-wide" : ""}`} style={next()}>
      <span className="hv-label">
        {node.icon ? <Icon name={node.icon} /> : null}
        {node.label}
      </span>
      {node.value ? <b>{node.value}</b> : null}
      {node.note ? <small>{node.note}</small> : null}
    </div>
  );
}

function Down({ next }: { next: Next }) {
  return <span className="hv-down" style={next(70)} aria-hidden="true"><Icon name="next" /></span>;
}

function Row({ nodes, next }: { nodes: HelpNode[]; next: Next }) {
  return (
    <div className={`hv-row hv-cols-${nodes.length === 4 ? 2 : Math.min(nodes.length, 3)}`}>
      {nodes.map((node) => <Node key={node.label} node={node} next={next} />)}
    </div>
  );
}

function Diagram({ d, next }: { d: HelpDiagram; next: Next }) {
  let body: ReactNode;
  if (d.kind === "flow") {
    body = (
      <>
        {d.rows.map((row, i) => <Row key={i} nodes={row} next={next} />)}
        {d.total ? (
          <>
            <Down next={next} />
            <div className="hv-total" style={next(120)}>
              <span>{d.total.label}</span>
              <b>{d.total.value}</b>
            </div>
          </>
        ) : null}
        {d.split ? (
          <>
            <Down next={next} />
            <Row nodes={d.split} next={next} />
          </>
        ) : null}
      </>
    );
  } else if (d.kind === "move") {
    body = (
      <>
        <div className="hv-move">
          <Node node={d.from} next={next} />
          <span className="hv-via" style={next(140)}>{d.via}<Icon name="next" /></span>
          <Node node={d.to} next={next} />
        </div>
        {d.caption ? <p className="hv-caption">{d.caption}</p> : d.then ? <Down next={next} /> : null}
        {d.then ? <Row nodes={d.then} next={next} /> : null}
      </>
    );
  } else if (d.kind === "months") {
    body = (
      <>
        <Node node={d.payment} next={next} wide />
        <Down next={next} />
        <p className="hv-caption">{d.caption}</p>
        <div className="hv-months">
          {d.months.map((month) => (
            <span key={month} style={next(35)}>{d.share}<small>{month}</small></span>
          ))}
        </div>
      </>
    );
  } else if (d.kind === "shares") {
    body = (
      <>
        <div className="hv-key">
          <span className="hv-bank">{d.people[0]}</span>
          <span className="hv-cash">{d.people[1]}</span>
        </div>
        {d.bars.map((bar, i) => (
          <Fragment key={bar.label}>
            {i ? <Down next={next} /> : null}
            <p className="hv-caption">{bar.label}</p>
            <div className="hv-bar" style={next(220)} aria-hidden="true">
              <i className="hv-bank" style={{ width: `${d.split}%` }} />
              <i className="hv-cash" style={{ width: `${100 - d.split}%` }} />
            </div>
            <div className="hv-bar-values">
              <span>{d.people[0]} {bar.values[0]}</span>
              <span>{d.people[1]} {bar.values[1]}</span>
            </div>
          </Fragment>
        ))}
      </>
    );
  } else if (d.kind === "decline") {
    body = (
      <>
        <p className="hv-caption">{d.caption}</p>
        <div className="hv-decline">
          {d.points.map((point) => (
            <div key={point.label} style={next(70)}>
              <b>{point.value}</b>
              <span className="hv-col"><i style={{ height: `${point.share}%` }} /></span>
              <small>{point.label}</small>
            </div>
          ))}
        </div>
      </>
    );
  } else {
    body = <Row nodes={d.tiles} next={next} />;
  }
  return (
    <figure className="hv-figure">
      <figcaption>
        <span>{d.title}</span>
        {d.example ? <em>Example</em> : null}
      </figcaption>
      {body}
    </figure>
  );
}

function Tips({ tips }: { tips: HelpTip[] }) {
  return (
    <ul className="hv-tips">
      {tips.map((item) => (
        <li key={item.text}><Icon name={item.icon} /><span>{item.text}</span></li>
      ))}
    </ul>
  );
}

export function HelpBody({ topic, action }: { topic: HelpTopic; action?: ReactNode }) {
  const visual = HELP_VISUALS[topic.id];
  const next = sequencer();
  const open = action ?? (viewOnlyHides(topic.to) ? null :
    <Link className="btn primary small help-open" to={topic.to}>
      <Icon name={topic.icon} /> Open {topic.page}
    </Link>
  );
  if (!visual) {
    return (
      <div className="help-body">
        <p>{topic.about}</p>
        <ol>{topic.steps.map((item) => <li key={item}>{item}</li>)}</ol>
        {open}
      </div>
    );
  }
  const diagram = visual.diagram ? Diagram({ d: visual.diagram, next }) : null;
  const more = visual.tips.slice(SHOWN_TIPS);
  return (
    <div className="help-body hv">
      <p className="hv-lead">{visual.lead}</p>
      {diagram}
      <ol className={`hv-steps hv-cols-${Math.min(visual.steps.length, 3)}`} aria-label="How to use it">
        {visual.steps.map((item, i) => (
          <li key={item.title} style={next(110)}>
            <span className={`hv-icon hv-${item.tone ?? "in"}`}><Icon name={item.icon} /></span>
            <span>
              <b>{visual.steps.length > 1 ? `${i + 1}. ` : ""}{item.title}</b>
              <small>{item.note}</small>
            </span>
          </li>
        ))}
      </ol>
      {visual.tips.length ? <Tips tips={visual.tips.slice(0, SHOWN_TIPS)} /> : null}
      {more.length ? (
        <details className="hv-more">
          <summary>More tips</summary>
          <Tips tips={more} />
        </details>
      ) : null}
      {open}
    </div>
  );
}
