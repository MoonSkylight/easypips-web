import { redirect } from "next/navigation";

/* Single-page app: this section lives in a tab on the home page. */
export default function Page() {
  redirect("/?tab=performance");
}
