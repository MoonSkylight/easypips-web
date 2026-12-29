import { redirect } from "next/navigation";

/* Single-page app: broker partners live in a tab on the home page. */
export default function Page() {
  redirect("/?tab=brokers");
}
