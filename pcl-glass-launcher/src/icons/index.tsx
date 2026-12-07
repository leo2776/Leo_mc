import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

function base(props: P) {
  return {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export const PlayIcon = (p: P) => (
  <svg {...base(p)}><path d="M7 4.5v15l13-7.5-13-7.5Z" fill="currentColor" stroke="none" /></svg>
);
export const DownloadIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" /></svg>
);
export const UsersIcon = (p: P) => (
  <svg {...base(p)}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 20c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 15.2c1.4.8 2.3 2.2 2.6 4.8" /></svg>
);
export const SettingsIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2L10 21h4l.6-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z" /></svg>
);
export const MoreIcon = (p: P) => (
  <svg {...base(p)}><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" /></svg>
);
export const SearchIcon = (p: P) => (
  <svg {...base(p)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
);
export const PlusIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
);
export const PackageIcon = (p: P) => (
  <svg {...base(p)}><path d="m12 2.5 8.5 4.75v9.5L12 21.5 3.5 16.75v-9.5L12 2.5Z" /><path d="m3.5 7.25 8.5 4.75 8.5-4.75M12 12v9.5" /></svg>
);
export const GridIcon = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" /></svg>
);
export const PictureIcon = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><circle cx="9" cy="9" r="1.6" /><path d="m5 17 4.5-4.5 3 3L16 12.5 19 15.5" /></svg>
);
export const SunIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5m14 0h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19" /></svg>
);
export const LayersIcon = (p: P) => (
  <svg {...base(p)}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
);
export const CubeIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 2.5 3.5 7v10L12 21.5 20.5 17V7L12 2.5Z" /><path d="M12 12 3.5 7M12 12l8.5-5M12 12v9.5" /></svg>
);
export const UserIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c.8-3.6 3.4-5.5 7.5-5.5s6.7 1.9 7.5 5.5" /></svg>
);
export const ServerIcon = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="4" width="17" height="7" rx="2" /><rect x="3.5" y="13" width="17" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>
);
export const FolderIcon = (p: P) => (
  <svg {...base(p)}><path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h3.5l2 2.5h7.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /></svg>
);
export const TrashIcon = (p: P) => (
  <svg {...base(p)}><path d="M4.5 6.5h15M9 6V4.5h6V6M6.5 6.5l1 13h9l1-13M10 10v6M14 10v6" /></svg>
);
export const PencilIcon = (p: P) => (
  <svg {...base(p)}><path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5Z" /><path d="m12.5 7.5 4 4" /></svg>
);
export const CheckIcon = (p: P) => (
  <svg {...base(p)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const CloseIcon = (p: P) => (
  <svg {...base(p)}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const MemoryIcon = (p: P) => (
  <svg {...base(p)}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2.5v3m6-3v3M9 18.5v3m6-3v3M2.5 9h3m-3 6h3m13-6h3m-3 6h3" /><rect x="9.5" y="9.5" width="5" height="5" rx="1" /></svg>
);
export const MusicIcon = (p: P) => (
  <svg {...base(p)}><path d="M9 18V5l10-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></svg>
);
export const StarIcon = (p: P) => (
  <svg {...base(p)}><path d="m12 3.5 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.9 7.2 18.4l.9-5.4L4.2 9.2l5.4-.8L12 3.5Z" /></svg>
);
export const CopyIcon = (p: P) => (
  <svg {...base(p)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></svg>
);
export const GamepadIcon = (p: P) => (
  <svg {...base(p)}><path d="M7 8h10a4.5 4.5 0 0 1 4.3 3.2l.9 2.8a2.6 2.6 0 0 1-4.6 2.4L16 14H8l-1.6 2.4a2.6 2.6 0 0 1-4.6-2.4l.9-2.8A4.5 4.5 0 0 1 7 8Z" /><path d="M8.5 10.5v3M7 12h3M15.5 11.5h.01M17.5 13h.01" /></svg>
);
export const AlertIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" /><path d="M12 9.5v4M12 16.5h.01" /></svg>
);
export const CoffeeIcon = (p: P) => (
  <svg {...base(p)}><path d="M4 8h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Z" /><path d="M16 9h1.5a2.5 2.5 0 0 1 0 5H16M7 3.5v2m4-2v2" /></svg>
);
export const ChevronRightIcon = (p: P) => (
  <svg {...base(p)}><path d="m9 6 6 6-6 6" /></svg>
);
export const LockIcon = (p: P) => (
  <svg {...base(p)}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
);
export const WifiIcon = (p: P) => (
  <svg {...base(p)}><path d="M2.5 9.5a15 15 0 0 1 19 0M5.5 13a10.5 10.5 0 0 1 13 0M8.5 16.5a6 6 0 0 1 7 0" /><circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" /></svg>
);
export const OfflineIcon = (p: P) => (
  <svg {...base(p)}><path d="M2.5 9.5a15 15 0 0 1 6-3.3M21.5 9.5a15 15 0 0 0-5.4-3M5.5 13a10.5 10.5 0 0 1 4.2-2.7M18.5 13a10.5 10.5 0 0 0-3.6-2.1" /><path d="m3 3 18 18" /><circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" /></svg>
);
export const SyncIcon = (p: P) => (
  <svg {...base(p)}><path d="M20 12a8 8 0 0 1-14.9 3M4 12a8 8 0 0 1 14.9-3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg>
);
export const HomeIcon = (p: P) => (
  <svg {...base(p)}><path d="m3.5 10.5 8.5-7 8.5 7" /><path d="M5.5 9.5V20h13V9.5" /></svg>
);
export const LogoutIcon = (p: P) => (
  <svg {...base(p)}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h10" /></svg>
);
