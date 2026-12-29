// Small inline icon set, all stroke-based and tinted by currentColor so
// they follow the text colour of whatever button they sit in. Decorative
// by default (aria-hidden) - the surrounding control carries the label.
const PATHS: Record<string, string> = {
  noWifi: 'M2 2l20 20M8.5 16.4a5 5 0 017 0M5 12.9a10 10 0 015.2-2.7M19 12.9a10 10 0 00-2-1.5M2 8.8a15 15 0 014.2-2.6M22 8.8A15 15 0 0010.7 5M12 20h.01',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9L5 17zM19 15l.7 1.6 1.6.7-1.6.7L19 19.6l-.7-1.6-1.6-.7 1.6-.7.7-1.6z',
  robot: 'M12 2v3M8 5h8a3 3 0 013 3v8a3 3 0 01-3 3H8a3 3 0 01-3-3V8a3 3 0 013-3zM9 11h.01M15 11h.01M9 15h6M2 11v4M22 11v4',
  power: 'M12 2v10M18.4 6.6a9 9 0 11-12.8 0',
  gear: 'M12 9a3 3 0 110 6 3 3 0 010-6zM10.3 2h3.4l.5 2.7 1.7.7 2.3-1.6 2.4 2.4-1.6 2.3.7 1.7 2.3.5v3.4l-2.7.5-.7 1.7 1.6 2.3-2.4 2.4-2.3-1.6-1.7.7-.5 2.3h-3.4l-.5-2.7-1.7-.7-2.3 1.6-2.4-2.4 1.6-2.3-.7-1.7L2 13.7v-3.4l2.7-.5.7-1.7-1.6-2.3 2.4-2.4 2.3 1.6 1.7-.7z',
  stop: 'M12 2a10 10 0 110 20 10 10 0 010-20zM9 9h6v6H9z',
  warning: 'M12 3l10 18H2L12 3zM12 10v4M12 18h.01',
  refresh: 'M21 12a9 9 0 11-3-6.7M21 3v6h-6',
  glass: 'M5 3h14l-1.5 9a5.5 5.5 0 01-11 0L5 3zM12 17v4M8 21h8',
  bottle: 'M10 2h4v4l2 3v11a2 2 0 01-2 2h-4a2 2 0 01-2-2V9l2-3V2z',
  offline: 'M1 1l22 22M16.7 11.3A6 6 0 0118 12M8.5 16.5a5 5 0 017 0M12 20h.01M5 8.5A12 12 0 0112 6a12 12 0 0110 4M2 12a12 12 0 012.7-3.5',
  home: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1v-9z',
  plus: 'M12 5v14M5 12h14',
};

export type IconName = keyof typeof PATHS;

export function Icon({name, size = 24, className}: {name: IconName; size?: number; className?: string}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
