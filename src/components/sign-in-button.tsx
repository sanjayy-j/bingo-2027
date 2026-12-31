import { signIn } from "@/app/actions";

export function SignInButton({ next }: { next?: string }) {
  return (
    <form action={signIn}>
      {next && <input type="hidden" name="next" value={next} />}
      <button className="btn">Continue with Google</button>
    </form>
  );
}
