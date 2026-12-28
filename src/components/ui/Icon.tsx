const paths: Record<string, string> = {
  plus: "M12 5v14M5 12h14",
  save: "M5 3h11l3 3v15H5V3zM8 3v6h8M8 21v-7h8v7",
  pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  trash: "M4 7h16M9 7V5h6v2M8 7l1 13h6l1-13",
  check: "M5 12l5 5L20 7",
  x: "M6 6l12 12M18 6 6 18",
  paperclip: "M8 12.5V7a4 4 0 0 1 8 0v9a3 3 0 0 1-6 0V8",
  camera: "M4 8h3l2-2h6l2 2h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v5l3 2",
  flag: "M6 3v18M6 4h11l-2.5 4L17 12H6",
  calendar: "M4 5h16v15H4zM4 10h16M8 3v4M16 3v4",
  leaf: "M6 18c7-1 13-8 13-14-6 1-13 7-13 14zM9 15c2-2 5-4 8-5",
  search: "M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM16 16l5 5",
  lock: "M8 11V8a4 4 0 0 1 8 0v3M7 11h10v10H7z",
  unlock: "M17 11V8a4 4 0 0 0-8 0M7 11h10v10H7z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  back: "M15 18l-6-6 6-6",
  sun: "M12 4V2M12 22v-2M4.9 4.9 3.5 3.5M20.5 20.5 19.1 19.1M4 12H2M22 12h-2M4.9 19.1 3.5 20.5M20.5 3.5 19.1 4.9M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
  moon: "M20 14.5A7.5 7.5 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
  cash: "M3 7h18v10H3zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M7 12h.01M17 12h.01",
  upi: "M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2",
  bank: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18M2 21h20",
  power: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  rent: "M4 10.5 12 4l8 6.5V20H4zM10 20v-6h4v6",
  equipment: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
  maintenance: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
  insurance: "M12 3 5 6v6c0 5 3.4 7.7 7 9 3.6-1.3 7-4 7-9V6z",
  supplies: "M4 8h16v12H4zM4 8l2.2-4h11.6L20 8M12 8v12",
  food: "M7 3v18M5 3v6a2 2 0 0 0 4 0V3M16 3c2 2.5 2 6.5 0 9v9",
  travel: "M4 16h16l-1.6-5.2A2 2 0 0 0 16.5 9.5h-9A2 2 0 0 0 5.6 10.8L4 16zM7 16.5v2M17 16.5v2M6.5 12h11",
  fuel: "M5 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14M5 20h12M15 10h2.2A1.8 1.8 0 0 1 19 11.8V16a2 2 0 0 0 2 2",
  labour: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 20a6.5 6.5 0 0 1 13 0",
  sand: "M3 18c3.2-6.2 6.2-8 9-8s5.8 1.8 9 8H3z",
  material: "M4 11h7v7H4zM13 7h7v7h-7zM8.5 18h7v3h-7z",
  water: "M12 3c4 5.5 6.5 8 6.5 11.2A6.5 6.5 0 1 1 5.5 14.2C5.5 11 8 8.5 12 3z",
  tag: "M3 12V5h7l11 11-7 7L3 12zM7.5 8.5h.01",
  home: "M4 11 12 4l8 7v9h-6v-6H10v6H4z",
  pocket: "M7 3h10v3H7zM5 6h14v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6zM9 12h6",
  prev: "M15 18l-6-6 6-6",
  next: "M9 18l6-6-6-6",
  refresh: "M21 12a9 9 0 1 1-2.64-6.36M21 4v6h-6",
  chart: "M4 19V5M4 19h16M8 16v-6M12 16V8M16 16v-3",
  pause: "M8 5h3v14H8zM13 5h3v14h-3z",
  play: "M8 5v14l11-7z",
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  upload: "M12 20V9M7 14l5-5 5 5M5 4h14",
  transfer: "M4 8h15l-4-4M20 16H5l4 4",
  wallet: "M4 7h15a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11v3M16 13.5h.01",
  invest: "M4 18V9M10 18V5M16 18v-7M3 18h18",
  owe: "M9 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM14 10l7-7M15 3h6v6",
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
