import Link from "next/link";
import { react } from "@/app/actions";
import type { Activity } from "@/lib/data";
import { formatTime } from "@/lib/dates";
import { ActionForm } from "./action-form";
import { Ball } from "./ball";
import { ProofPhoto } from "./proof-photo";

const EMOJI = { "🎉": "Celebrate", "🔥": "Fire", "👏": "Applause", "😂": "Laugh", "😮": "Wow" };

function lineName(line: number) {
  if (line < 5) return `row ${line + 1}`;
  return line < 10 ? `column ${line - 4}` : "a diagonal";
}

function what(item: Activity) {
  if (item.kind === "card") return "locked a card";
  if (item.kind === "line") return <>finished <strong>{lineName(item.slot)}</strong></>;
  return item.text ? <>finished “{item.text}”</> : "finished a private goal";
}

/** What happened in the group, newest first. The short version leaves out notes and photos. */
export function ActivityList({ groupId, items, short }: { groupId: string; items: Activity[]; short?: boolean }) {
  return (
    <ul className={short ? "divide-y divide-rule" : "grid gap-4"}>
      {items.map((item) => (
        <li key={`${item.cardId}-${item.kind}-${item.slot}`} className={short ? "grid gap-2 py-3" : "ticket grid gap-3"}>
          <div className="flex items-start gap-3">
            {item.difficulty
              ? <Ball difficulty={item.difficulty} />
              : <span aria-hidden className="ball bg-accent text-on-accent">{item.kind === "line" ? "★" : "✓"}</span>}
            <p className="min-w-0 [overflow-wrap:anywhere]">
              <Link href={item.isMe ? `/g/${groupId}/card` : `/g/${groupId}/player/${item.playerId}`} className="font-semibold">
                {item.isMe ? "You" : item.playerName}
              </Link>{" "}
              {what(item)}
              <time dateTime={item.at} className="block text-sm text-soft">{formatTime(item.at)}</time>
            </p>
          </div>
          {!short && item.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{item.note}</p>}
          {!short && item.photo && <ProofPhoto path={item.photo} goal={item.text} />}
          {item.kind !== "card" && (
            <ActionForm action={react} className="flex flex-wrap gap-1.5">
              <input type="hidden" name="group" value={groupId} />
              <input type="hidden" name="card" value={item.cardId} />
              <input type="hidden" name="kind" value={item.kind} />
              <input type="hidden" name="slot" value={item.slot} />
              {Object.entries(EMOJI).map(([emoji, name]) => {
                const given = item.reactions.find((r) => r.emoji === emoji);
                return (
                  <button
                    key={emoji} name="emoji" value={emoji} className="reaction" aria-pressed={given?.mine ?? false}
                    aria-label={`${name}${given ? `, ${given.count}` : ""}`}
                  >
                    <span aria-hidden>{emoji}{given && <span className="ml-1 text-sm font-semibold">{given.count}</span>}</span>
                  </button>
                );
              })}
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  );
}
