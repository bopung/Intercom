export type IconName = "link" | "external" | "edit" | "locate" | "music" | "map" | "upload" | "close" | "check" | "users" | "speaker" | "previous" | "next" | "play" | "pause" | "cloud-rain" | "refresh" | "wind" | "bell";

type IconProps = {
  name: IconName;
  size?: number;
  className?: string;
};

export function Icon({ name, size = 20, className = "icon" }: IconProps) {
  const content = {
    link: <><path d="M10 13a5 5 0 0 0 7.1.5l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" /><path d="M14 11a5 5 0 0 0-7.1-.5l-2 2A5 5 0 0 0 12 19.6l1.1-1.1" /></>,
    external: <><path d="M14 3h7v7" /><path d="m10 14 11-11" /><path d="M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6" /></>,
    edit: <><path d="m16.5 3.5 4 4L8 20l-5 1 1-5Z" /><path d="m14.5 5.5 4 4" /></>,
    locate: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
    music: <><path d="M9 18V5l10-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="16" cy="16" r="3" /></>,
    map: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    upload: <><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    users: <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17" cy="8" r="2" /><path d="M17 14a5 5 0 0 1 4 5" /></>,
    speaker: <><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="M16 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" /></>,
    previous: <><path d="M6 5v14" /><path d="m18 6-9 6 9 6Z" /></>,
    next: <><path d="M18 5v14" /><path d="m6 6 9 6-9 6Z" /></>,
    play: <path d="m8 5 11 7-11 7Z" />,
    pause: <><path d="M8 5v14M16 5v14" /></>,
    "cloud-rain": <><path d="M7 17a5 5 0 1 1 1.2-9.8A6 6 0 0 1 20 11a3 3 0 0 1-1 6H7Z" /><path d="m9 20-1 2m5-2-1 2m5-2-1 2" /></>,
    refresh: <><path d="M20 6v5h-5" /><path d="M19 11a7 7 0 1 0 1 5" /></>,
    wind: <><path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a3 3 0 1 1-3 3" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" /></>,
  }[name];

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {content}
    </svg>
  );
}
