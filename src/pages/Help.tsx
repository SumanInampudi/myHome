import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDesktop } from "../components/desktop/dock";
import { HelpBody } from "../components/help/HelpBody";
import { Icon, PageHeader, useTitle } from "../components/ui";
import { groupHelp, HELP_QUESTIONS, HELP_TOPICS, helpTopic, searchHelp } from "../help";
import { visualText } from "../helpVisuals";
import "../help.css";

export function Help() {
  const desktop = useDesktop();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  useTitle("Help · My Pocket");
  const chosen = helpTopic(params.get("topic"));
  const found = useMemo(() => searchHelp(query, visualText), [query]);
  const groups = groupHelp(found);
  const shown = desktop ? (chosen && found.includes(chosen) ? chosen : found[0]) : chosen;

  function pick(id: string | null) {
    setParams(id ? { topic: id } : {}, { replace: true });
  }

  function ask(id: string) {
    setQuery("");
    pick(id);
    if (!desktop) window.setTimeout(() => document.getElementById(`help-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }

  useEffect(() => {
    if (desktop || !chosen) return;
    const timer = window.setTimeout(() => document.getElementById(`help-${chosen.id}`)?.scrollIntoView({ block: "start" }), 80);
    return () => window.clearTimeout(timer);
    // Only bring the topic opened from a page into view.
  }, []);

  return (
    <div className={desktop ? "page help-page help-desk" : "page help-page help-phone"}>
      <PageHeader back="/books" title="Help" lede="What each page does and how to use it." />
      <label className="help-search">
        <Icon name="search" />
        <input type="search" aria-label="Search help topics" placeholder="Search for cash, receipts, Face ID" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {!query.trim() ? (
        <div className="help-questions" role="group" aria-label="Common questions">
          {HELP_QUESTIONS.map((item) => (
            <button key={item.topic} type="button" onClick={() => ask(item.topic)}>{item.question}</button>
          ))}
        </div>
      ) : null}
      {!found.length ? (
        <p className="empty">No topics match “{query.trim()}”. Try a shorter word, or <button type="button" className="text-btn" onClick={() => setQuery("")}>show all {HELP_TOPICS.length} topics</button>.</p>
      ) : desktop ? (
        <div className="help-split">
          <nav className="help-nav" aria-label="Help topics">
            {groups.map(({ group, topics }) => (
              <div key={group}>
                <p>{group}</p>
                {topics.map((topic) => (
                  <button key={topic.id} type="button" aria-current={shown?.id === topic.id ? "true" : undefined} onClick={() => pick(topic.id)}>
                    <Icon name={topic.icon} /> {topic.title}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {shown ? (
            <article className="help-article" aria-live="polite">
              <h2><Icon name={shown.icon} /> {shown.title}</h2>
              <HelpBody key={shown.id} topic={shown} />
            </article>
          ) : null}
        </div>
      ) : (
        groups.map(({ group, topics }) => (
          <section key={group} className="help-group" aria-label={group}>
            <h2>{group}</h2>
            {topics.map((topic) => {
              const open = shown?.id === topic.id;
              return (
                <div key={topic.id} id={`help-${topic.id}`} className={open ? "help-item open" : "help-item"}>
                  <button type="button" aria-expanded={open} onClick={() => pick(open ? null : topic.id)}>
                    <Icon name={topic.icon} />
                    <span>{topic.title}</span>
                    <Icon name="next" />
                  </button>
                  {open ? <HelpBody topic={topic} /> : null}
                </div>
              );
            })}
          </section>
        ))
      )}
    </div>
  );
}
