const paths: Record<string, string> = {
  plus: "M12 5v14M5 12h14",
  pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  trash: "M4 7h16M9 7V5h6v2M8 7l1 13h6l1-13",
  check: "M5 12l5 5L20 7",
  x: "M6 6l12 12M18 6 6 18",
  paperclip: "M8 12.5V7a4 4 0 0 1 8 0v9a3 3 0 0 1-6 0V8",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v5l3 2",
  flag: "M6 3v18M6 4h11l-2.5 4L17 12H6",
  calendar: "M4 5h16v15H4zM4 10h16M8 3v4M16 3v4",
  leaf: "M6 18c7-1 13-8 13-14-6 1-13 7-13 14zM9 15c2-2 5-4 8-5",
  search: "M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM16 16l5 5",
  lock: "M8 11V8a4 4 0 0 1 8 0v3M7 11h10v10H7z",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
