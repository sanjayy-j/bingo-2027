import Link from "next/link";

const PAGES = [
  ["card", "Card", "/card"], ["group", "Group", ""], ["challenges", "Challenges", "/challenges"], ["activity", "Activity", "/activity"],
] as const;

export type GroupPageName = (typeof PAGES)[number][0];

/** The four pages of a group. It sits under the thumb on a phone and in the header on a wide screen. */
export function GroupNav({ groupId, current }: { groupId: string; current?: GroupPageName }) {
  return (
    <nav aria-label="Group pages" className="group-nav fixed inset-x-0 bottom-0 z-5 pb-[env(safe-area-inset-bottom)] lg:static lg:w-md lg:pb-0">
      {PAGES.map(([name, label, path]) => (
        <Link key={name} href={`/g/${groupId}${path}`} aria-current={name === current ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
