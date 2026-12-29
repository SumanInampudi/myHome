import leafUrl from "../../../brand/archive/logo-icon.svg";
import { money, weekStartOfISO } from "../../format";

function visible(rect: DOMRect): boolean {
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

function firstVisible(selectors: string[]): Element | undefined {
  return selectors.map((selector) => document.querySelector(selector)).find((node) => node && visible(node.getBoundingClientRect())) ?? undefined;
}

function bump(target: Element) {
  target.classList.remove("money-bump");
  void (target as HTMLElement).offsetWidth;
  target.classList.add("money-bump");
  window.setTimeout(() => target.classList.remove("money-bump"), 900);
}

function reduced(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function flyNode(from: DOMRect, to: DOMRect, node: HTMLElement, onDone: () => void, durationMs = 900) {
  node.setAttribute("aria-hidden", "true");
  node.style.left = `${from.left}px`;
  node.style.top = `${from.top}px`;
  node.style.setProperty("--dx", `${to.left + to.width / 2 - from.left - 18}px`);
  node.style.setProperty("--dy", `${to.top + to.height / 2 - from.top - 18}px`);
  document.body.appendChild(node);
  const done = () => {
    if (!node.isConnected) return;
    node.remove();
    onDone();
  };
  node.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, durationMs + 400);
}

/** Flies the saved amount from the editor into the first visible total. */
export function flyMoney(from: DOMRect, cents: number, selectors: string[]): void {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const target = firstVisible(selectors);
      if (!target) return;
      if (reduced()) {
        bump(target);
        return;
      }
      const chip = document.createElement("span");
      chip.className = "money-flight";
      chip.textContent = `+${money(cents)}`;
      flyNode(from, target.getBoundingClientRect(), chip, () => bump(target));
    }),
  );
}

/** A leaf falls from the amount field onto that day's calendar cell, then the week ticks. */
export function flyLeaf(from: DOMRect, day: string, tone: "in" | "out"): void {
  const selectors = [`[data-cal-day="${day}"]`, `[data-day-total="${day}"]`, `[data-cal-week="${weekStartOfISO(day)}"]`, `[data-month-total="${day.slice(0, 7)}"]`];
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const land = firstVisible([`[data-cal-day="${day}"]`, `[data-day-total="${day}"]`]);
      const extras = selectors.map((selector) => document.querySelector(selector)).filter((node): node is Element => Boolean(node));
      if (!land) {
        extras.forEach(bump);
        return;
      }
      if (reduced()) {
        extras.forEach(bump);
        return;
      }
      const img = document.createElement("img");
      img.src = leafUrl;
      img.className = `leaf-flight ${tone}`;
      img.alt = "";
      flyNode(from, land.getBoundingClientRect(), img, () => extras.forEach(bump), 1100);
    }),
  );
}

/** Chip slides from one partner panel to the other. */
export function flyPays(amountLabel: string): void {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const fromEl = document.querySelector("[data-settle-from]");
      const toEl = document.querySelector("[data-settle-to]");
      if (!fromEl || !toEl) return;
      if (reduced()) {
        bump(toEl);
        return;
      }
      const chip = document.createElement("span");
      chip.className = "pays-flight";
      chip.textContent = amountLabel;
      flyNode(fromEl.getBoundingClientRect(), toEl.getBoundingClientRect(), chip, () => bump(toEl), 800);
    }),
  );
}

/** Slides an amount from one total to another, such as bank to cash. */
export function flyBetween(fromSelector: string, toSelector: string, cents: number): void {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const fromEl = document.querySelector(fromSelector);
      const toEl = document.querySelector(toSelector);
      if (!fromEl || !toEl) return;
      if (reduced()) {
        bump(toEl);
        return;
      }
      const from = fromEl.getBoundingClientRect();
      const chip = document.createElement("span");
      chip.className = "money-flight";
      chip.textContent = money(cents);
      bump(fromEl);
      flyNode(new DOMRect(from.left + from.width / 2 - 30, from.top + from.height / 2 - 12, 60, 24), toEl.getBoundingClientRect(), chip, () => bump(toEl));
    }),
  );
}
