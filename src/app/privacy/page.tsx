import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What 2027 Bingo stores about you, who can see it and how to have it deleted.",
};

const CONTACT = "sanjayjayakumar2006@gmail.com";

export default function PrivacyPage() {
  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-5 py-10">
      <div className="grid gap-3">
        <Link href="/" className="justify-self-start py-2 font-display text-xl font-extrabold">2027 Bingo</Link>
        <h1>Privacy</h1>
        <p className="text-soft">
          2027 Bingo is a free game for small groups of friends. It has no adverts, and your information is never sold.
        </p>
      </div>

      <section className="grid gap-2">
        <h2>What is stored</h2>
        <ul className="grid max-w-[65ch] list-disc gap-1.5 pl-5">
          <li>From Google when you sign in: your name, your email address and the address of your profile picture.</li>
          <li>From you: your groups, your goals, your progress, the dates, notes and proof photos of goals you finish, edits you ask for, challenges you make, your votes and your reactions.</li>
          <li>Cookies that keep you signed in and remember your choice of colours. There are no tracking cookies.</li>
        </ul>
        <p>Photos are made smaller on your device before they are sent, which also removes hidden details such as where they were taken.</p>
        <p>The site cannot read your Gmail, contacts, files or anything else in your Google account.</p>
      </section>

      <section className="grid gap-2">
        <h2>How it is used</h2>
        <p>
          Your Google information is used only to sign you in and show your name to your group. Your goals are used only to run the game.
        </p>
      </section>

      <section className="grid gap-2">
        <h2>Who can see it</h2>
        <p>
          If you use one card in several groups, people in each of them can see it, but they are not told about the other groups. People in your groups can see your name, your card’s progress and the goals you share. You can hide a goal from everyone or from chosen groups, also after locking your card. People it is hidden from see only its difficulty and status, not its note or photo. Your email address is not shown to other players.
        </p>
        <p>
          Supabase stores the data in India, and Vercel runs the website. The person who runs this site can access the stored data in order to look after it.
        </p>
      </section>

      <section className="grid gap-2">
        <h2>Deleting your information</h2>
        <p className="[overflow-wrap:anywhere]">
          Email <a href={`mailto:${CONTACT}`} className="link">{CONTACT}</a> from the address you sign in with to ask for a copy of your data or to have it deleted. You can also remove the site’s access in your Google account settings at any time.
        </p>
      </section>

      <p className="text-soft">Last updated 1 January 2027.</p>
    </main>
  );
}
