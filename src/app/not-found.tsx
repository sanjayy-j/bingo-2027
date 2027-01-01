import Link from "next/link";
import { MessagePage } from "@/components/message-page";

export default function NotFound() {
  return (
    <MessagePage>
      <h1>We could not find that page</h1>
      <p className="text-soft">The link may be wrong, or you may not be in this group.</p>
      <Link href="/groups" className="btn">Go to your groups</Link>
    </MessagePage>
  );
}
