const paths = {
  layers: "m3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  bolt: "m14 2-10 12h7l-1 8 10-13h-7z",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0",
  box: "m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",
  globe: "M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0 M2 12h20 M12 2q-8 10 0 20 8-10 0-20",
  chat: "M4 6q0-2 2-2h12q2 0 2 2v10q0 2-2 2h-8l-5 3v-4q-1 0-1-2z",
  chip: "M5 5h14v14H5z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  code: "m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18",
  star: "m12 2 3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1z",
  settings: "M3 5h12m4 0h2M3 12h3m4 0h11M3 19h10m4 0h4M15 2v6M9 9v6m6 1v6",
  right: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  plus: "M4 12h16M12 4v16",
};

export function Icon({
  name,
  size = 14,
  filled = false,
}: {
  name: keyof typeof paths;
  size?: number;
  filled?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="shrink-0"
    >
      <path d={paths[name]} />
    </svg>
  );
}

const badges = [
  ["layers", "bg-indigo-600 text-white"],
  ["bolt", "bg-amber-400 text-black"],
  ["user", "bg-cyan-600 text-white"],
  ["box", "bg-rose-500 text-white"],
  ["globe", "bg-emerald-500 text-white"],
  ["chat", "bg-lime-400 text-black"],
  ["chip", "bg-orange-500 text-white"],
  ["code", "bg-violet-500 text-white"],
] as const;

export function Badge({ id, name }: { id: string; name: string }) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const [icon, colors] = badges[hash % badges.length];
  return (
    <span
      title={name}
      className={`inline-flex size-[17px] shrink-0 items-center justify-center rounded-[5px] shadow-sm ${colors}`}
    >
      <Icon name={icon} size={11} filled={icon === "bolt"} />
    </span>
  );
}
