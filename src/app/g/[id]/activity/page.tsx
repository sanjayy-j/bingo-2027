import type { Metadata } from "next";
import { ActivityList } from "@/components/activity";
import { Shell } from "@/components/shell";
import { Split } from "@/components/split";
import { getActivity, getGroup } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({ params }: PageProps<"/g/[id]/activity">) {
  await requireUser();
  const { id } = await params;
  const [group, items] = await Promise.all([getGroup(id), getActivity(id, 100)]);
  return (
    <Shell wide back={{ href: `/g/${id}`, label: group.name }} live={id} nav={{ groupId: id, current: "activity" }}>
      <Split heading={<h1>Activity</h1>}>
      {items.length === 0
        ? <p>Nothing yet. Finished goals and lines will show up here.</p>
        : <ActivityList groupId={id} items={items} />}
      </Split>
    </Shell>
  );
}
