import Link from "next/link";
import { react } from "@/app/actions";
import type { Activity } from "@/lib/data";
import { formatTime } from "@/lib/dates";
import { lineName, lineSquares } from "@/lib/game/lines";
import { ActionForm } from "./action-form";
import { COLOURS } from "./ball";
import { MiniBoard } from "./mini-board";
import { Pattern } from "./pattern";
import { ProofPhoto } from "./proof-photo";

const EMOJI = { "🎉": "Celebrate", "🔥": "Fire", "👏": "Applause", "😂": "Laugh", "😮": "Wow" };

function what(item: Activity) {
  if (item.kind === "card") return "locked a card";
  if (item.kind === "line") return <>finished <strong>{lineName(item.slot)}</strong></>;
  return item.text ? <>finished “{item.text}”</> : "finished a private goal";
}

/** A finished goal shows its tile, a finished line shows where it is, and a new card is empty. */
function Picture({ item }: { item: Activity }) {
  if (item.difficulty)
    return <span aria-hidden className={`block size-12 shrink-0 ${COLOURS[item.difficulty]}`}><Pattern difficulty={item.difficulty} className="h-full" /></span>;
  return <MiniBoard plain className="w-12 content-start" filled={item.kind === "line" ? new Set(lineSquares(item.slot)) : undefined} />;
}

/** What happened in the group, newest first. The short version leaves out notes and photos. */
export function ActivityList({ groupId, items, short }: { groupId: string; items: Activity[]; short?: boolean }) {
  return (
    <ul className={short ? "divide-y-2 divide-rule" : "grid gap-3"}>
      {items.map((item) => (
        <li key={`${item.cardId}-${item.kind}-${item.slot}`} className={short ? "grid gap-1 py-3" : "ticket grid gap-3"}>
          <div className="flex items-start gap-3">
            <Picture item={item} />
            <p className="min-w-0 leading-snug [overflow-wrap:anywhere]">
              <Link href={item.isMe ? `/g/${groupId}/card` : `/g/${groupId}/player/${item.playerId}`} className="link decoration-transparent hover:decoration-current">
                {item.isMe ? "You" : item.playerName}
              </Link>{" "}
              {what(item)}
              <time dateTime={item.at} className="block text-sm text-soft">{formatTime(item.at)}</time>
            </p>
          </div>
          {!short && item.note && <p className="text-lg leading-snug whitespace-pre-line [overflow-wrap:anywhere]">{item.note}</p>}
          {!short && item.photo && <ProofPhoto path={item.photo} goal={item.text} />}
          {item.kind !== "card" && (
            <ActionForm action={react} className="-ml-2 flex flex-wrap gap-0.5">
              <input type="hidden" name="group" value={groupId} />
              <input type="hidden" name="card" value={item.cardId} />
              <input type="hidden" name="kind" value={item.kind} />
              <input type="hidden" name="slot" value={item.slot} />
              {Object.entries(EMOJI).map(([emoji, name]) => {
                const given = item.reactions.find((r) => r.emoji === emoji);
                return (
                  <button
                    key={emoji} name="emoji" value={emoji} className={`reaction ${given ? "" : "reaction-unused"}`} aria-pressed={given?.mine ?? false}
                    aria-label={`${name}${given ? `, ${given.count}` : ""}`}
                  >
                    <span aria-hidden>{emoji}{given && <span className="ml-1 text-base font-semibold">{given.count}</span>}</span>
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
